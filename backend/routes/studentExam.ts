import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireStudent } from '../middleware/role';
import { examSecurityDB, lmsDB } from '../dbPostgres';
import { inOrg, orgOf } from '../services/tenant';
import { LiveExamError } from '../services/liveExam';
import { EXAM_EVENTS, examEntry, examResult, examResults, recordEvents, registerDevice, saveExam, startExam, submitExam } from '../services/admissionExam';

// Mounted at /api/lms/student/exam. Every route works only on the signed-in student's own exam session.
const router = Router();
router.use(authenticate, requireStudent);

const student = (req: AuthRequest) => ({ userId: req.user!.userId, email: req.user!.email, organizationId: orgOf(req) });
const param = (value: string | string[]): string => (Array.isArray(value) ? value[0] : value);
const device = (req: AuthRequest) => ({ ip: req.ip, userAgent: req.get('User-Agent') });

const handle = (action: (req: AuthRequest) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await action(req) });
  } catch (err: any) {
    if (err instanceof z.ZodError) res.status(400).json({ success: false, error: err.issues[0].message });
    else if (err instanceof LiveExamError) res.status(err.status).json({ success: false, error: err.message });
    else {
      console.error('Student exam error:', err);
      res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
    }
  }
};

const DeviceSchema = z.object({ token: z.string().min(1), fingerprint: z.string().min(8).max(100) });
const DraftSchema = z.object({
  answers: z.record(z.string(), z.array(z.string().max(100)).max(50)),
  markedForReview: z.array(z.string()).max(1000).optional(),
  currentQuestionIndex: z.number().int().min(0).optional(),
});
const EventsSchema = z.object({
  events: z.array(z.object({ type: z.enum(EXAM_EVENTS), message: z.string().max(500).optional() })).max(50),
});

// Before the exam
router.get('/validate-token/:token', handle(req => examEntry(student(req), param(req.params.token))));
router.post('/validate-device', handle(async req => {
  const { token, fingerprint } = DeviceSchema.parse(req.body);
  return registerDevice(student(req), token, fingerprint);
}));
router.get('/check-vpn-proxy', handle(req => examSecurityDB.checkVPNProxy(req.ip || req.socket.remoteAddress || 'unknown')));

// During the exam
router.get('/start/:token', handle(req => startExam(student(req), param(req.params.token), device(req))));
router.post('/:attemptId/save', inOrg('onlineSession', 'params.attemptId'), handle(async req =>
  saveExam(student(req), param(req.params.attemptId), DraftSchema.parse(req.body) as any)));
router.post('/:attemptId/submit', inOrg('onlineSession', 'params.attemptId'), handle(async req =>
  submitExam(student(req), param(req.params.attemptId), req.body?.answers ? DraftSchema.parse(req.body) as any : undefined)));
router.post('/:attemptId/proctoring-events', inOrg('onlineSession', 'params.attemptId'), handle(async req =>
  recordEvents(student(req), param(req.params.attemptId), EventsSchema.parse(req.body).events as any)));

// Results: the admission exam, then course quizzes
router.get('/results', handle(async req =>
  [...await examResults(student(req)), ...await lmsDB.getStudentExamResults(req.user!.userId, orgOf(req))]));
router.get('/result/:attemptId', handle(async req => {
  const attemptId = param(req.params.attemptId);
  try {
    return await examResult(student(req), attemptId);
  } catch (err) {
    if (!(err instanceof LiveExamError && err.status === 404)) throw err;
    const quiz = (await lmsDB.getStudentExamResults(req.user!.userId, orgOf(req))).find((result: any) => result.attemptId === attemptId);
    if (!quiz) throw new LiveExamError(404, 'Result not found.');
    return quiz;
  }
}));

export default router;
