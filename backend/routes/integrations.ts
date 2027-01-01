import crypto from 'crypto';
import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { execute, query, queryOne } from '../config/database';
import { redis } from '../config/redis';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { orgOf } from '../services/tenant';
import { sendOTPEmail } from '../services/email';

const router = Router();

let schemaReady = false;
async function ensureIntegrationsSchema(): Promise<void> {
  if (schemaReady) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS org_api_keys (
      id VARCHAR(64) PRIMARY KEY,
      organization_id VARCHAR(64) NOT NULL DEFAULT 'default-org',
      name VARCHAR(120) NOT NULL,
      key_prefix VARCHAR(24) NOT NULL,
      key_hash VARCHAR(128) NOT NULL UNIQUE,
      scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_active BOOLEAN NOT NULL DEFAULT true,
      last_used_at TIMESTAMP,
      created_by VARCHAR(64),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await execute(`CREATE INDEX IF NOT EXISTS idx_org_api_keys_org ON org_api_keys (organization_id)`);

  await execute(`
    CREATE TABLE IF NOT EXISTS org_webhooks (
      id VARCHAR(64) PRIMARY KEY,
      organization_id VARCHAR(64) NOT NULL DEFAULT 'default-org',
      name VARCHAR(120) NOT NULL,
      url TEXT NOT NULL,
      secret VARCHAR(128) NOT NULL,
      events JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_active BOOLEAN NOT NULL DEFAULT true,
      last_status INT,
      last_triggered_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await execute(`CREATE INDEX IF NOT EXISTS idx_org_webhooks_org ON org_webhooks (organization_id)`);

  await execute(`
    CREATE TABLE IF NOT EXISTS org_webhook_deliveries (
      id VARCHAR(64) PRIMARY KEY,
      webhook_id VARCHAR(64) NOT NULL REFERENCES org_webhooks(id) ON DELETE CASCADE,
      organization_id VARCHAR(64) NOT NULL,
      event VARCHAR(80) NOT NULL,
      payload JSONB NOT NULL,
      status_code INT,
      response_body TEXT,
      success BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await execute(`CREATE INDEX IF NOT EXISTS idx_org_wh_del_webhook ON org_webhook_deliveries (webhook_id, created_at DESC)`);
  await execute(`ALTER TABLE org_webhook_deliveries
    ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz`);
  await execute(`CREATE INDEX IF NOT EXISTS idx_org_webhook_due ON org_webhook_deliveries(next_attempt_at)
    WHERE next_attempt_at IS NOT NULL`);

  await execute(`
    CREATE TABLE IF NOT EXISTS org_provider_secrets (
      id VARCHAR(64) PRIMARY KEY,
      organization_id VARCHAR(64) NOT NULL,
      provider VARCHAR(40) NOT NULL,
      config_encrypted TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      updated_by VARCHAR(64),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE (organization_id, provider)
    )
  `);
  schemaReady = true;
}

const SUPPORTED_PROVIDERS = ['razorpay', 'brevo', 'storage', 'gemini'] as const;

function getEncryptionKey(): Buffer {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.ADMIN_MASTER_KEY || 'ng-lms-fallback-dev-key';
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptConfig(obj: Record<string, string>): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptConfig(raw: string): Record<string, string> {
  const [ivHex, tagHex, dataHex] = raw.split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

function maskValue(val: string): string {
  if (!val) return '';
  if (val.length <= 6) return '••••••';
  return `${val.slice(0, 3)}••••${val.slice(-3)}`;
}

export async function getTenantProviderConfig(organizationId: string, provider: (typeof SUPPORTED_PROVIDERS)[number]): Promise<Record<string, string> | null> {
  await ensureIntegrationsSchema();
  const row = await queryOne<{ config_encrypted: string; is_active: boolean }>(
    `SELECT config_encrypted, is_active FROM org_provider_secrets WHERE organization_id = $1 AND provider = $2`,
    [organizationId, provider]
  );
  if (!row || !row.is_active) return null;
  try {
    return decryptConfig(row.config_encrypted);
  } catch {
    return null;
  }
}

const AVAILABLE_SCOPES = [
  'courses:read',
  'courses:write',
  'exams:read',
  'exams:write',
  'students:read',
  'enrollments:write',
  'results:read',
  'certificates:write',
  'webhooks:manage',
] as const;

const AVAILABLE_EVENTS = [
  'user.registered',
  'student.enrolled',
  'payment.captured',
  'exam.published',
  'exam.submitted',
  'certificate.issued',
  'webhook.test',
] as const;

function allowedDestination(value: string) {
  try {
    const url = new URL(value);
    const origins = (process.env.WEBHOOK_ALLOWED_ORIGINS ?? '').split(',').map(origin => origin.trim());
    return url.protocol === 'https:' && !url.username && !url.password && origins.includes(url.origin);
  } catch { return false; }
}

async function deliverWebhook(
  webhook: { id: string; organization_id: string; url: string; secret: string },
  event: string,
  payload: Record<string, unknown>,
  delivery: { id: string; attempts: number; timestamp: string }
) {
  const body = JSON.stringify({ event, organizationId: webhook.organization_id, timestamp: delivery.timestamp, data: payload });
  const signature = crypto.createHmac('sha256', webhook.secret).update(body).digest('hex');

  let statusCode: number | null = null;
  let responseBody = '';
  let success = false;

  try {
    if (!allowedDestination(webhook.url)) throw new Error('Webhook destination is not configured in WEBHOOK_ALLOWED_ORIGINS.');
    const res = await fetch(webhook.url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'X-NGLMS-Event': event,
        'X-NGLMS-Delivery': delivery.id,
        'X-NGLMS-Signature': `sha256=${signature}`,
      },
      body,
      signal: AbortSignal.timeout(8000),
    });
    statusCode = res.status;
    await res.body?.cancel().catch(() => {});
    success = res.ok;
  } catch (err: any) {
    responseBody = String(err?.message || err).slice(0, 1000);
  }

  const retry = allowedDestination(webhook.url) && !success &&
    (statusCode === null || statusCode === 408 || statusCode === 429 || statusCode >= 500);
  const nextAttempt = retry && delivery.attempts < 6
    ? new Date(Date.now() + 15_000 * 2 ** (delivery.attempts - 1)) : null;
  const result = await execute(`UPDATE org_webhook_deliveries
    SET status_code = $3, response_body = $4, success = $5, next_attempt_at = $6
    WHERE id = $1 AND attempts = $2`,
    [delivery.id, delivery.attempts, statusCode, responseBody, success, nextAttempt]);
  if (!result.rowCount) return { statusCode, responseBody, success, nextAttemptAt: nextAttempt };
  await execute(
    `UPDATE org_webhooks SET last_status = $1, last_triggered_at = NOW() WHERE id = $2`,
    [statusCode, webhook.id]
  );

  return { statusCode, responseBody, success, nextAttemptAt: nextAttempt };
}

export async function dispatchOrgWebhook(
  organizationId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    await ensureIntegrationsSchema();
    await execute(`INSERT INTO org_webhook_deliveries (id, webhook_id, organization_id, event, payload, next_attempt_at)
      SELECT gen_random_uuid()::text, id, organization_id, $2::text, $3::jsonb, NOW()
      FROM org_webhooks WHERE organization_id = $1 AND is_active = true AND events ? $2::text`,
    [organizationId, event, JSON.stringify(payload)]);
  } catch (err: any) {
    console.warn('[Webhook] Dispatch failed:', err?.message || err);
  }
}

export async function workWebhookQueue() {
  await ensureIntegrationsSchema();
  await execute(`UPDATE org_webhook_deliveries SET next_attempt_at = NULL
    WHERE attempts >= 6 AND next_attempt_at <= NOW()`);
  const jobs = await query(`WITH due AS (
    SELECT d.id FROM org_webhook_deliveries d JOIN org_webhooks w ON w.id = d.webhook_id
    WHERE d.next_attempt_at <= NOW() AND d.attempts < 6 AND w.is_active
    ORDER BY d.next_attempt_at LIMIT 12 FOR UPDATE OF d SKIP LOCKED
  )
  UPDATE org_webhook_deliveries d SET attempts = d.attempts + 1, next_attempt_at = NOW() + interval '60 seconds'
  FROM due, org_webhooks w WHERE due.id = d.id AND w.id = d.webhook_id
  RETURNING d.*, d.created_at AT TIME ZONE 'UTC' AS issued_at, w.url, w.secret`);
  await Promise.allSettled(jobs.map(job => deliverWebhook(
    { id: job.webhook_id, organization_id: job.organization_id, url: job.url, secret: job.secret },
    job.event, job.payload,
    { id: job.id, attempts: job.attempts, timestamp: new Date(job.issued_at).toISOString() },
  )));
}

router.use(authenticate, requireAdmin);

// GET /api/integrations/status - Live health & config snapshot
router.get('/status', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const orgId = orgOf(req);
    const [keyCount, hookCount] = await Promise.all([
      queryOne<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM org_api_keys WHERE organization_id = $1 AND is_active = true', [orgId]),
      queryOne<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM org_webhooks WHERE organization_id = $1 AND is_active = true', [orgId]),
    ]);

    const s3Ready = Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);
    const brevoReady = Boolean(process.env.BREVO_API_KEY?.trim());
    const zohoReady = Boolean(process.env.ZOHO_EMAIL?.trim() && process.env.ZOHO_PASSWORD?.trim());
    const razorpayReady = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    const webhookSecretReady = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET);
    const srsReady = Boolean(process.env.SRS_WEBHOOK_SECRET);

    res.json({
      success: true,
      data: {
        availableScopes: AVAILABLE_SCOPES,
        availableEvents: AVAILABLE_EVENTS,
        counts: {
          activeApiKeys: Number(keyCount?.cnt || 0),
          activeWebhooks: Number(hookCount?.cnt || 0),
        },
        services: {
          database: { configured: true, status: 'connected', provider: 'PostgreSQL' },
          storage: {
            configured: s3Ready,
            status: s3Ready ? 'configured' : 'local-fallback',
            provider: s3Ready ? (process.env.S3_ENDPOINT?.includes('backblaze') ? 'Backblaze B2' : 'S3-Compatible') : 'Local Disk',
            privateBucket: process.env.S3_PRIVATE === 'true',
          },
          email: {
            configured: brevoReady || zohoReady,
            status: brevoReady ? 'brevo-api' : zohoReady ? 'zoho-smtp' : 'missing',
            provider: brevoReady ? 'Brevo REST API' : zohoReady ? 'Zoho SMTP' : 'Not configured',
            sender: process.env.BREVO_SENDER_EMAIL || process.env.ZOHO_EMAIL || null,
          },
          payments: {
            configured: razorpayReady,
            webhookVerified: webhookSecretReady,
            status: razorpayReady && webhookSecretReady ? 'ready' : razorpayReady ? 'missing-webhook-secret' : 'missing',
            provider: 'Razorpay',
          },
          redis: {
            configured: Boolean(process.env.REDIS_URL || (process.env.REDIS_HOST && !['localhost', '127.0.0.1'].includes(process.env.REDIS_HOST))),
            status: redis.status,
            provider: process.env.REDIS_URL ? 'Managed Redis (URL)' : 'Redis Host',
          },
          streaming: {
            configured: srsReady,
            status: srsReady ? 'secured' : 'secret-missing',
            provider: 'SRS / RTMP Webhook',
          },
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/integrations/test-email - Send live OTP-style test email
router.post('/test-email', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({ to: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Valid recipient email is required.' });
      return;
    }
    const testCode = String(Math.floor(100000 + Math.random() * 900000));
    await sendOTPEmail(parsed.data.to, testCode, 'verify', 'Admin Test');
    res.json({ success: true, message: `Test email sent to ${parsed.data.to}` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Email test failed' });
  }
});

// POST /api/integrations/test-storage - Verify live S3/Backblaze B2 upload -> presign -> delete
router.post('/test-storage', async (req: AuthRequest, res: Response) => {
  try {
    if (!process.env.S3_BUCKET || !process.env.S3_ACCESS_KEY_ID || !process.env.S3_SECRET_ACCESS_KEY) {
      res.status(400).json({ success: false, error: 'S3 / Backblaze B2 environment variables are not configured.' });
      return;
    }
    const client = new S3Client({
      region: process.env.S3_REGION || 'auto',
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
    });
    const orgId = orgOf(req);
    const key = `${orgId}/health_check_${Date.now()}.txt`;
    const payload = 'NG-LMS storage health check OK';

    await client.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: payload, ContentType: 'text/plain' }));
    const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }), { expiresIn: 120 });
    const check = await fetch(url);
    const body = await check.text();
    await client.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));

    if (check.status !== 200 || body !== payload) {
      res.status(502).json({ success: false, error: `Storage round-trip check failed (HTTP ${check.status}).` });
      return;
    }
    res.json({ success: true, message: 'Cloud storage upload, presigned read, and cleanup succeeded.', bucket: process.env.S3_BUCKET });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Storage test failed' });
  }
});

