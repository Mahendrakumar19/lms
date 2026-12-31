import { Router } from 'express';
import { z } from 'zod';
import { authenticate, AuthError, AuthRequest, requiredAccessIdentity, resolveAccessIdentity, sendAuthError } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { getLiveExam, LiveExamError, recordLivePresence, saveLiveExam, submitLiveExam } from '../services/liveExam';
import { orgOf } from '../services/tenant';
import { DatabaseCheckoutError, pool, queryOne, withDatabaseConnection } from '../config/database';
import { verifySebRequest } from '../services/seb';
import { LiveExamSubmitBusy, LiveExamSubmitQueue } from '../services/liveExamSubmitQueue';

const router = Router();
// Leave part of the shared pool available for autosave, presence and other requests.
const submitQueue = new LiveExamSubmitQueue(Math.max(1, Math.floor(pool.options.max * 2 / 3)), 8192, 45000);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

const answerDraft = z.object({ revision: z.number().int().nonnegative().max(2147483646),
  answers: z.record(z.string().min(1).max(100), z.array(z.string().max(100)).max(20)),
}).refine(draft => Object.keys(draft.answers).length <= 500);
export const proctorEvents = z.array(z.object({ id: z.uuid(), kind: z.enum(['tab_hidden', 'camera_disabled', 'camera_restored']) })).max(50);
const submitInput = z.object({ draft: answerDraft.optional(), events: proctorEvents.optional() });

async function verifyLiveClient(req: AuthRequest, id: string) {
  if (process.env.LIVE_EXAM_REQUIRE_SEB !== 'true') return;
  const attempt = await queryOne<{ course_id: string }>(
    `SELECT s.course_id FROM live_exam_attempts a JOIN exam_schedules s ON s.id = a.schedule_id
     JOIN courses c ON c.id = s.course_id
     WHERE a.id = $1 AND a.user_id = $2 AND COALESCE(c.organization_id, 'default-org') = $3`,
    [id, req.user!.userId, orgOf(req)]
  );
  if (!attempt) throw new LiveExamError(404, 'Live exam attempt is unavailable.');
  if (!(await verifySebRequest(req, attempt.course_id, `/student/exam/attempt/${id}`))) {
    throw new LiveExamError(403, 'Open the exam in Safe Exam Browser using the approved exam configuration.', 'SEB_REQUIRED');
  }
}

router.post('/:attemptId/submit', async (req: AuthRequest, res, next) => {
  // Queue delay must not turn a submission received before the deadline into a fallback.
  const receivedAt = new Date();
  const disconnected = new AbortController();
  const abort = () => disconnected.abort();
  res.once('close', abort);
  try {
    const identity = requiredAccessIdentity(req);
    const id = z.uuid().safeParse(req.params.attemptId);
    const input = submitInput.safeParse(req.body);
    if (!id.success || !input.success) throw new LiveExamError(400, 'Invalid live exam request.');

    const result = await submitQueue.run(disconnected.signal, () => withDatabaseConnection(async () => {
      req.user = await resolveAccessIdentity(identity);
      if (req.user.role !== 'student') throw new AuthError(403, 'Access denied. Required role: student', 'AUTH_INSUFFICIENT_ROLE');
      await verifyLiveClient(req, id.data);
      return submitLiveExam(id.data, { userId: req.user.userId, organizationId: orgOf(req) },
        input.data.draft, input.data.events, receivedAt);
    }, disconnected.signal));
    if (!res.destroyed) res.json({ success: true, data: result });
  } catch (error) {
    if (res.destroyed) return;
    if (error instanceof AuthError) sendAuthError(res, error);
    else if (error instanceof LiveExamError) res.status(error.status).json({ success: false, error: error.message, code: error.code });
    else if (error instanceof LiveExamSubmitBusy || error instanceof DatabaseCheckoutError) {
      if (error instanceof DatabaseCheckoutError) console.warn('[Live exam] Submission database checkout failed after retry');
      res.setHeader('Retry-After', '2');
      res.status(503).json({ success: false, error: 'Submission service is busy. Retry to confirm your submission.',
        code: error instanceof LiveExamSubmitBusy ? 'SUBMIT_QUEUE_BUSY' : 'SUBMIT_DB_UNAVAILABLE' });
    } else next(error);
  } finally {
    res.off('close', abort);
  }
});

router.use(authenticate, requireRole('student'));

function handle<T>(schema: z.ZodType<T>, action: (id: string, user: { userId: string; organizationId: string }, data: T) => Promise<unknown>) {
  return async (req: AuthRequest, res, next) => {
    const id = z.uuid().safeParse(req.params.attemptId);
    const data = schema.safeParse(req.body);
    if (!id.success || !data.success) {
      res.status(400).json({ success: false, error: 'Invalid live exam request.' });
      return;
    }
    try {
      await verifyLiveClient(req, id.data);
      res.json({ success: true, data: await action(id.data, { userId: req.user!.userId, organizationId: orgOf(req) }, data.data) });
    } catch (error) {
      if (error instanceof LiveExamError) res.status(error.status).json({ success: false, error: error.message, code: error.code });
      else next(error);
    }
  };
}

router.get('/:attemptId', handle(z.unknown(), getLiveExam));
router.put('/:attemptId/answers', handle(answerDraft, saveLiveExam));
router.post('/:attemptId/presence', handle(z.object({ events: proctorEvents }), (id, user, data) => recordLivePresence(id, user, data.events)));

export default router;
