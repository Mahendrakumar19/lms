import { Router } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { getLiveExam, LiveExamError, recordLivePresence, saveLiveExam, submitLiveExam } from '../services/liveExam';
import { orgOf } from '../services/tenant';

const router = Router();
router.use(authenticate, requireRole('student'));
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

const answerDraft = z.object({ revision: z.number().int().nonnegative().max(2147483646),
  answers: z.record(z.string().min(1).max(100), z.array(z.string().max(100)).max(20)),
}).refine(draft => Object.keys(draft.answers).length <= 500);
export const proctorEvents = z.array(z.object({ id: z.uuid(), kind: z.enum(['tab_hidden', 'camera_disabled', 'camera_restored']) })).max(50);

function handle<T>(schema: z.ZodType<T>, action: (id: string, user: { userId: string; organizationId: string }, data: T) => Promise<unknown>) {
  return async (req: AuthRequest, res, next) => {
    const id = z.uuid().safeParse(req.params.attemptId);
    const data = schema.safeParse(req.body);
    if (!id.success || !data.success) {
      res.status(400).json({ success: false, error: 'Invalid live exam request.' });
      return;
    }
    try {
      res.json({ success: true, data: await action(id.data, { userId: req.user!.userId, organizationId: orgOf(req) }, data.data) });
    } catch (error) {
      if (error instanceof LiveExamError) res.status(error.status).json({ success: false, error: error.message });
      else next(error);
    }
  };
}

router.get('/:attemptId', handle(z.unknown(), getLiveExam));
router.put('/:attemptId/answers', handle(answerDraft, saveLiveExam));
router.post('/:attemptId/submit', handle(z.object({ draft: answerDraft.optional(), events: proctorEvents.optional() }), (id, user, data) => submitLiveExam(id, user, data.draft, data.events)));
router.post('/:attemptId/presence', handle(z.object({ events: proctorEvents }), (id, user, data) => recordLivePresence(id, user, data.events)));

export default router;
