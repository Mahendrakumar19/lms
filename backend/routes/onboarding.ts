import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { withTransaction } from '../config/database';
import { refreshCookieOptions, refreshTokenExpiry, signAccessToken, signRefreshToken } from '../services/jwt';
import { ensureOrgBrandingColumns } from '../services/organizationBranding';
import { rateLimiters } from '../middleware/rateLimiter';
import { requireControl } from '../middleware/systemControls';
import { authDB } from '../dbPostgres';

const router = Router();

const RegisterOrgSchema = z.object({
  organizationName: z.string().trim().min(2).max(160),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().toLowerCase().email().max(150),
  adminPassword: z.string().min(8).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes.'),
  supportEmail: z.string().trim().email().max(150).optional(),
  primaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  kind: z.enum(['business', 'institution']).default('business'),
});

// POST /api/onboarding/register-org
// Public self-serve tenant provisioning: creates Organization + initial Admin atomically
router.post('/register-org', rateLimiters.auth, requireControl('registration'), async (req: Request, res: Response) => {
  const parsed = RegisterOrgSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { organizationName, slug, adminName, adminEmail, adminPassword, supportEmail, primaryColor, kind } = parsed.data;
  const orgId = uuidv4();
  const adminId = uuidv4();
  const sessionId = uuidv4();
  const pendingApproval = kind === 'institution';
  const payload = { userId: adminId, email: adminEmail, role: 'admin' as const, sessionId, organizationId: orgId };

  try {
    await ensureOrgBrandingColumns();
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    const accessToken = pendingApproval ? null : signAccessToken(payload);
    const refreshToken = pendingApproval ? null : signRefreshToken(payload);

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO organizations (id, name, slug, is_active, onboarding_pending, support_email, primary_color)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [orgId, organizationName, slug, !pendingApproval, pendingApproval, supportEmail || adminEmail, primaryColor || '#2563EB']
      );
      await client.query(
        `INSERT INTO users (id, full_name, email, password_hash, role, organization_id, is_active, is_email_verified, updated_at)
         VALUES ($1, $2, $3, $4, 'admin', $5, true, false, NOW())`,
        [adminId, adminName, adminEmail, passwordHash, orgId]
      );
      if (refreshToken) await authDB.createSession(adminId, sessionId, refreshToken, refreshTokenExpiry(), client);
    });

    if (refreshToken) res.cookie('refreshToken', refreshToken, refreshCookieOptions());

    res.status(201).json({
      success: true,
      data: {
        organization: { id: orgId, name: organizationName, slug },
        pendingApproval,
        user: { id: adminId, fullName: adminName, email: adminEmail, role: 'admin', organizationId: orgId },
        token: accessToken,
        accessToken,
      },
    });
  } catch (err: any) {
    if (err?.code === '23505') {
      res.status(409).json({ success: false, error: 'Organization slug or admin email already exists.' });
      return;
    }
    console.error('[Onboarding] Organization provisioning failed', err?.code);
    res.status(500).json({ success: false, error: 'Organization onboarding failed.' });
  }
});

export default router;
