import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { withTransaction } from '../config/database';
import { signAccessToken, signRefreshToken } from '../services/jwt';
import { dispatchOrgWebhook } from './integrations';

const router = Router();

const RegisterOrgSchema = z.object({
  organizationName: z.string().trim().min(2).max(160),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().toLowerCase().email().max(150),
  adminPassword: z.string().min(8).max(72),
  supportEmail: z.string().trim().email().max(150).optional(),
  primaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

// POST /api/onboarding/register-org
// Public self-serve tenant provisioning: creates Organization + initial Admin atomically
router.post('/register-org', async (req: Request, res: Response) => {
  const parsed = RegisterOrgSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { organizationName, slug, adminName, adminEmail, adminPassword, supportEmail, primaryColor } = parsed.data;
  const orgId = uuidv4();
  const adminId = uuidv4();
  const sessionId = uuidv4();

  try {
    const passwordHash = await bcrypt.hash(adminPassword, 12);

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO organizations (id, name, slug, is_active, support_email, primary_color)
         VALUES ($1, $2, $3, true, $4, $5)`,
        [orgId, organizationName, slug, supportEmail || adminEmail, primaryColor || '#2563EB']
      );
      await client.query(
        `INSERT INTO users (id, full_name, email, password_hash, role, organization_id, is_active, email_verified, updated_at)
         VALUES ($1, $2, $3, $4, 'admin', $5, true, false, NOW())`,
        [adminId, adminName, adminEmail, passwordHash, orgId]
      );
    });

    const payload = {
      userId: adminId,
      email: adminEmail,
      role: 'admin' as const,
      sessionId,
      organizationId: orgId,
    };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);

    void dispatchOrgWebhook('default-org', 'user.registered', {
      userId: adminId,
      email: adminEmail,
      organizationId: orgId,
      organizationSlug: slug,
      source: 'self_serve_org',
    });

    res.status(201).json({
      success: true,
      data: {
        organization: { id: orgId, name: organizationName, slug },
        user: { id: adminId, fullName: adminName, email: adminEmail, role: 'admin', organizationId: orgId },
        token: accessToken,
        accessToken,
        refreshToken,
      },
    });
  } catch (err: any) {
    if (err?.code === '23505') {
      res.status(409).json({ success: false, error: 'Organization slug or admin email already exists.' });
      return;
    }
    res.status(500).json({ success: false, error: err.message || 'Organization onboarding failed.' });
  }
});

export default router;
