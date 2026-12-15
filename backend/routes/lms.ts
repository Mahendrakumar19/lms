import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireStudent, requireAdmin } from '../middleware/role';
import { lmsDB, admissionDB, examSecurityDB } from '../dbPostgres';
import { queryOne } from '../config/database';
import { orgOf, belongsToOrg, crossOrg, loadCourseInOrg, loadUserInOrg } from '../services/tenant';

const router = Router();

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
  const role = String(user?.role || '').toUpperCase();
  const userOrg = user?.organizationId || 'default-org';
  // Checked before the admin shortcut: deleting a course cascades to its enrollments and payments.
  if (course.organizationId && course.organizationId !== userOrg) {
    res.status(403).json({ success: false, error: 'Cross-organization access denied' });
    return false;
  }
  if (role === 'ADMIN') return true;
  if (!course.instructorId || course.instructorId !== user?.userId) {
    res.status(403).json({ success: false, error: 'Not authorized to modify this course' });
    return false;
  }
  return true;
}

// GET /api/lms/courses - Public/Tenant-scoped: list courses
router.get('/courses', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const includeUnpublished = Boolean(req.user) && req.query.includeUnpublished === 'true';
    const courses = await lmsDB.getCourses(includeUnpublished);
    const userOrg = req.user?.organizationId || 'default-org';
    const filtered = req.user
      ? courses.filter((c: any) => !c.organizationId || c.organizationId === userOrg)
      : courses.filter((c: any) => c.isPublished === true || c.isPublished === 1);
    res.json({ success: true, data: filtered });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses - Admin: create a course
router.post('/courses', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const course = await lmsDB.createCourse({
      ...req.body,
      organizationId: req.user?.organizationId || 'default-org',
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
    if (req.user && course.organizationId && course.organizationId !== userOrg) {
      res.status(403).json({ success: false, error: 'Cross-organization access denied' });
      return;
    }
    if (!req.user && course.isPublished !== true && course.isPublished !== 1) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    res.json({ success: true, data: course });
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
    if (req.user && course.organizationId && course.organizationId !== userOrg) {
      res.status(403).json({ success: false, error: 'Cross-organization access denied' });
      return;
    }
    if (!req.user && course.isPublished !== true && course.isPublished !== 1) {
      res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
      return;
    }
    let enrolled = false;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const { verifyAccessToken } = await import('../services/jwt');
        const token = authHeader.split(' ')[1];
        const payload = verifyAccessToken(token);
        if (payload.role === 'admin' || payload.role === 'faculty') {
          enrolled = true;
        } else {
          enrolled = await lmsDB.isEnrolled(payload.userId, id);
        }
      } catch {
        enrolled = false;
      }
    }

    const sections = await lmsDB.getSectionsByCourseId(id);
    const sectionsWithLessons = await Promise.all(
      sections.map(async (section: any) => {
        const lessons = await lmsDB.getLessonsBySectionId(section.id);
        return {
          ...section,
          lessons: lessons.map((lesson: any) => ({
            ...lesson,
            videoUrl: (enrolled || lesson.isFree) ? lesson.videoUrl : null,
            liveMeetingUrl: (enrolled || lesson.isFree) ? lesson.liveMeetingUrl : null,
            recordingUrl: (enrolled || lesson.isFree) ? lesson.recordingUrl : null,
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
router.post('/enrollments', authenticate, async (req: AuthRequest, res: Response) => {
  const { courseId, paymentOrderId, amountPaid } = req.body;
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
    // An enrollment may not cite an order that belongs to someone else.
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

    const enrollment = await lmsDB.createEnrollment(req.user!.userId, course.id, paymentOrderId, amountPaid, orgOf(req));
    res.status(201).json({ success: true, data: enrollment });
  } catch (err: any) {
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
router.get('/progress/:courseId', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const progress = await lmsDB.getUserProgress(req.user!.userId, courseId);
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

router.post('/progress', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  const parsed = ProgressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  try {
    const ok = await lmsDB.saveProgress(req.user!.userId, parsed.data);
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
router.post('/lessons/:lessonId/live-stream-credentials', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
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
router.post('/lessons/:lessonId/live-status', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const { isLive } = req.body || {};
    await lmsDB.updateLesson(lessonId, { isLive: Boolean(isLive) });
    res.json({ success: true, data: { lessonId, isLive: Boolean(isLive) } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/streaming/on-publish (RTMP webhook)
router.post('/streaming/on-publish', async (req: Request, res: Response) => {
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
  try {
    const streamKey = req.body?.name || req.body?.streamKey;
    res.json({ success: true, streamKey, status: 'ended' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/courses/:courseId/quizzes
router.get('/courses/:courseId/quizzes', async (req: Request, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const includeUnpublished = req.query.includeUnpublished === 'true' || req.query.admin === 'true';
    let enrolled = false;
    let isAdminOrFaculty = includeUnpublished;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const { verifyAccessToken } = await import('../services/jwt');
        const payload = verifyAccessToken(token);
        if (payload.role === 'admin' || payload.role === 'faculty') {
          enrolled = true;
          isAdminOrFaculty = true;
        } else {
          enrolled = await lmsDB.isEnrolled(payload.userId, courseId);
        }
      } catch {
        enrolled = false;
      }
    }

    const list = await lmsDB.getQuizzesByCourseId(courseId);
    if (isAdminOrFaculty) {
      res.json({ success: true, data: list });
      return;
    }
    const published = list.filter((q: any) => q.isPublished !== false);
    res.json({ success: true, data: published });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses/:courseId/quizzes
router.post('/courses/:courseId/quizzes', async (req, res) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const quiz = await lmsDB.createQuiz({ ...req.body, courseId });
    res.status(201).json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/quizzes/:quizId
router.put('/quizzes/:quizId', async (req, res) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    await lmsDB.updateQuiz(quizId, req.body);
    res.json({ success: true, message: 'Quiz updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/quizzes/:quizId
router.delete('/quizzes/:quizId', async (req, res) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    await lmsDB.deleteQuiz(quizId);
    res.json({ success: true, message: 'Quiz deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/quizzes/:quizId/questions
router.get('/quizzes/:quizId/questions', async (req, res) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const list = await lmsDB.getQuestionsByQuizId(quizId);
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/quizzes/:quizId/questions
router.post('/quizzes/:quizId/questions', async (req, res) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const body = { ...req.body, quizId };
    let question;
    if (body.id) {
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
router.put('/questions/:questionId', async (req, res) => {
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    await lmsDB.updateQuestion(questionId, req.body);
    res.json({ success: true, message: 'Question updated successfully', data: req.body });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/questions/:questionId
router.delete('/questions/:questionId', async (req, res) => {
  try {
    const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
    await lmsDB.deleteQuestion(questionId);
    res.json({ success: true, message: 'Question deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/courses/:courseId/assignments
router.get('/courses/:courseId/assignments', async (req, res) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const list = await lmsDB.getAssignmentsByCourseId(courseId);
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/courses/:courseId/assignments
router.post('/courses/:courseId/assignments', async (req, res) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const assign = await lmsDB.createAssignment({ ...req.body, courseId });
    res.status(201).json({ success: true, data: assign });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/assignments/:assignmentId
router.put('/assignments/:assignmentId', async (req, res) => {
  try {
    const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
    await lmsDB.updateAssignment(assignmentId, req.body);
    res.json({ success: true, message: 'Assignment updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/assignments/:assignmentId
router.delete('/assignments/:assignmentId', async (req, res) => {
  try {
    const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
    await lmsDB.deleteAssignment(assignmentId);
    res.json({ success: true, message: 'Assignment deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/assignments/:assignmentId/submissions
router.get('/assignments/:assignmentId/submissions', async (req, res) => {
  try {
    const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
    const submissions = await lmsDB.getAssignmentSubmissions(assignmentId);
    res.json({ success: true, data: submissions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/mains/tests
router.get('/mains/tests', async (req: Request, res: Response) => {
  try {
    const { testSeriesId } = req.query;
    let list: any[] = [];
    if (testSeriesId && typeof testSeriesId === 'string') {
      list = await lmsDB.getAssignmentsByTestSeriesId(testSeriesId);
    } else {
      list = await lmsDB.getAllMainsAssignments();
    }
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/mains/tests/:id/submit
router.post('/mains/tests/:id/submit', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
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
router.get('/admin/students/:userId/attempts', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
    const attempts = await lmsDB.getAllStudentQuizAttempts(userId);
    res.json({ success: true, data: attempts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/admin/mains-submissions
router.get('/admin/mains-submissions', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const submissions = await lmsDB.getAllMainsSubmissionsForAdmin();
    res.json({ success: true, data: submissions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/admin/mains-submissions/:submissionId/evaluate
router.put('/admin/mains-submissions/:submissionId/evaluate', authenticate, requireAdmin, async (req: Request, res: Response) => {
  const { grade, feedback, evaluatedCopyUrl, status } = req.body;
  const submissionId = Array.isArray(req.params.submissionId) ? req.params.submissionId[0] : req.params.submissionId;
  try {
    const ok = await lmsDB.evaluateMainsSubmission(submissionId, { grade, feedback, evaluatedCopyUrl, status: status || 'Evaluated' });
    res.json({ success: ok, message: 'Mains submission evaluated successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/admin/database/export
router.get('/admin/database/export', async (req: Request, res: Response) => {
  try {
    const data = await lmsDB.exportBackup();
    const fileName = `twelve_edu_db_backup_${new Date().toISOString().split('T')[0]}.json`;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(JSON.stringify(data, null, 2));
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules - Public: list exam modules
router.get('/exams/modules', async (req, res) => {
  try {
    const list = await lmsDB.getExamModules();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId
router.get('/exams/modules/:courseId', async (req: Request, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const module = await lmsDB.getExamModuleByCourseId(courseId);
    if (!module) {
      res.status(404).json({ success: false, error: 'Exam module not found.' });
      return;
    }
    res.json({ success: true, data: module });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/quiz/:quizId
router.get('/exams/modules/:courseId/quiz/:quizId', async (req: Request, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const quiz = await lmsDB.getExamQuiz(courseId, quizId);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:courseId/quiz/:quizId/submit
router.post('/exams/modules/:courseId/quiz/:quizId/submit', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const { answers, timeSpentSeconds, proctorData } = req.body;

    const result = await lmsDB.submitExamQuiz(req.user!.userId, courseId, quizId, answers, timeSpentSeconds, proctorData);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/student/modules - Student enrolled exam modules
router.get('/exams/student/modules', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const modules = await lmsDB.getStudentExamModules(req.user!.userId);
    res.json({ success: true, data: modules });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/schedule
router.get('/exams/modules/:courseId/schedule', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const schedule = await lmsDB.getExamSchedule(courseId);
    res.json({ success: true, data: schedule });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:courseId/schedule - Admin: schedule exam
router.post('/exams/modules/:courseId/schedule', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const schedule = await lmsDB.createExamSchedule({ ...req.body, courseId });
    res.status(201).json({ success: true, data: schedule });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/results
router.get('/exams/modules/:courseId/results', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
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

// ========== PRE-EXAM CHECK ENDPOINTS ==========

// GET /api/student/exam/validate-token/:token - Validate exam token
router.get('/student/exam/validate-token/:token', async (req: Request, res: Response) => {
  try {
    const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
    const validation = await examSecurityDB.validateExamToken(token);
    if (!validation.valid) {
      res.status(401).json({ success: false, error: validation.error });
      return;
    }
    res.json({ success: true, data: validation.data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/student/exam/validate-device - Validate device fingerprint
router.post('/student/exam/validate-device', async (req: Request, res: Response) => {
  try {
    const { token, fingerprint } = req.body;
    if (!token || !fingerprint) {
      res.status(400).json({ success: false, error: 'Token and fingerprint are required.' });
      return;
    }
    const result = await examSecurityDB.validateDeviceForExam(token, fingerprint);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/student/exam/check-vpn-proxy - Check for VPN/Proxy
router.get('/student/exam/check-vpn-proxy', async (req: Request, res: Response) => {
  try {
    // In production, use IP geolocation service
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const result = await examSecurityDB.checkVPNProxy(ip);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ========== LIVE EXAM ENDPOINTS ==========

// GET /api/student/exam/start/:token - Start exam session
router.get('/student/exam/start/:token', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
    const session = await examSecurityDB.startExamSession(req.user!.userId, token);
    if (!session) {
      res.status(401).json({ success: false, error: 'Invalid or expired exam token.' });
      return;
    }
    res.json({ success: true, data: session });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/student/exam/:attemptId/save - Auto-save answers
router.post('/student/exam/:attemptId/save', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
    const result = await examSecurityDB.saveExamAnswers(attemptId, req.user!.userId, req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/student/exam/:attemptId/submit - Submit exam
router.post('/student/exam/:attemptId/submit', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
    const result = await examSecurityDB.submitExam(attemptId, req.user!.userId, req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/student/exam/:attemptId/proctoring-events - Submit proctoring events
router.post('/student/exam/:attemptId/proctoring-events', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
    const { events } = req.body;
    await examSecurityDB.saveProctoringEvents(attemptId, req.user!.userId, events);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/student/exam/result/:attemptId - Get exam result
router.get('/student/exam/result/:attemptId', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
    const result = await examSecurityDB.getExamResult(attemptId, req.user!.userId);
    if (!result) {
      res.status(404).json({ success: false, error: 'Result not found.' });
      return;
    }
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/student/exam/results - Get all exam results for student
router.get('/student/exam/results', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const results = await lmsDB.getStudentExamResults(req.user!.userId);
    res.json({ success: true, data: results });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
