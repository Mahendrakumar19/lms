import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireStudent, requireAdmin, requireSuperAdmin, requireFaculty } from '../middleware/role';
import { lmsDB, admissionDB, systemDB } from '../dbPostgres';
import { queryOne, execute } from '../config/database';
import { v4 as uuidv4 } from 'uuid';
import { coursePriceInPaise } from '../services/coursePricing';
import certificatesRouter from './certificates';
import studentExamRouter from './studentExam';
import { isLiveQuiz } from '../services/liveExam';
import {
  orgOf, isStaff, belongsToOrg, crossOrg, loadCourseInOrg, loadUserInOrg,
  ownerOf, inOrg, canManageCourse, enrolledOrStaff,
  checkOrgActive,
  checkOrgQuota,
} from '../services/tenant';

const router = Router();
router.use('/certificates', certificatesRouter);

// What a student may see of a question row.
const withoutAnswerKey = ({ correct_answer, explanation, ...question }: any) => question;

async function verifyCourseOwnership(
  courseId: string,
  user: AuthRequest['user'],
  res: Response
): Promise<boolean> {
  const course = await lmsDB.getCourseById(courseId);
  if (!course) {
    res.status(404).json({ success: false, error: 'Course not found' });
    return false;
  }
  const userOrg = user?.organizationId || 'default-org';
  // Checked before the admin shortcut: deleting a course cascades to its enrollments and payments.
  if (course.organizationId && course.organizationId !== userOrg) {
    res.status(403).json({ success: false, error: 'Cross-organization access denied' });
    return false;
  }
  if (user?.role === 'admin') return true;
  if (!course.instructorId || course.instructorId !== user?.userId) {
    res.status(403).json({ success: false, error: 'Not authorized to modify this course' });
    return false;
  }
  return true;
}

