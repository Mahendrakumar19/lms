import { randomUUID } from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../config/database';
import { authenticate, type AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { orgOf } from '../services/tenant';
import { dispatchOrgWebhook } from './integrations';

const router = Router();
const certificateId = z.string().uuid();
const issueCertificate = z.object({ userId: z.string().uuid(), courseId: z.string().min(1).max(100) });
const certificateDetails = `
  SELECT cert.id, cert.issued_at AS "issuedAt", u.full_name AS "learnerName", c.title AS "courseTitle", o.name AS "organizationName"
  FROM certificates cert JOIN users u ON u.id = cert.user_id JOIN courses c ON c.id = cert.course_id
  JOIN organizations o ON o.id = cert.organization_id
  WHERE cert.revoked_at IS NULL AND o.is_active
    AND COALESCE(u.organization_id, 'default-org') = cert.organization_id
    AND COALESCE(c.organization_id, 'default-org') = cert.organization_id`;

router.get('/verify/:id', async (req, res, next) => {
  try {
    const id = certificateId.safeParse(req.params.id);
    const certificate = id.success ? await queryOne(`${certificateDetails} AND cert.id = $1`, [id.data]) : null;
    if (!certificate) {
      res.status(404).json({ success: false, error: 'Certificate is unavailable or invalid.' });
      return;
    }
    res.json({ success: true, data: certificate });
  } catch (error) { next(error); }
});

router.get('/me', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const certificates = await query(`${certificateDetails} AND cert.user_id = $1 AND cert.organization_id = $2 ORDER BY cert.issued_at DESC`,
      [req.user!.userId, orgOf(req)]);
    res.json({ success: true, data: certificates });
  } catch (error) { next(error); }
});

router.post('/', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const input = issueCertificate.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ success: false, error: 'A learner and a course are required.' });
      return;
    }
    const certificate = await queryOne(
      `INSERT INTO certificates (id, user_id, course_id, organization_id)
       SELECT $1, e.user_id, e.course_id, o.id FROM enrollments e
       JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id
       JOIN organizations o ON o.id = $4 AND o.is_active
       WHERE e.user_id = $2 AND e.course_id = $3 AND e.status = 'ACTIVE'
         AND COALESCE(e.organization_id, 'default-org') = $4 AND COALESCE(u.organization_id, 'default-org') = $4
         AND COALESCE(c.organization_id, 'default-org') = $4
       ON CONFLICT (organization_id, user_id, course_id) DO NOTHING
       RETURNING id, issued_at AS "issuedAt"`,
      [randomUUID(), input.data.userId, input.data.courseId, orgOf(req)]
    );
    if (!certificate) {
      res.status(409).json({ success: false, error: 'An active enrollment and an unused certificate record are required.' });
      return;
    }
    void dispatchOrgWebhook(orgOf(req), 'certificate.issued', {
      certificateId: certificate.id,
      userId: input.data.userId,
      courseId: input.data.courseId,
    });
    res.status(201).json({ success: true, data: certificate });
  } catch (error) { next(error); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const id = certificateId.safeParse(req.params.id);
    const revoked = id.success && await queryOne(
      'UPDATE certificates SET revoked_at = COALESCE(revoked_at, NOW()) WHERE id = $1 AND organization_id = $2 RETURNING id',
      [id.data, orgOf(req)]
    );
    if (!revoked) {
      res.status(404).json({ success: false, error: 'Certificate not found.' });
      return;
    }
    res.json({ success: true });
  } catch (error) { next(error); }
});

export default router;
