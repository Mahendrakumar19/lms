import { Router, Request, Response } from 'express';
import { dispatchOrgWebhook } from './integrations';
import multer from 'multer';
import { z } from 'zod';
import { authenticate, AuthError, AuthRequest, requiredAccessIdentity, resolveAccessIdentity, sendAuthError } from '../middleware/auth';
import { DatabaseCheckoutError } from '../config/database';
import { decodeExamBody } from '../middleware/examIntake';
import { requireAdmin, requireStudent } from '../middleware/role';
import { lmsDB, systemDB } from '../dbPostgres';
import { controlEnabled, systemControls } from '../middleware/systemControls';
import { examRateLimiters } from '../middleware/rateLimiter';
import { inOrg, orgOf, resolveCourseExamSchedule } from '../services/tenant';
import { studentAttempt } from '../services/quizVisibility';
import { enterLiveExam, isLiveQuiz, LiveExamError, livePaperSummaries } from '../services/liveExam';
import { LiveExamBusy, withLiveExamAdmission } from '../services/liveExamAdmission';
import liveExamRouter from './liveExam';
import { verifySebRequest } from '../services/seb';

const router = Router();
router.use('/live', liveExamRouter);

const scheduleInput = z.object({
  startDate: z.iso.datetime({ offset: true }),
  endDate: z.iso.datetime({ offset: true }),
  quizIds: z.array(z.string()).max(100).optional(),
  instructions: z.string().trim().max(4000).optional(),
  live: z.boolean().optional(),
}).refine(data => Date.parse(data.endDate) > Date.parse(data.startDate), { message: 'End time must be after start time.' });

function isSessionOpen(schedule: any, now: number): boolean {
  return schedule.is_active && (!schedule.start_date || new Date(schedule.start_date).getTime() <= now)
    && (!schedule.end_date || new Date(schedule.end_date).getTime() > now);
}

function quizInSchedule(schedule: any, quizId: string): boolean {
  return !schedule.quiz_ids?.length || schedule.quiz_ids.includes(quizId);
}

function studentQuizResult(attempt: any, quiz: any, staff: boolean) {
  const { id, score, totalMarks, percentage, passed, timeSpentSeconds, proctorData } = attempt;
  const answers = staff ? attempt.answers : studentAttempt({ answers: attempt.answers, show_results_immediately: quiz.show_results_immediately }).answers;
  return { attemptId: id, score, totalMarks, percentage, passed, timeSpentSeconds, answers,
    proctorViolations: proctorData?.violationCount || 0, autoSubmitted: proctorData?.autoSubmitted || false };
}

router.get('/modules/:courseId/operations', authenticate, requireAdmin, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response, next) => {
  try {
    const courseId = res.locals.owner.courseId;
    const [quizzes, schedules, candidates] = await Promise.all([
      lmsDB.getExamQuizSummary(courseId), lmsDB.getExamSchedules(courseId), lmsDB.countActiveExamCandidates(courseId, orgOf(req))
    ]);
    res.json({ success: true, data: {
      candidates,
      quizzes,
      schedules: schedules.map(schedule => ({ id: schedule.id, startDate: schedule.start_date, endDate: schedule.end_date, enabled: schedule.is_active }))
    } });
  } catch (error) { next(error); }
});