// GET /api/lms/courses - Public/Tenant-scoped: list courses
router.get('/courses', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const includeUnpublished = isStaff(req) && req.query.includeUnpublished === 'true';
    const courses = await lmsDB.getCourses(includeUnpublished, orgOf(req));
    res.json({ success: true, data: courses });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses - Admin: create a course
router.post('/courses', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const targetOrg = req.user?.organizationId || 'default-org';
    const orgCheck = await checkOrgActive(targetOrg);
    if (orgCheck) {
      res.status(orgCheck.status).json(orgCheck.body);
      return;
    }
    const courseQuota = await checkOrgQuota(targetOrg, 'courses');
    if (courseQuota) {
      res.status(courseQuota.status).json(courseQuota.body);
      return;
    }
    const course = await lmsDB.createCourse({
      ...req.body,
      organizationId: targetOrg,
    });
    res.status(201).json({ success: true, data: course });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/courses/:id - Public/Tenant-scoped: single course detail
router.get('/courses/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const course = await lmsDB.getCourseById(id);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    const userOrg = req.user?.organizationId || 'default-org';
    if (!req.user && (!belongsToOrg(course, userOrg) || !course.isPublished)) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    if (!belongsToOrg(course, userOrg)) {
      res.status(403).json({ success: false, error: 'Cross-organization access denied' });
      return;
    }
    if (!course.isPublished && !isStaff(req)) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    res.json({ success: true, data: { ...course, priceInPaise: coursePriceInPaise(course) } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/courses/:id/sections - Course curriculum with enrollment check
router.get('/courses/:id/sections', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { id: rawId } = req.params;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  try {
    const course = await lmsDB.getCourseById(id);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    const userOrg = req.user?.organizationId || 'default-org';
    if (!req.user && !belongsToOrg(course, userOrg)) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    if (!belongsToOrg(course, userOrg)) {
      res.status(403).json({ success: false, error: 'Cross-organization access denied' });
      return;
    }
    if (!isStaff(req) && !course.isPublished) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    const staff = isStaff(req);
    const enrolled = staff || (req.user ? await lmsDB.isEnrolled(req.user.userId, course.id) : false);

    const sections = await lmsDB.getSectionsByCourseId(course.id);
    const sectionsWithLessons = await Promise.all(
      sections.map(async (section: any) => {
        const lessons = await lmsDB.getLessonsBySectionId(section.id);
        return {
          ...section,
          lessons: lessons.filter((lesson: any) => staff || lesson.isPublished !== false).map((lesson: any) => ({
            ...lesson,
            videoUrl: (enrolled || lesson.isFree) ? lesson.videoUrl : null,
            liveMeetingUrl: (enrolled || lesson.isFree) ? lesson.liveMeetingUrl : null,
            recordingUrl: (enrolled || lesson.isFree) ? lesson.recordingUrl : null,
            playbackHlsUrl: (enrolled || lesson.isFree) ? lesson.playbackHlsUrl : null,
            notesPdfUrl: (enrolled || lesson.isFree) ? lesson.notesPdfUrl : null,
            dppPdfUrl: (enrolled || lesson.isFree) ? lesson.dppPdfUrl : null,
            solutionPdfUrl: (enrolled || lesson.isFree) ? lesson.solutionPdfUrl : null,
            // Whoever holds these can broadcast into the class.
            liveStreamKey: staff ? lesson.liveStreamKey : undefined,
            customRtmpUrl: staff ? lesson.customRtmpUrl : undefined,
            isLocked: !enrolled && !lesson.isFree
          }))
        };
      })
    );

    res.json({ success: true, data: { course, sections: sectionsWithLessons, isEnrolled: enrolled } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/enrollments/check/:courseId
router.get('/enrollments/check/:courseId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const { course, failure } = await loadCourseInOrg(courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const enrolled = await lmsDB.isEnrolled(req.user!.userId, course.id);
    res.json({ success: true, data: { enrolled } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/enrollments/me
router.get('/enrollments/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const enrollments = await lmsDB.getUserEnrollments(req.user!.userId, orgOf(req));
    res.json({ success: true, data: enrollments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/enrollments
router.post('/enrollments', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  const { courseId, paymentOrderId } = req.body;
  if (!courseId) {
    res.status(400).json({ success: false, error: 'courseId is required.' });
    return;
  }

  try {
    const { course, failure } = await loadCourseInOrg(courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    if (!course.isPublished) {
      res.status(404).json({ success: false, error: 'Course not found.' });
      return;
    }

    const order = paymentOrderId ? await lmsDB.findPaymentByRazorpayOrderId(String(paymentOrderId)) : null;
    if (order && !belongsToOrg(order, orgOf(req))) {
      const denied = crossOrg();
      res.status(denied.status).json(denied.body);
      return;
    }
    if (order && order.user_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'This payment belongs to another account.', code: 'PAY_FORBIDDEN' });
      return;
    }

    const alreadyEnrolled = await lmsDB.isEnrolled(req.user!.userId, course.id);
    if (alreadyEnrolled) {
      res.status(409).json({ success: false, error: 'Already enrolled in this course.', code: 'PAY_002' });
      return;
    }

    if (paymentOrderId || coursePriceInPaise(course) !== 0) {
      res.status(402).json({ success: false, error: 'Complete checkout to enroll in this course.', code: 'PAYMENT_REQUIRED' });
      return;
    }

    const enrollment = await lmsDB.createEnrollment(req.user!.userId, course.id, null, 0, orgOf(req));
    res.status(201).json({ success: true, data: enrollment });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ success: false, error: 'An enrollment record already exists for this course.' });
      return;
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/admin/enrollments - Admin manual enrollment
router.post('/admin/enrollments', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { userId, courseId, amountPaid } = req.body;
  if (!userId || !courseId) {
    res.status(400).json({ success: false, error: 'userId and courseId are required.' });
    return;
  }
  try {
    const target = await loadUserInOrg(userId, orgOf(req));
    const { course, failure } = target.failure ? { course: null, failure: target.failure } : await loadCourseInOrg(courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const alreadyEnrolled = await lmsDB.isEnrolled(userId, course.id);
    if (alreadyEnrolled) {
      res.status(409).json({ success: false, error: 'User is already enrolled in this program.' });
      return;
    }
    const enrollment = await lmsDB.createEnrollment(userId, course.id, 'ADMIN_MANUAL_ASSIGN', amountPaid || 0, orgOf(req));
    res.status(201).json({ success: true, data: enrollment });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/admin/enrollments
router.delete('/admin/enrollments', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const { userId, courseId } = req.body;
  if (!userId || !courseId) {
    res.status(400).json({ success: false, error: 'userId and courseId are required.' });
    return;
  }
  try {
    const target = await loadUserInOrg(userId, orgOf(req));
    const { course, failure } = target.failure ? { course: null, failure: target.failure } : await loadCourseInOrg(courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const ok = await lmsDB.deleteEnrollment(userId, course.id, orgOf(req));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/progress/:courseId
router.get('/progress/:courseId', authenticate, requireStudent, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const progress = await lmsDB.getUserProgress(req.user!.userId, res.locals.owner.courseId);
    res.json({ success: true, data: progress });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/progress
const ProgressSchema = z.object({
  courseId:       z.string(),
  lessonId:       z.string(),
  completed:      z.boolean().optional(),
  watchedSeconds: z.number().int().nonnegative().optional(),
  totalSeconds:   z.number().int().nonnegative().optional(),
  lastPosition:   z.number().int().nonnegative().optional()
});

router.post('/progress', authenticate, requireStudent, inOrg('course', 'body.courseId'), async (req: AuthRequest, res: Response) => {
  const parsed = ProgressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  try {
    const courseId = res.locals.owner.courseId;
    const lesson = await ownerOf('lesson', parsed.data.lessonId);
    if (!lesson || lesson.courseId !== courseId) {
      res.status(404).json({ success: false, error: 'Lesson not found in this course' });
      return;
    }
    const ok = await lmsDB.saveProgress(req.user!.userId, { ...parsed.data, courseId });
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/analytics/me
router.get('/analytics/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const metrics = await lmsDB.getStudentProgressMetrics(req.user!.userId);
    res.json({ success: true, data: metrics });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/courses/:id
router.put('/courses/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!(await verifyCourseOwnership(id, req.user, res))) return;
    await lmsDB.updateCourse(id, req.body);
    res.json({ success: true, message: 'Course updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/courses/:id
router.delete('/courses/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!(await verifyCourseOwnership(id, req.user, res))) return;
    await lmsDB.deleteCourse(id);
    res.json({ success: true, message: 'Course deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const reorderSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sections'), ids: z.array(z.string().min(1).max(100)).min(1).max(500) }),
  z.object({ kind: z.literal('lessons'), sectionId: z.string().min(1).max(100), ids: z.array(z.string().min(1).max(100)).min(1).max(500) })
]);

router.put('/courses/:id/reorder', authenticate, requireFaculty, inOrg('course', 'params.id'), canManageCourse, async (req: AuthRequest, res: Response, next) => {
  const input = reorderSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ success: false, error: 'Invalid curriculum order.' });
    return;
  }
  try {
    const { ids } = input.data;
    const sectionId = input.data.kind === 'lessons' ? input.data.sectionId : undefined;
    const updated = await lmsDB.reorderCurriculum(res.locals.owner.courseId, orgOf(req), ids, sectionId);
    if (!updated) {
      res.status(409).json({ success: false, error: 'The curriculum changed. Reload and try the reorder again.' });
      return;
    }
    res.json({ success: true });
  } catch (error) { next(error); }
});

// POST /api/lms/courses/:courseId/sections
router.post('/courses/:courseId/sections', authenticate, async (req: AuthRequest, res: Response) => {
  const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
  const { title } = req.body;
  try {
    if (!(await verifyCourseOwnership(courseId, req.user, res))) return;
    const id = `sect-${courseId}-${Date.now()}`;
    const result = await lmsDB.createSection({ id, courseId, title, orderIndex: 1 });
    res.status(201).json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/sections/:sectionId
router.put('/sections/:sectionId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
    const sec = await queryOne<{ courseId: string }>('SELECT course_id as "courseId" FROM sections WHERE id = $1', [sectionId]);
    if (!sec) {
      res.status(404).json({ success: false, error: 'Section not found' });
      return;
    }
    if (!(await verifyCourseOwnership(sec.courseId, req.user, res))) return;
    await lmsDB.updateSection(sectionId, req.body.title);
    res.json({ success: true, message: 'Section updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/sections/:sectionId
router.delete('/sections/:sectionId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
    const sec = await queryOne<{ courseId: string }>('SELECT course_id as "courseId" FROM sections WHERE id = $1', [sectionId]);
    if (!sec) {
      res.status(404).json({ success: false, error: 'Section not found' });
      return;
    }
    if (!(await verifyCourseOwnership(sec.courseId, req.user, res))) return;
    await lmsDB.deleteSection(sectionId);
    res.json({ success: true, message: 'Section deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/sections/:sectionId/lessons
router.post('/sections/:sectionId/lessons', authenticate, async (req: AuthRequest, res: Response) => {
  const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
  const { title, type, videoUrl, duration, liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl, isFree } = req.body;
  try {
    const sec = await queryOne<{ courseId: string }>('SELECT course_id as "courseId" FROM sections WHERE id = $1', [sectionId]);
    if (!sec) {
      res.status(404).json({ success: false, error: 'Section not found' });
      return;
    }
    if (!(await verifyCourseOwnership(sec.courseId, req.user, res))) return;
    const id = `les-${sectionId}-${Date.now()}`;
    const lesson = await lmsDB.createLesson({
      id, sectionId, courseId: sec.courseId, title,
      type: type || 'video', videoUrl: videoUrl || '',
      duration: duration || '10 mins', durationSeconds: 600,
      orderIndex: 1, isFree: isFree ? 1 : 0, isPublished: 1,
      liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl
    });
    res.status(201).json({ success: true, data: lesson });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/lessons/:lessonId
router.put('/lessons/:lessonId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const lesson = await lmsDB.getLessonById(lessonId);
    if (!lesson) {
      res.status(404).json({ success: false, error: 'Lesson not found' });
      return;
    }
    if (!(await verifyCourseOwnership(lesson.courseId, req.user, res))) return;
    await lmsDB.updateLesson(lessonId, req.body);
    res.json({ success: true, message: 'Lesson updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/lessons/:lessonId
router.delete('/lessons/:lessonId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const lesson = await lmsDB.getLessonById(lessonId);
    if (!lesson) {
      res.status(404).json({ success: false, error: 'Lesson not found' });
      return;
    }
    if (!(await verifyCourseOwnership(lesson.courseId, req.user, res))) return;
    await lmsDB.deleteLesson(lessonId);
    res.json({ success: true, message: 'Lesson deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/lessons/:lessonId/live-stream-credentials
router.post('/lessons/:lessonId/live-stream-credentials', authenticate, requireAdmin, inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const lesson = await lmsDB.getLessonById(lessonId);
    if (!lesson) {
      res.status(404).json({ success: false, error: 'Lesson not found' });
      return;
    }

    const { regenerate } = req.body || {};
    let streamKey = lesson.liveStreamKey;
    if (!streamKey || regenerate) {
      streamKey = `ng_live_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
    }

    const customRtmpUrl = process.env.LIVE_RTMP_SERVER_URL || 'rtmp://localhost:1935/live';
    const playbackHlsUrl = `${process.env.LIVE_HLS_PLAYBACK_URL || 'http://localhost:8000/live'}/${streamKey}.m3u8`;

    await lmsDB.updateLesson(lessonId, {
      liveClassType: 'custom',
      liveStreamKey: streamKey,
      customRtmpUrl,
      playbackHlsUrl,
      liveMeetingUrl: playbackHlsUrl,
      videoUrl: lesson.videoUrl || playbackHlsUrl,
    });

    res.json({
      success: true,
      data: {
        lessonId,
        rtmpUrl: customRtmpUrl,
        streamKey,
        playbackHlsUrl,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/lessons/:lessonId/live-status
router.post('/lessons/:lessonId/live-status', authenticate, requireAdmin, inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const { isLive } = req.body || {};
    await lmsDB.updateLesson(lessonId, { isLive: Boolean(isLive) });
    res.json({ success: true, data: { lessonId, isLive: Boolean(isLive) } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// RTMP webhook secret guard
function verifyStreamWebhook(req: Request, res: Response): boolean {
  const secret = process.env.SRS_WEBHOOK_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      res.status(503).json({ success: false, error: 'Stream webhook secret not configured' });
      return false;
    }
    return true;
  }
  const provided = req.headers['x-srs-secret'] || req.query.secret;
  if (typeof provided !== 'string' || provided !== secret) {
    res.status(403).json({ success: false, error: 'Invalid stream webhook secret' });
    return false;
  }
  return true;
}

// POST /api/lms/streaming/on-publish (RTMP webhook)
router.post('/streaming/on-publish', async (req: Request, res: Response) => {
  if (!verifyStreamWebhook(req, res)) return;
  try {
    const streamKey = req.body?.name || req.body?.streamKey;
    if (!streamKey) {
      res.status(400).json({ success: false, error: 'Missing stream key' });
      return;
    }
    res.json({ success: true, streamKey, status: 'live' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/streaming/on-unpublish (RTMP webhook)
router.post('/streaming/on-unpublish', async (req: Request, res: Response) => {
  if (!verifyStreamWebhook(req, res)) return;
  try {
    const streamKey = req.body?.name || req.body?.streamKey;
    res.json({ success: true, streamKey, status: 'ended' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/courses/:courseId/quizzes
router.get('/courses/:courseId/quizzes', optionalAuth, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const list = await lmsDB.getQuizzesByCourseId(res.locals.owner.courseId);
    res.json({ success: true, data: isStaff(req) ? list : list.filter((q: any) => q.is_published !== false) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses/:courseId/quizzes
router.post('/courses/:courseId/quizzes', authenticate, inOrg('course', 'params.courseId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const quiz = await lmsDB.createQuiz({ ...req.body, id: undefined, courseId: res.locals.owner.courseId });
    res.status(201).json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/quizzes/:quizId
router.put('/quizzes/:quizId', authenticate, inOrg('quiz', 'params.quizId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    await lmsDB.updateQuiz(quizId, req.body);
    res.json({ success: true, message: 'Quiz updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/quizzes/:quizId
router.delete('/quizzes/:quizId', authenticate, inOrg('quiz', 'params.quizId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    await lmsDB.deleteQuiz(quizId);
    res.json({ success: true, message: 'Quiz deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/quizzes/:quizId/questions
// Answer keys and explanations go to staff only.
router.get('/quizzes/:quizId/questions', authenticate, inOrg('quiz', 'params.quizId'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const quiz = await lmsDB.getQuizById(quizId);
    if (!quiz || (!isStaff(req) && quiz.is_published === false)) {
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }
    if (!isStaff(req) && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Open this quiz through your scheduled live exam.' });
      return;
    }
    const list = await lmsDB.getQuestionsByQuizId(quizId);
    res.json({ success: true, data: isStaff(req) ? list : list.map(withoutAnswerKey) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/quizzes/:quizId/questions
router.post('/quizzes/:quizId/questions', authenticate, inOrg('quiz', 'params.quizId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const body = { ...req.body, quizId };
    let question;
    if (body.id) {
      const existing = await lmsDB.getQuestionById(body.id);
      if (!existing || existing.quiz_id !== quizId) {
        res.status(404).json({ success: false, error: 'Question not found in this quiz' });
        return;
      }
      await lmsDB.updateQuestion(body.id, body);
      question = body;
    } else {
      question = await lmsDB.createQuestion(body);
    }
    res.status(200).json({ success: true, data: question });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/questions/:questionId
router.put('/questions/:questionId', authenticate, inOrg('question', 'params.questionId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    await lmsDB.updateQuestion(questionId, req.body);
    res.json({ success: true, message: 'Question updated successfully', data: req.body });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/questions/:questionId
router.delete('/questions/:questionId', authenticate, inOrg('question', 'params.questionId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    await lmsDB.deleteQuestion(questionId);
    res.json({ success: true, message: 'Question deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/courses/:courseId/assignments
router.get('/courses/:courseId/assignments', authenticate, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const list = await lmsDB.getAssignmentsByCourseId(res.locals.owner.courseId);
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses/:courseId/assignments
router.post('/courses/:courseId/assignments', authenticate, inOrg('course', 'params.courseId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const assign = await lmsDB.createAssignment({ ...req.body, id: undefined, courseId: res.locals.owner.courseId });
    res.status(201).json({ success: true, data: assign });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/assignments/:assignmentId
router.put('/assignments/:assignmentId', authenticate, inOrg('assignment', 'params.assignmentId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
    await lmsDB.updateAssignment(assignmentId, req.body);
    res.json({ success: true, message: 'Assignment updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/assignments/:assignmentId
router.delete('/assignments/:assignmentId', authenticate, inOrg('assignment', 'params.assignmentId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
    await lmsDB.deleteAssignment(assignmentId);
    res.json({ success: true, message: 'Assignment deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/assignments/:assignmentId/submissions
router.get('/assignments/:assignmentId/submissions', authenticate, inOrg('assignment', 'params.assignmentId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
    const submissions = await lmsDB.getAssignmentSubmissions(assignmentId);
    res.json({ success: true, data: submissions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/mains/tests
router.get('/mains/tests', authenticate, inOrg('course', 'query.testSeriesId', { optional: true }), async (req: AuthRequest, res: Response) => {
  try {
    const { testSeriesId } = req.query;
    let list: any[] = [];
    if (testSeriesId && typeof testSeriesId === 'string') {
      list = await lmsDB.getAssignmentsByTestSeriesId(res.locals.owner.courseId);
    } else {
      list = await lmsDB.getAllMainsAssignments(orgOf(req));
    }
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/mains/tests/:id/submit
router.post('/mains/tests/:id/submit', authenticate, requireStudent, inOrg('assignment', 'params.id'), async (req: AuthRequest, res: Response) => {
  const assignmentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { submissionUrl, submissionText } = req.body;

  if (!submissionUrl) {
    res.status(400).json({ success: false, error: 'Answer Copy PDF file is required.' });
    return;
  }

  try {
    const test = await lmsDB.getAssignmentById(assignmentId);
    if (!test) {
      res.status(404).json({ success: false, error: 'Mains test not found.' });
      return;
    }

    const sub = await lmsDB.submitAssignmentResponse(req.user!.userId, assignmentId, submissionUrl, submissionText);
    res.status(201).json({ success: true, data: sub, message: 'Answer Copy submitted successfully for evaluation.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/mains/submissions/me
router.get('/mains/submissions/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const submissions = await lmsDB.getStudentMainsSubmissions(req.user!.userId);
    res.json({ success: true, data: submissions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/admin/students/:userId/attempts
router.get('/admin/students/:userId/attempts', authenticate, requireAdmin, inOrg('user', 'params.userId'), async (req: Request, res: Response) => {
  try {
    const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
    const attempts = await lmsDB.getAllStudentQuizAttempts(userId);
    res.json({ success: true, data: attempts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/admin/mains-submissions
router.get('/admin/mains-submissions', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const submissions = await lmsDB.getAllMainsSubmissionsForAdmin(orgOf(req));
    res.json({ success: true, data: submissions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/admin/mains-submissions/:submissionId/evaluate
router.put('/admin/mains-submissions/:submissionId/evaluate', authenticate, requireAdmin, inOrg('submission', 'params.submissionId'), async (req: AuthRequest, res: Response) => {
  const { grade, feedback, evaluatedCopyUrl, status } = req.body;
  const submissionId = Array.isArray(req.params.submissionId) ? req.params.submissionId[0] : req.params.submissionId;
  try {
    const ok = await lmsDB.evaluateMainsSubmission(submissionId, { grade, feedback, evaluatedCopyUrl, status: status || 'Evaluated', evaluatedBy: req.user!.userId });
    res.json({ success: ok, message: 'Mains submission evaluated successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/admin/database/export - every organization's data, so platform super-admins only
router.get('/admin/database/export', authenticate, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const data = await lmsDB.exportBackup();
    await systemDB.logAudit({
      actorId: req.user!.userId, actorEmail: req.user!.email, action: 'DATABASE_EXPORTED',
      entityType: 'database', ipAddress: req.ip, userAgent: req.headers['user-agent'],
    });
    const fileName = `twelve_edu_db_backup_${new Date().toISOString().split('T')[0]}.json`;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(JSON.stringify(data, null, 2));
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/exams/modules - list the organization's exam modules
router.get('/exams/modules', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const list = await lmsDB.getExamModules(orgOf(req));
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId
router.get('/exams/modules/:courseId', authenticate, inOrg('course', 'params.courseId'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const module = await lmsDB.getExamModuleByCourseId(courseId);
    if (!module) {
      res.status(404).json({ success: false, error: 'Exam module not found.' });
      return;
    }
    if (!isStaff(req)) module.quizzes = module.quizzes.filter((q: any) => q.is_published !== false);
    res.json({ success: true, data: module });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/quiz/:quizId
router.get('/exams/modules/:courseId/quiz/:quizId', authenticate, inOrg('course', 'params.courseId'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    if (!isStaff(req) && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Open this quiz through your scheduled live exam.' });
      return;
    }
    const quiz = await lmsDB.getExamQuiz(courseId, quizId);
    if (!quiz || (!isStaff(req) && quiz.is_published === false)) {
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }
    if (!isStaff(req)) quiz.questions = quiz.questions.map(withoutAnswerKey);
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:courseId/quiz/:quizId/submit
router.post('/exams/modules/:courseId/quiz/:quizId/submit', authenticate, requireStudent, inOrg('course', 'params.courseId'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const { answers, timeSpentSeconds, proctorData } = req.body;

    if (!isStaff(req) && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Submit this quiz through your scheduled live exam.' });
      return;
    }
    const result = await lmsDB.submitExamQuiz(req.user!.userId, courseId, quizId, answers, timeSpentSeconds, proctorData);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/student/modules - Student enrolled exam modules
router.get('/exams/student/modules', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const modules = await lmsDB.getStudentExamModules(req.user!.userId, orgOf(req));
    res.json({ success: true, data: modules });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/schedule
router.get('/exams/modules/:courseId/schedule', authenticate, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const schedule = await lmsDB.getExamSchedule(courseId);
    res.json({ success: true, data: schedule });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:courseId/schedule - Admin: schedule exam
router.post('/exams/modules/:courseId/schedule', authenticate, requireAdmin, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const schedule = await lmsDB.createExamSchedule({ ...req.body, courseId, createdBy: req.user!.userId });
    res.status(201).json({ success: true, data: schedule });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/results
router.get('/exams/modules/:courseId/results', authenticate, requireStudent, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const results = await lmsDB.getExamResults(req.user!.userId, courseId);
    res.json({ success: true, data: results });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ========== ADMIT CARD ENDPOINTS ==========

// GET /api/student/admit-card/me - Get current user's admit card
router.get('/student/admit-card/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const admitCard = await admissionDB.getStudentAdmitCard(req.user!.userId);
    if (!admitCard) {
      res.status(404).json({ success: false, error: 'Admit card not found. It may not be generated yet.' });
      return;
    }
    res.json({ success: true, data: admitCard });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/student/admit-card/:id/download - Mark admit card as downloaded
router.post('/student/admit-card/:id/download', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const admitCardId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await admissionDB.markAdmitCardDownloaded(admitCardId, req.user!.userId);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/lms/courses/:courseId/access-code - Admin/instructor set or clear course enrollment access code
router.patch('/courses/:courseId/access-code', authenticate, inOrg('course', 'params.courseId'), canManageCourse, async (req: AuthRequest, res: Response) => {
  try {
    await execute(`ALTER TABLE courses ADD COLUMN IF NOT EXISTS access_code VARCHAR(40)`);
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const raw = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim().toUpperCase() : '';
    const code = raw ? raw.slice(0, 40) : null;
    await execute('UPDATE courses SET access_code = $1, updated_at = NOW() WHERE id = $2 AND organization_id = $3', [code, courseId, orgOf(req)]);
    res.json({ success: true, data: { courseId, accessCode: code } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses/:courseId/enroll-with-code - Student enrolls into an org course using its access code
router.post('/courses/:courseId/enroll-with-code', authenticate, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    await execute(`ALTER TABLE courses ADD COLUMN IF NOT EXISTS access_code VARCHAR(40)`);
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const provided = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim().toUpperCase() : '';
    if (!provided) {
      res.status(400).json({ success: false, error: 'Access code is required.' });
      return;
    }
    const orgId = orgOf(req);
    const course = await queryOne<any>(
      'SELECT id, title, access_code FROM courses WHERE id = $1 AND organization_id = $2',
      [courseId, orgId]
    );
    if (!course) {
      res.status(404).json({ success: false, error: 'Course not found in your organization.' });
      return;
    }
    if (!course.access_code || String(course.access_code).toUpperCase() !== provided) {
      res.status(403).json({ success: false, error: 'Invalid course access code.' });
      return;
    }
    const existing = await queryOne<any>(
      'SELECT id, status FROM enrollments WHERE user_id = $1 AND course_id = $2 AND organization_id = $3',
      [req.user!.userId, courseId, orgId]
    );
    if (existing) {
      await execute(`UPDATE enrollments SET status = 'ACTIVE', updated_at = NOW() WHERE id = $1`, [existing.id]);
      res.json({ success: true, data: { enrollmentId: existing.id, courseId, status: 'ACTIVE', alreadyEnrolled: true } });
      return;
    }
    const enrollmentId = uuidv4();
    await execute(
      `INSERT INTO enrollments (id, user_id, course_id, organization_id, status, enrolled_at, updated_at)
       VALUES ($1, $2, $3, $4, 'ACTIVE', NOW(), NOW())`,
      [enrollmentId, req.user!.userId, courseId, orgId]
    );
    res.status(201).json({ success: true, data: { enrollmentId, courseId, status: 'ACTIVE' } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admission exam for students: checks, live exam and results
router.use('/student/exam', studentExamRouter);

export default router;