// ======================== API KEYS ========================
router.get('/api-keys', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const rows = await query(
      `SELECT id, name, key_prefix AS "keyPrefix", scopes, is_active AS "isActive",
              last_used_at AS "lastUsedAt", created_at AS "createdAt"
       FROM org_api_keys
       WHERE organization_id = $1
       ORDER BY created_at DESC`,
      [orgOf(req)]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api-keys', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      scopes: z.array(z.string()).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Name and at least one scope are required.' });
      return;
    }
    const rawKey = `nglms_${crypto.randomBytes(24).toString('hex')}`;
    const keyPrefix = rawKey.slice(0, 14);
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const id = uuidv4();
    const validScopes = parsed.data.scopes.filter((s) => (AVAILABLE_SCOPES as readonly string[]).includes(s));

    await execute(
      `INSERT INTO org_api_keys (id, organization_id, name, key_prefix, key_hash, scopes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [id, orgOf(req), parsed.data.name, keyPrefix, keyHash, JSON.stringify(validScopes), req.user!.userId]
    );
    res.status(201).json({
      success: true,
      data: { id, name: parsed.data.name, keyPrefix, apiKey: rawKey, scopes: validScopes, isActive: true },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch('/api-keys/:id/revoke', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const row = await queryOne(
      'UPDATE org_api_keys SET is_active = false WHERE id = $1 AND organization_id = $2 RETURNING id',
      [id, orgOf(req)]
    );
    if (!row) {
      res.status(404).json({ success: false, error: 'API key not found.' });
      return;
    }
    res.json({ success: true, message: 'API key revoked.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/api-keys/:id', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await execute('DELETE FROM org_api_keys WHERE id = $1 AND organization_id = $2', [id, orgOf(req)]);
    if (!result.rowCount) {
      res.status(404).json({ success: false, error: 'API key not found.' });
      return;
    }
    res.json({ success: true, message: 'API key deleted.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ======================== WEBHOOKS ========================
router.get('/webhooks', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const rows = await query(
      `SELECT id, name, url, events, is_active AS "isActive", last_status AS "lastStatus",
              last_triggered_at AS "lastTriggeredAt", created_at AS "createdAt"
       FROM org_webhooks
       WHERE organization_id = $1
       ORDER BY created_at DESC`,
      [orgOf(req)]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/webhooks', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      url: z.string().url().refine(allowedDestination, 'Use an HTTPS origin approved by the platform operator.'),
      events: z.array(z.string()).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const id = uuidv4();
    const secret = `whsec_${crypto.randomBytes(20).toString('hex')}`;
    const validEvents = parsed.data.events.filter((e) => (AVAILABLE_EVENTS as readonly string[]).includes(e));

    await execute(
      `INSERT INTO org_webhooks (id, organization_id, name, url, secret, events)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [id, orgOf(req), parsed.data.name, parsed.data.url, secret, JSON.stringify(validEvents)]
    );
    res.status(201).json({
      success: true,
      data: { id, name: parsed.data.name, url: parsed.data.url, secret, events: validEvents, isActive: true },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch('/webhooks/:id', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const isActive = req.body?.isActive;
    if (typeof isActive !== 'boolean') {
      res.status(400).json({ success: false, error: 'isActive boolean is required.' });
      return;
    }
    const row = await queryOne(
      'UPDATE org_webhooks SET is_active = $1 WHERE id = $2 AND organization_id = $3 RETURNING id, is_active AS "isActive"',
      [isActive, id, orgOf(req)]
    );
    if (!row) {
      res.status(404).json({ success: false, error: 'Webhook not found.' });
      return;
    }
    res.json({ success: true, data: row });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/webhooks/:id', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await execute('DELETE FROM org_webhooks WHERE id = $1 AND organization_id = $2', [id, orgOf(req)]);
    if (!result.rowCount) {
      res.status(404).json({ success: false, error: 'Webhook not found.' });
      return;
    }
    res.json({ success: true, message: 'Webhook deleted.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/webhooks/:id/test', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const hook = await queryOne<any>(
      'SELECT id, organization_id, url, secret FROM org_webhooks WHERE id = $1 AND organization_id = $2',
      [id, orgOf(req)]
    );
    if (!hook) {
      res.status(404).json({ success: false, error: 'Webhook not found.' });
      return;
    }
    const payload = { message: 'Test event from NG-LMS Integrations Hub' };
    const deliveryId = uuidv4();
    const row = await queryOne(`INSERT INTO org_webhook_deliveries
      (id, webhook_id, organization_id, event, payload, attempts, next_attempt_at)
      VALUES ($1, $2, $3, 'webhook.test', $4::jsonb, 1, NOW() + interval '60 seconds')
      RETURNING created_at AT TIME ZONE 'UTC' AS issued_at`, [deliveryId, hook.id, hook.organization_id, JSON.stringify(payload)]);
    const delivery = await deliverWebhook(hook, 'webhook.test', payload,
      { id: deliveryId, attempts: 1, timestamp: new Date(row.issued_at).toISOString() });
    res.json({ success: true, data: delivery });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/webhooks/:id/deliveries', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const rows = await query(
      `SELECT id, event, status_code AS "statusCode", response_body AS "responseBody", success, attempts,
              next_attempt_at AS "nextAttemptAt", created_at AS "createdAt"
       FROM org_webhook_deliveries
       WHERE webhook_id = $1 AND organization_id = $2
       ORDER BY created_at DESC
       LIMIT 25`,
      [id, orgOf(req)]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ======================== TENANT BYOK PROVIDER SECRETS ========================
router.get('/secrets', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const rows = await query<{ provider: string; config_encrypted: string; is_active: boolean; updated_at: string }>(
      `SELECT provider, config_encrypted, is_active, updated_at FROM org_provider_secrets WHERE organization_id = $1 ORDER BY provider ASC`,
      [orgOf(req)]
    );
    const masked = rows.map((r) => {
      let fields: Record<string, string> = {};
      try {
        const plain = decryptConfig(r.config_encrypted);
        for (const [k, v] of Object.entries(plain)) {
          fields[k] = maskValue(String(v || ''));
        }
      } catch {
        fields = {};
      }
      return { provider: r.provider, isActive: r.is_active, updatedAt: r.updated_at, fields };
    });
    res.json({ success: true, data: masked });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/secrets/:provider', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const provider = Array.isArray(req.params.provider) ? req.params.provider[0] : req.params.provider;
    if (!(SUPPORTED_PROVIDERS as readonly string[]).includes(provider)) {
      res.status(400).json({ success: false, error: `Unsupported provider. Use: ${SUPPORTED_PROVIDERS.join(', ')}` });
      return;
    }
    const schema = z.object({ config: z.record(z.string(), z.string()) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'config object with string values is required.' });
      return;
    }
    const orgId = orgOf(req);
    const existing = await getTenantProviderConfig(orgId, provider as (typeof SUPPORTED_PROVIDERS)[number]);
    const merged: Record<string, string> = { ...(existing || {}) };
    for (const [k, v] of Object.entries(parsed.data.config)) {
      const trimmed = v.trim();
      if (trimmed && !trimmed.includes('••••')) {
        merged[k] = trimmed;
      }
    }
    const encrypted = encryptConfig(merged);
    await execute(
      `INSERT INTO org_provider_secrets (id, organization_id, provider, config_encrypted, is_active, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, true, $5, NOW())
       ON CONFLICT (organization_id, provider)
       DO UPDATE SET config_encrypted = EXCLUDED.config_encrypted, is_active = true, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [uuidv4(), orgId, provider, encrypted, req.user!.userId]
    );
    res.json({ success: true, message: `${provider} credentials encrypted & saved for your organization.` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/secrets/:provider', async (req: AuthRequest, res: Response) => {
  try {
    await ensureIntegrationsSchema();
    const provider = Array.isArray(req.params.provider) ? req.params.provider[0] : req.params.provider;
    await execute('DELETE FROM org_provider_secrets WHERE organization_id = $1 AND provider = $2', [orgOf(req), provider]);
    res.json({ success: true, message: `${provider} credentials removed.` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
