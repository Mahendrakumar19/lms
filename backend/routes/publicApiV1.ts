import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { execute, query, queryOne } from '../config/database';
import { dispatchOrgWebhook } from './integrations';

export interface ApiKeyRequest extends Request {
  apiOrgId?: string;
  apiScopes?: string[];
  apiKeyId?: string;
}

const router = Router();

function extractApiKey(req: Request): string | null {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('ApiKey ')) return auth.slice(7).trim();
  return null;
}

function requireApiScope(scope: string) {
  return async (req: ApiKeyRequest, res: Response, next: NextFunction): Promise<void> => {
    const rawKey = extractApiKey(req);
    if (!rawKey) {
      res.status(401).json({ success: false, error: 'Missing X-API-Key header.' });
      return;
    }

    try {
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const record = await queryOne<{ id: string; organization_id: string; scopes: string[]; is_active: boolean }>(
        `SELECT id, organization_id, scopes, is_active FROM org_api_keys WHERE key_hash = $1`,
        [keyHash]
      );
      if (!record || !record.is_active) {
        res.status(401).json({ success: false, error: 'Invalid or revoked API key.' });
        return;
      }
      const scopes = Array.isArray(record.scopes) ? record.scopes : [];
      if (!scopes.includes(scope)) {
        res.status(403).json({ success: false, error: `Missing required scope: ${scope}` });
        return;
      }

      req.apiOrgId = record.organization_id;
      req.apiScopes = scopes;
      req.apiKeyId = record.id;
      void execute('UPDATE org_api_keys SET last_used_at = NOW() WHERE id = $1', [record.id]).catch(() => {});
      next();
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || 'API key verification failed.' });
    }
  };
}

// GET /api/v1/courses
router.get('/courses', requireApiScope('courses:read'), async (req: ApiKeyRequest, res: Response) => {
  try {
    const rows = await query(
      `SELECT id, title, slug, type, duration, price, is_published AS "isPublished", created_at AS "createdAt"
       FROM courses
       WHERE organization_id = $1
       ORDER BY created_at DESC`,
      [req.apiOrgId]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/exams
router.get('/exams', requireApiScope('exams:read'), async (req: ApiKeyRequest, res: Response) => {
  try {
    const rows = await query(
      `SELECT id, title, slug, type, duration, price, is_published AS "isPublished", created_at AS "createdAt"
       FROM courses
       WHERE organization_id = $1 AND type IN ('exam', 'entrance_exam', 'test_series')
       ORDER BY created_at DESC`,
      [req.apiOrgId]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/students
router.get('/students', requireApiScope('students:read'), async (req: ApiKeyRequest, res: Response) => {
  try {
    const rows = await query(
      `SELECT id, full_name AS "fullName", email, role, is_active AS "isActive", created_at AS "createdAt"
       FROM users
       WHERE organization_id = $1 AND LOWER(role) = 'student'
       ORDER BY created_at DESC
       LIMIT 500`,
      [req.apiOrgId]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/v1/enrollments
router.post('/enrollments', requireApiScope('enrollments:write'), async (req: ApiKeyRequest, res: Response) => {
  try {
    const schema = z.object({ userId: z.string().min(1), courseId: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'userId and courseId are required.' });
      return;
    }
    const { userId, courseId } = parsed.data;
    const orgId = req.apiOrgId!;

    const [user, course] = await Promise.all([
      queryOne('SELECT id FROM users WHERE id = $1 AND organization_id = $2', [userId, orgId]),
      queryOne('SELECT id, title FROM courses WHERE id = $1 AND organization_id = $2', [courseId, orgId]),
    ]);
    if (!user || !course) {
      res.status(404).json({ success: false, error: 'User or course not found in this organization.' });
      return;
    }

    const id = uuidv4();
    await execute(
      `INSERT INTO enrollments (id, user_id, course_id, organization_id, status, enrolled_at, updated_at)
       VALUES ($1, $2, $3, $4, 'ACTIVE', NOW(), NOW())
       ON CONFLICT DO NOTHING`,
      [id, userId, courseId, orgId]
    );

    void dispatchOrgWebhook(orgId, 'student.enrolled', { userId, courseId, courseTitle: (course as any).title, source: 'api_v1' });
    res.status(201).json({ success: true, data: { id, userId, courseId, organizationId: orgId, status: 'ACTIVE' } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/results/:courseId
router.get('/results/:courseId', requireApiScope('results:read'), async (req: ApiKeyRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const course = await queryOne('SELECT id FROM courses WHERE id = $1 AND organization_id = $2', [courseId, req.apiOrgId]);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/exam not found in this organization.' });
      return;
    }
    const rows = await query(
      `SELECT qa.id AS "attemptId", qa.user_id AS "userId", u.full_name AS "studentName", u.email,
              q.title AS "quizTitle", qa.score, qa.total_marks AS "totalMarks",
              qa.percentage, qa.passed, qa.completed_at AS "completedAt"
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
       JOIN users u ON u.id = qa.user_id
       WHERE q.course_id = $1 AND u.organization_id = $2
       ORDER BY qa.completed_at DESC
       LIMIT 500`,
      [courseId, req.apiOrgId]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