// GET /api/exams/modules - Admin: List all exam modules (courses with quizzes)
router.get('/modules', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    // Exam modules only: ordinary courses with quizzes belong to the LMS screens.
    const courses = (await lmsDB.getCourses(true, orgOf(req))).filter((c: any) => c.type !== 'course');

    const modulesWithQuizzes = [];
    for (const course of courses) {
      const quizzes = await lmsDB.getQuizzesByCourseId(course.id);
      if (quizzes.length > 0) {
        modulesWithQuizzes.push({
          ...course,
          quizCount: quizzes.length,
          totalQuestions: 0 // Will be calculated per quiz
        });
      }
    }

    res.json({ success: true, data: modulesWithQuizzes });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId - Get full exam module with all quizzes and questions
router.get('/modules/:courseId', authenticate, examRateLimiters.loadQuiz, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';

    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }

    // Use the actual course UUID for database queries
    const actualCourseId = course.id;

    // Check enrollment for students
    let enrolled = isAdmin;
    if (!isAdmin) {
      enrolled = await lmsDB.isEnrolled(req.user!.userId, actualCourseId);
      if (!enrolled) {
        res.status(403).json({ success: false, error: 'Not enrolled in this module' });
        return;
      }
    }

    // Get all quizzes for this course
    const quizzes = (await lmsDB.getQuizzesByCourseId(actualCourseId, !isAdmin))
      .filter((q: any) => isAdmin || q.is_published !== false);

    // Get questions for each quiz
    const quizzesWithQuestions = await Promise.all(
      quizzes.map(async (quiz: any) => {
        const questions = await lmsDB.getQuestionsByQuizId(quiz.id);
        const sanitizedQuestions = questions.map((q: any) => {
          let options = q.options;
          if (typeof options === 'string') {
            try { options = JSON.parse(options); } catch (_) { options = []; }
          }
          return {
            id: q.id,
            quizId: q.quiz_id,
            questionText: q.question_text,
            type: q.type,
            options,
            marks: q.marks,
            orderIndex: q.order_index,
            ...(isAdmin ? { correctAnswer: q.correct_answer, explanation: q.explanation } : {})
          };
        });

        return {
          ...quiz,
          questions: sanitizedQuestions,
          questionCount: questions.length,
          totalMarks: questions.reduce((sum: number, q: any) => sum + (Number(q.marks) || 1), 0)
        };
      })
    );

    // Get student's previous attempts if not admin
    let previousAttempts: any[] = [];
    if (!isAdmin) {
      for (const quiz of quizzes) {
        const attempts = await lmsDB.getQuizAttemptsByUserAndQuiz(req.user!.userId, quiz.id);
        previousAttempts.push(...attempts.map(studentAttempt));
      }
    }

    res.json({
      success: true,
      data: {
        course,
        quizzes: quizzesWithQuestions,
        previousAttempts,
        isEnrolled: enrolled,
        canAttempt: isAdmin || enrolled
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/quiz/:quizId - Get single quiz with questions
router.get('/modules/:courseId/quiz/:quizId', authenticate, examRateLimiters.loadQuiz, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId, quizId: rawQuizId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const quizId = Array.isArray(rawQuizId) ? rawQuizId[0] : rawQuizId;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';

    // Verify course exists
    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }

    // Use the actual course UUID for database queries
    const actualCourseId = course.id;

    // Check enrollment for students
    let enrolled = isAdmin;
    if (!isAdmin) {
      enrolled = await lmsDB.isEnrolled(req.user!.userId, actualCourseId);
      if (!enrolled) {
        res.status(403).json({ success: false, error: 'Not enrolled in this module' });
        return;
      }
    }

    // Get quiz
    // Looked up through the course, so a quiz of another course cannot be opened with this one's enrollment.
    const quiz = (await lmsDB.getQuizzesByCourseId(actualCourseId)).find((q: any) => q.id === quizId);

    if (!quiz || (!isAdmin && quiz.is_published === false)) {
      res.status(404).json({ success: false, error: 'Quiz not found in this module' });
      return;
    }

    if (!isAdmin && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Open this quiz through your scheduled live exam.' });
      return;
    }
    // Get questions
    const questions = await lmsDB.getQuestionsByQuizId(quizId);
    const sanitizedQuestions = questions.map((q: any) => {
      let options = q.options;
      if (typeof options === 'string') {
        try { options = JSON.parse(options); } catch (_) { options = []; }
      }
      return {
        id: q.id,
        quizId: q.quiz_id,
        questionText: q.question_text,
        type: q.type,
        options,
        marks: q.marks,
        orderIndex: q.order_index,
        ...(isAdmin ? { correctAnswer: q.correct_answer, explanation: q.explanation } : {})
      };
    });

    // Get previous attempts
    let previousAttempts: any[] = [];
    if (!isAdmin) {
      previousAttempts = (await lmsDB.getQuizAttemptsByUserAndQuiz(req.user!.userId, quizId)).map(studentAttempt);
    }

    res.json({
      success: true,
      data: {
        course,
        quiz: {
          ...quiz,
          questions: sanitizedQuestions,
          questionCount: questions.length,
          totalMarks: questions.reduce((sum: number, q: any) => sum + (Number(q.marks) || 1), 0)
        },
        previousAttempts,
        isEnrolled: enrolled,
        canAttempt: isAdmin || enrolled
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:courseId/quiz/:quizId/submit - Submit quiz attempt with proctor data
router.post('/modules/:courseId/quiz/:quizId/submit', authenticate, examRateLimiters.submitExam, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId, quizId: rawQuizId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const quizId = Array.isArray(rawQuizId) ? rawQuizId[0] : rawQuizId;
    const { answers, timeSpentSeconds, proctorData, scheduleId } = req.body;

    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';

    // Verify course exists and get actual UUID
    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }
    const actualCourseId = course.id;

    let enrolled = isAdmin;
    if (!isAdmin) {
      enrolled = await lmsDB.isEnrolled(req.user!.userId, actualCourseId);
      if (!enrolled) {
        res.status(403).json({ success: false, error: 'Not enrolled in this module' });
        return;
      }
    }

    // Verify quiz belongs to course
    const quizzes = await lmsDB.getQuizzesByCourseId(actualCourseId);
    const quiz = quizzes.find((q: any) => q.id === quizId);
    if (!quiz || (!isAdmin && quiz.is_published === false)) {
      res.status(404).json({ success: false, error: 'Quiz not found' });
      return;
    }

    if (!isAdmin && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Submit this quiz through your scheduled live exam.' });
      return;
    }
    const schedules = await lmsDB.getExamSchedules(actualCourseId);
    const selectedSchedule = scheduleId !== undefined
      ? schedules.find(schedule => schedule.id === scheduleId && quizInSchedule(schedule, quizId))
      : schedules.find(schedule => quizInSchedule(schedule, quizId) && isSessionOpen(schedule, Date.now()));
    if (scheduleId !== undefined && !selectedSchedule) {
      res.status(404).json({ success: false, error: 'No matching session was found for this quiz.' });
      return;
    }
    const closed = !selectedSchedule || !isSessionOpen(selectedSchedule, Date.now());
    if (!isAdmin && closed && schedules.some(schedule => quizInSchedule(schedule, quizId))) {
      const previous = selectedSchedule && await lmsDB.getScheduledQuizAttempt(req.user!.userId, quizId, selectedSchedule.id);
      if (previous) {
        res.json({ success: true, data: studentQuizResult(previous, quiz, false) });
        return;
      }
      res.status(409).json({ success: false, error: 'This quiz is outside its scheduled session window.' });
      return;
    }

    // Get questions for evaluation
    const questions = await lmsDB.getQuestionsByQuizId(quizId);
    let score = 0;
    let totalMarks = 0;
    const evaluatedAnswers: any[] = [];

    for (const q of questions) {
      const qMarks = Number(q.marks) || 1;
      totalMarks += qMarks;
      const userAnswer = answers?.[q.id];
      const isCorrect = userAnswer !== undefined && String(userAnswer) === String(q.correct_answer);

      if (isCorrect) {
        score += qMarks;
      }

      evaluatedAnswers.push({
        questionId: q.id,
        userAnswer,
        correctAnswer: isAdmin ? q.correct_answer : undefined,
        isCorrect,
        explanation: isAdmin ? q.explanation : undefined,
        marksAwarded: isCorrect ? qMarks : 0
      });
    }

    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
    const passed = percentage >= (quiz.passing_marks || 40);

    const attempt = {
      userId: req.user!.userId,
      quizId,
      courseId: actualCourseId,
      scheduleId: isAdmin ? undefined : selectedSchedule?.id,
      score,
      totalMarks,
      percentage,
      passed,
      timeSpentSeconds: timeSpentSeconds || 0,
      answers: evaluatedAnswers,
      proctorData: proctorData || null,
      completedAt: new Date().toISOString()
    };

    // Save attempt using PostgreSQL
    const savedAttempt = await lmsDB.createQuizAttempt(attempt);

    void dispatchOrgWebhook(orgOf(req), 'exam.submitted', {
      attemptId: savedAttempt?.id,
      userId: req.user?.userId,
      courseId: attempt.courseId,
      quizId: attempt.quizId,
      score,
      totalMarks,
      percentage,
      passed,
    });

    res.json({
      success: true,
      data: studentQuizResult(savedAttempt, quiz, isAdmin)
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/results - Get all results for a module (admin)
router.get('/modules/:courseId/results', authenticate, requireAdmin, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;

    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }

    const actualCourseId = course.id;

    const quizzes = await lmsDB.getQuizzesByCourseId(actualCourseId);
    const quizIds = quizzes.map(q => q.id);

    // Get all attempts for these quizzes - using direct query
    const attempts = await lmsDB.getAllQuizAttemptsByQuizIds(quizIds, orgOf(req));

    // Enrich with user info
    const enrichedAttempts = attempts.map((attempt: any) => {
      const user = { full_name: attempt.student_name, email: attempt.student_email, mobile: attempt.student_mobile };
      const quiz = quizzes.find((q: any) => q.id === attempt.quiz_id);
      return {
        ...attempt,
        studentName: user?.full_name || 'Unknown',
        studentEmail: user?.email || '',
        studentMobile: user?.mobile || '',
        quizTitle: quiz?.title || 'Unknown'
      };
    });

    // Calculate stats
    const stats = {
      totalAttempts: enrichedAttempts.length,
      totalStudents: new Set(enrichedAttempts.map(a => a.user_id)).size,
      averageScore: enrichedAttempts.length > 0
        ? Math.round(enrichedAttempts.reduce((sum, a) => sum + a.percentage, 0) / enrichedAttempts.length)
        : 0,
      passRate: enrichedAttempts.length > 0
        ? Math.round((enrichedAttempts.filter(a => a.passed).length / enrichedAttempts.length) * 100)
        : 0
    };

    res.json({
      success: true,
      data: {
        course,
        quizzes,
        attempts: enrichedAttempts,
        stats
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/student/modules - Student: Get enrolled modules with exam info
router.get('/student/modules', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const enrollments = await lmsDB.getUserEnrollments(req.user!.userId, req.user!.organizationId || 'default-org');

    const modulesWithExams = await Promise.all(
      enrollments.map(async (enrollment: any) => {
        const quizzes = await lmsDB.getQuizzesByCourseId(enrollment.course_id);
        const publishedQuizzes = quizzes.filter((q: any) => q.is_published !== false);

        // Get attempt counts
        let attemptsCount = 0;
        let bestScore = 0;
        for (const quiz of publishedQuizzes) {
          const attempts = await lmsDB.getQuizAttemptsByUserAndQuiz(req.user!.userId, quiz.id);
          attemptsCount += attempts.length;
          if (attempts.length > 0) {
            const maxScore = Math.max(...attempts.map(a => a.percentage || 0));
            bestScore = Math.max(bestScore, maxScore);
          }
        }

        return {
          ...enrollment,
          quizCount: publishedQuizzes.length,
          attemptsCount,
          bestScore,
          hasExams: publishedQuizzes.length > 0
        };
      })
    );

    res.json({
      success: true,
      data: modulesWithExams.filter(m => m.hasExams)
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:courseId/schedule - Admin: Schedule exam for module
router.post('/modules/:courseId/schedule', authenticate, requireAdmin, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const input = scheduleInput.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ success: false, error: 'Enter a valid start time and a later end time.' });
      return;
    }
    const { startDate, endDate, quizIds, instructions, live } = input.data;

    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }

    const actualCourseId = course.id;

    if (!course.isPublished || !['exam', 'entrance_exam', 'test_series'].includes(course.type)) {
      res.status(409).json({ success: false, error: 'Publish the exam before scheduling a session.' });
      return;
    }

    const courseQuizIds = (await lmsDB.getExamQuizSummary(actualCourseId)).filter(q => q.published && q.questionCount > 0).map(q => q.id);
    if (!courseQuizIds.length) {
      res.status(409).json({ success: false, error: 'Publish a quiz with questions before scheduling this exam.' });
      return;
    }
    if (quizIds && (!Array.isArray(quizIds) || quizIds.some((id: any) => !courseQuizIds.includes(id)))) {
      res.status(400).json({ success: false, error: 'quizIds must all belong to this module' });
      return;
    }

    // Store schedule info
    const schedule = await lmsDB.createExamSchedule({
      courseId: actualCourseId,
      title: `Exam for ${course.title}`,
      description: instructions || '',
      startDate,
      endDate,
      quizIds: quizIds?.length ? quizIds : courseQuizIds,
      instructions: instructions || '',
      isActive: true,
      live,
      createdBy: req.user!.userId
    });

    res.json({
      success: true,
      data: schedule,
      message: 'Exam session scheduled.'
    });
  } catch (err: any) {
    res.status(err instanceof LiveExamError ? err.status : 500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/schedule - Get exam schedule
router.get('/modules/:courseId/schedule', authenticate, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;

    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }

    const actualCourseId = course.id;
    const schedules = await lmsDB.getExamSchedules(actualCourseId);

    res.json({ success: true, data: schedules });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/attempt/:attemptId - Get single attempt details
router.get('/attempt/:attemptId', authenticate, examRateLimiters.viewResults, inOrg('attempt', 'params.attemptId'), async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId: rawAttemptId } = req.params;
    const attemptId = Array.isArray(rawAttemptId) ? rawAttemptId[0] : rawAttemptId;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';

    const attempt = await lmsDB.getQuizAttemptById(attemptId, orgOf(req));
    if (!attempt) {
      res.status(404).json({ success: false, error: 'Attempt not found' });
      return;
    }

    // Check authorization
    if (!isAdmin && attempt.user_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'Not authorized to view this attempt' });
      return;
    }

    res.json({ success: true, data: isAdmin ? attempt : studentAttempt(attempt) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM SESSION ENDPOINTS
// ============================================

// GET /api/exams/modules/:examId/sessions - Get available exam sessions
router.get('/modules/:examId/sessions', authenticate, reqStudent, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    // Get course
    const course = await lmsDB.getCourseById(examId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Exam course not found' });
      return;
    }

    // Check enrollment
    const isEnrolled = await lmsDB.isEnrolled(req.user!.userId, course.id);
    if (!isEnrolled) {
      res.status(403).json({ success: false, error: 'Not enrolled in this exam' });
      return;
    }

    // Get all quizzes for this exam
    const quizzes = await lmsDB.getQuizzesByCourseId(course.id);
    const publishedQuizzes = quizzes.filter((q: any) => q.is_published !== false);

    // Get scheduled sessions
    const schedules = await lmsDB.getExamSchedules(course.id);
    const now = Date.now();

    // Build available sessions
    const sessions = schedules.map((schedule: any, index: number) => ({
      id: `${schedule.id || index}`,
      courseId: course.id,
      scheduleId: schedule.id,
      live: schedule.live_enabled === true,
      title: schedule.title || course.title,
      startDate: schedule.start_date,
      endDate: schedule.end_date,
      isActive: schedule.is_active,
      quizCount: publishedQuizzes.length,
      totalQuestions: publishedQuizzes.reduce((sum: number, q: any) => sum + (q.question_count || 0), 0),
      duration: course.duration_hours || 3,
      instructions: schedule.instructions,
      canAttempt: isSessionOpen(schedule, now)
    }));

    res.json({
      success: true,
      data: {
        course,
        quizzes: publishedQuizzes,
        sessions,
        activeSession: sessions.find(s => s.canAttempt) || null
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:examId/sessions/:sessionId - Get exam session details
router.get('/modules/:examId/sessions/:sessionId', authenticate, reqStudent, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId, sessionId: rawSessionId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
    const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;

    // Get course
    const course = await lmsDB.getCourseById(examId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Exam course not found' });
      return;
    }

    // Check enrollment
    const isEnrolled = await lmsDB.isEnrolled(req.user!.userId, course.id);
    if (!isEnrolled) {
      res.status(403).json({ success: false, error: 'Not enrolled in this exam' });
      return;
    }

    // Get schedule
    const schedules = await lmsDB.getExamSchedules(course.id);
    const schedule = schedules.find((s: any) => String(s.id) === sessionId || s.id === sessionId);

    if (!schedule) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const quizzes = schedule.live_enabled ? await livePaperSummaries(schedule.id) : await lmsDB.getExamQuizSummary(course.id);
    const publishedQuizzes = quizzes.filter(q => q.published && quizInSchedule(schedule, q.id));
    const totalMarks = publishedQuizzes.reduce((sum, q) => sum + q.totalMarks, 0);
    const totalQuestions = publishedQuizzes.reduce((sum, q) => sum + q.questionCount, 0);

    res.json({
      success: true,
      data: {
        session: {
          id: sessionId,
          courseId: course.id,
          title: schedule.title || course.title,
          description: schedule.description || '',
          startDate: schedule.start_date,
          endDate: schedule.end_date,
          duration: schedule.duration_hours || 3,
          instructions: schedule.instructions,
          isActive: schedule.is_active,
          live: schedule.live_enabled === true,
          requiresSeb: schedule.live_enabled === true && process.env.LIVE_EXAM_REQUIRE_SEB === 'true',
          requiresCamera: schedule.live_enabled === true && process.env.LIVE_EXAM_REQUIRE_SEB !== 'true',
          canAttempt: isSessionOpen(schedule, Date.now()),
          quizCount: publishedQuizzes.length,
          totalQuestions,
          totalMarks,
          passingMarks: Math.ceil(totalMarks * 0.4), // 40% passing
          proctored: schedule.is_proctored !== false
        },
        quizzes: publishedQuizzes.map(q => ({
          id: q.id,
          title: q.title,
          description: q.description,
          questionCount: q.questionCount
        }))
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:examId/sessions/:sessionId/conduct - Start proctored exam session
router.post('/modules/:examId/sessions/:sessionId/conduct', async (req: AuthRequest, res: Response, next) => {
  try {
    const identity = requiredAccessIdentity(req);
    await withLiveExamAdmission(res, 'start', async () => {
      req.user = await resolveAccessIdentity(identity);
      if (res.destroyed) return;
      if (req.user.role !== 'student') {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }
      decodeExamBody(req);
      await conductExam(req, res);
    });
  } catch (error) {
    if (res.destroyed) return;
    if (error instanceof AuthError) sendAuthError(res, error);
    else if (error instanceof LiveExamBusy || error instanceof DatabaseCheckoutError) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ success: false, error: 'Exam start is busy. Please retry.',
        code: error instanceof LiveExamBusy ? 'START_QUEUE_BUSY' : 'START_DB_UNAVAILABLE' });
    } else next(error);
  }
});

async function conductExam(req: AuthRequest, res: Response) {
  try {
    const { examId, sessionId: rawSessionId } = req.params;
    const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;
    const { courseId, schedule, failure } = await resolveCourseExamSchedule(
      Array.isArray(examId) ? examId[0] : examId, sessionId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }

    if (schedule?.live_enabled) {
      const requestedQuiz = z.string().min(1).max(100).safeParse(req.body?.quizId);
      if (!requestedQuiz.success) {
        res.status(400).json({ success: false, error: 'Choose a live quiz.' });
        return;
      }
      const conductPage = req.originalUrl.split('?')[0].replace(/^\/api\/exams\/modules\//, '/exams/');
      if (process.env.LIVE_EXAM_REQUIRE_SEB === 'true' && !(await verifySebRequest(req, courseId, conductPage))) {
        res.status(403).json({ success: false, code: 'SEB_REQUIRED', error: 'Open the exam in Safe Exam Browser using the approved exam configuration.' });
        return;
      }
      const result = await enterLiveExam({ userId: req.user!.userId, organizationId: orgOf(req) }, courseId, schedule.id, requestedQuiz.data);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data: result });
      return;
    }

    if (!(await lmsDB.isEnrolled(req.user!.userId, courseId))) {
      res.status(403).json({ success: false, error: 'Not enrolled in this exam' });
      return;
    }
    if (!schedule) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    if (!controlEnabled(await systemDB.getSettingValue(systemControls.exams.key), true)) {
      res.status(503).json({ success: false, code: 'FEATURE_PAUSED', error: 'New exam starts are temporarily paused.' });
      return;
    }
    // Check if exam is active
    if (!isSessionOpen(schedule, Date.now())) {
      res.status(400).json({ success: false, error: 'This exam session is not currently active' });
      return;
    }

    // Check if already attempted
    const existingAttempts = await lmsDB.getQuizAttemptsByUserAndCourse(req.user!.userId, courseId);
    const alreadyAttempted = existingAttempts.length > 0;

    if (alreadyAttempted) {
      res.status(400).json({
        success: false,
        error: 'You have already attempted this exam',
        data: { attempts: existingAttempts.length }
      });
      return;
    }

    // Generate proctoring session token
    const proctorSessionToken = Buffer.from(`${req.user!.userId}:${sessionId}:${Date.now()}`).toString('base64');

    res.json({
      success: true,
      data: {
        sessionToken: proctorSessionToken,
        proctored: schedule.is_proctored !== false,
        duration: schedule.duration_hours || 3,
        warnings: [
          'Maintain valid ID on camera',
          'No copying from any source',
          'Use only the approved browser'
        ]
      }
    });
  } catch (err: any) {
    res.status(err instanceof LiveExamError ? err.status : 500).json({ success: false, error: err.message });
  }
}

// Helper middleware for student-required route
function reqStudent(req: AuthRequest, res: Response, next: Function) {
  if (!req.user || req.user.role !== 'student') {
    res.status(401).json({ success: false, error: 'Authentication required' });
    return;
  }
  next();
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 1, fieldSize: 1024 * 1024 } });

interface ExtractedQuestion {
  questionText: string;
  options: string[];
  correctAnswerIndex: number;
  explanation?: string;
  marks?: number;
}

function parseTextQuestions(raw: string): ExtractedQuestion[] {
  const blocks = raw
    .split(/\r?\n(?=\s*(?:Q?\d+[\.\)]\s+))/)
    .map((b) => b.trim())
    .filter(Boolean);

  const results: ExtractedQuestion[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const qText = lines[0].replace(/^(?:Q?\d+[\.\)]\s*)/i, '').trim();
    const options: string[] = [];
    let correctIndex = 0;
    let explanation = '';

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const optMatch = line.match(/^(?:\(?([A-Da-d])\)?[\.\):]\s*)(.+)$/);
      if (optMatch) {
        options.push(optMatch[2].trim());
        continue;
      }
      const ansMatch = line.match(/^(?:Ans(?:wer)?|Correct)\s*[:\-]\s*\(?([A-Da-d1-4])\)?/i);
      if (ansMatch) {
        const val = ansMatch[1].toUpperCase();
        correctIndex = ['A', 'B', 'C', 'D'].includes(val)
          ? val.charCodeAt(0) - 65
          : Math.max(0, parseInt(val, 10) - 1);
        continue;
      }
      const expMatch = line.match(/^(?:Exp(?:lanation)?)\s*[:\-]\s*(.+)$/i);
      if (expMatch) {
        explanation = expMatch[1].trim();
      }
    }

    if (qText && options.length >= 2) {
      results.push({
        questionText: qText,
        options,
        correctAnswerIndex: Math.min(correctIndex, options.length - 1),
        explanation,
        marks: 1,
      });
    }
  }
  return results;
}

// POST /api/exams/extract-questions — Extract questions & map answers from TXT, CSV, JSON, or raw text
router.post('/extract-questions', authenticate, requireAdmin, upload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    let rawText = req.body?.text || '';
    let formatDetected = 'text';

    if (req.file) {
      const name = req.file.originalname.toLowerCase();
      if (name.endsWith('.json')) {
        formatDetected = 'json';
        rawText = req.file.buffer.toString('utf-8');
      } else if (name.endsWith('.csv')) {
        formatDetected = 'csv';
        rawText = req.file.buffer.toString('utf-8');
      } else if (name.endsWith('.pdf') || name.endsWith('.docx')) {
        formatDetected = name.endsWith('.pdf') ? 'pdf' : 'docx';
        // Extract printable ASCII/UTF-8 text runs from PDF/DOCX buffer
        rawText = req.file.buffer
          .toString('latin1')
          .replace(/[^\x20-\x7E\r\n]/g, ' ')
          .replace(/\s{2,}/g, '\n');
      } else {
        formatDetected = 'text';
        rawText = req.file.buffer.toString('utf-8');
      }
    }

    if (!rawText.trim()) {
      res.status(400).json({ success: false, error: 'No file or text provided' });
      return;
    }

    let questions: ExtractedQuestion[] = [];
    if (formatDetected === 'json' || rawText.trim().startsWith('[') || rawText.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(rawText);
        const arr = Array.isArray(parsed) ? parsed : parsed.questions || [];
        questions = arr.map((q: any) => ({
          questionText: q.questionText || q.question || q.text || '',
          options: Array.isArray(q.options) ? q.options : [q.a, q.b, q.c, q.d].filter(Boolean),
          correctAnswerIndex: typeof q.correctAnswerIndex === 'number' ? q.correctAnswerIndex : 0,
          explanation: q.explanation || '',
          marks: q.marks || 1,
        })).filter((q: ExtractedQuestion) => q.questionText && q.options.length >= 2);
        formatDetected = 'json';
      } catch {
        questions = parseTextQuestions(rawText);
      }
    } else if (formatDetected === 'csv') {
      const lines = rawText.split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean);
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c: string) => c.trim().replace(/^"|"$/g, ''));
        if (cols.length >= 6) {
          const ansChar = (cols[5] || 'A').toUpperCase();
          const idx = ['A', 'B', 'C', 'D'].includes(ansChar) ? ansChar.charCodeAt(0) - 65 : 0;
          questions.push({
            questionText: cols[0],
            options: [cols[1], cols[2], cols[3], cols[4]],
            correctAnswerIndex: idx,
            explanation: cols[6] || '',
            marks: parseInt(cols[7] || '1', 10) || 1,
          });
        }
      }
    } else {
      questions = parseTextQuestions(rawText);
    }

    res.json({
      success: true,
      data: {
        formatDetected,
        totalExtracted: questions.length,
        questions,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const importSetSchema = z.object({
  quizId: z.string().min(1),
  shuffle: z.boolean().optional(),
  questions: z.array(z.object({
    questionText: z.string().trim().min(1).max(10000),
    options: z.array(z.string().trim().min(1).max(3000)).min(2).max(20),
    correctAnswerIndex: z.number().int().min(0),
    explanation: z.string().max(10000).optional(),
    marks: z.number().int().min(1).max(1000).optional()
  }).refine(question => question.correctAnswerIndex < question.options.length, {
    path: ['correctAnswerIndex'], message: 'Correct answer must reference an available option'
  })).min(1).max(500)
});

// POST /api/exams/import-set — Import extracted questions into a quiz (with optional shuffled sets)
router.post('/import-set', authenticate, requireAdmin, inOrg('quiz', 'body.quizId'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = importSetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid question set', details: parsed.error.issues });
      return;
    }
    const { quizId, questions, shuffle } = parsed.data;
    const list = shuffle ? [...questions].sort(() => Math.random() - 0.5) : questions;
    const importedCount = await lmsDB.importQuestions(quizId, orgOf(req), list);

    res.json({
      success: true,
      message: `Imported ${importedCount} questions into quiz`,
      data: { quizId, importedCount },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
