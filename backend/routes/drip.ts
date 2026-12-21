import { Router, Response } from 'express';
import { z } from 'zod';
import { execute, query, queryOne } from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { inOrg, orgOf } from '../services/tenant';

const router = Router();

let dripSchemaReady = false;
async function ensureDripSchema(): Promise<void> {
  if (dripSchemaReady) return;
  await execute(`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS unlock_at TIMESTAMP`);
  await execute(`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS prerequisite_lesson_id VARCHAR(64)`);
  await execute(`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS drip_days_after_enroll INT DEFAULT 0`);
  dripSchemaReady = true;
}

router.use(authenticate);

// GET /api/lms/drip/courses/:courseId/rules - Admin/staff list drip rules for all lessons in a course
router.get('/courses/:courseId/rules', requireAdmin, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureDripSchema();
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const rows = await query(
      `SELECT l.id, l.title, l.section_id AS "sectionId", s.title AS "sectionTitle",
              l.unlock_at AS "unlockAt",
              l.prerequisite_lesson_id AS "prerequisiteLessonId",
              COALESCE(l.drip_days_after_enroll, 0) AS "dripDaysAfterEnroll",
              l.order_index AS "orderIndex"
       FROM lessons l
       JOIN sections s ON s.id = l.section_id
       WHERE s.course_id = $1
       ORDER BY s.order_index ASC, l.order_index ASC`,
      [courseId]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const DripRuleSchema = z.object({
  unlockAt: z.string().datetime().nullable().optional(),
  prerequisiteLessonId: z.string().min(1).nullable().optional(),
  dripDaysAfterEnroll: z.number().int().min(0).max(3650).optional().default(0),
});

// PUT /api/lms/drip/lessons/:lessonId - Admin set drip date, days after enrollment, and prerequisite lesson
router.put('/lessons/:lessonId', requireAdmin, inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureDripSchema();
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const parsed = DripRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const { unlockAt = null, prerequisiteLessonId = null, dripDaysAfterEnroll = 0 } = parsed.data;
    if (prerequisiteLessonId === lessonId) {
      res.status(400).json({ success: false, error: 'A lesson cannot be its own prerequisite.' });
      return;
    }
    await execute(
      `UPDATE lessons
       SET unlock_at = $1, prerequisite_lesson_id = $2, drip_days_after_enroll = $3, updated_at = NOW()
       WHERE id = $4`,
      [unlockAt, prerequisiteLessonId, dripDaysAfterEnroll, lessonId]
    );
    res.json({ success: true, data: { lessonId, unlockAt, prerequisiteLessonId, dripDaysAfterEnroll } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/drip/courses/:courseId/access - Student lesson unlock status
router.get('/courses/:courseId/access', inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureDripSchema();
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const userId = req.user!.userId;
    const orgId = orgOf(req);

    const enrollment = await queryOne<{ enrolled_at: string }>(
      `SELECT enrolled_at FROM enrollments WHERE user_id = $1 AND course_id = $2 AND organization_id = $3 AND UPPER(status) = 'ACTIVE'`,
      [userId, courseId, orgId]
    );

    const lessons = await query<any>(
      `SELECT l.id, l.title, l.unlock_at AS "unlockAt",
              l.prerequisite_lesson_id AS "prerequisiteLessonId",
              COALESCE(l.drip_days_after_enroll, 0) AS "dripDaysAfterEnroll"
       FROM lessons l
       JOIN sections s ON s.id = l.section_id
       WHERE s.course_id = $1
       ORDER BY s.order_index ASC, l.order_index ASC`,
      [courseId]
    );

    const completedRows = await query<{ lesson_id: string }>(
      `SELECT lesson_id FROM lesson_progress WHERE user_id = $1 AND is_completed = true`,
      [userId]
    ).catch(() => [] as { lesson_id: string }[]);
    const completedSet = new Set(completedRows.map((r) => r.lesson_id));

    const now = Date.now();
    const enrolledMs = enrollment?.enrolled_at ? Date.parse(enrollment.enrolled_at) : now;

    const access = lessons.map((l) => {
      if (l.unlockAt && Date.parse(l.unlockAt) > now) {
        return { lessonId: l.id, title: l.title, unlocked: false, reason: `Unlocks on ${new Date(l.unlockAt).toISOString()}` };
      }
      if (l.dripDaysAfterEnroll > 0) {
        const unlockMs = enrolledMs + l.dripDaysAfterEnroll * 86_400_000;
        if (unlockMs > now) {
          return { lessonId: l.id, title: l.title, unlocked: false, reason: `Unlocks ${l.dripDaysAfterEnroll} day(s) after enrollment` };
        }
      }
      if (l.prerequisiteLessonId && !completedSet.has(l.prerequisiteLessonId)) {
        return { lessonId: l.id, title: l.title, unlocked: false, reason: 'Complete the prerequisite lesson first', prerequisiteLessonId: l.prerequisiteLessonId };
      }
      return { lessonId: l.id, title: l.title, unlocked: true, reason: null };
    });

    res.json({ success: true, data: access });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
