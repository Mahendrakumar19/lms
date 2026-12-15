import { Router, Request, Response } from 'express';
import multer from 'multer';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireStudent } from '../middleware/role';
import { lmsDB } from '../dbPostgres';
import { examRateLimiters } from '../middleware/rateLimiter';

const router = Router();

// GET /api/exams/modules - Admin: List all exam modules (courses with quizzes)
router.get('/modules', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const courses = await lmsDB.getCourses(true);
    const actorOrg = req.user?.organizationId || 'default-org';

    // Filter courses that belong to the actor's organization and have quizzes
    const modulesWithQuizzes = [];
    for (const course of courses) {
      if (course.organizationId && course.organizationId !== actorOrg) continue;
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
router.get('/modules/:courseId', authenticate, examRateLimiters.loadQuiz, async (req: AuthRequest, res: Response) => {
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
    const quizzes = await lmsDB.getQuizzesByCourseId(actualCourseId);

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
        previousAttempts.push(...attempts);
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
router.get('/modules/:courseId/quiz/:quizId', authenticate, examRateLimiters.loadQuiz, async (req: AuthRequest, res: Response) => {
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
    const quiz = await lmsDB.getQuizById?.(quizId) || (await lmsDB.getQuizzesByCourseId(actualCourseId)).find((q: any) => q.id === quizId);

    if (!quiz) {
      res.status(404).json({ success: false, error: 'Quiz not found in this module' });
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
      previousAttempts = await lmsDB.getQuizAttemptsByUserAndQuiz(req.user!.userId, quizId);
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
router.post('/modules/:courseId/quiz/:quizId/submit', authenticate, examRateLimiters.submitExam, async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId, quizId: rawQuizId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const quizId = Array.isArray(rawQuizId) ? rawQuizId[0] : rawQuizId;
    const { answers, timeSpentSeconds, proctorData } = req.body;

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
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Quiz not found' });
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

    // Return result (without correct answers for students)
    const resultData = {
      score,
      totalMarks,
      percentage,
      passed,
      timeSpentSeconds: timeSpentSeconds || 0,
      answers: evaluatedAnswers.map(a => ({
        questionId: a.questionId,
        userAnswer: a.userAnswer,
        isCorrect: a.isCorrect,
        marksAwarded: a.marksAwarded,
        ...(isAdmin ? { correctAnswer: a.correctAnswer, explanation: a.explanation } : {})
      })),
      proctorViolations: proctorData?.violationCount || 0,
      autoSubmitted: proctorData?.autoSubmitted || false
    };

    res.json({
      success: true,
      data: resultData
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/results - Get all results for a module (admin)
router.get('/modules/:courseId/results', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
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
    const attempts = await lmsDB.getAllQuizAttemptsByQuizIds?.(quizIds) || [];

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
router.post('/modules/:courseId/schedule', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const { startDate, endDate, quizIds, instructions } = req.body;

    const course = await lmsDB.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course/Module not found' });
      return;
    }

    const actualCourseId = course.id;

    // Store schedule info
    const schedule = await lmsDB.createExamSchedule({
      courseId: actualCourseId,
      title: `Exam for ${course.title}`,
      description: instructions || '',
      startDate,
      endDate,
      quizIds: quizIds || [],
      instructions: instructions || '',
      isActive: true,
      createdBy: req.user!.userId
    });

    // Notify enrolled students
    const enrolledStudents = await lmsDB.getTestSeriesEnrolledStudents(actualCourseId, req.user!.organizationId || 'default-org');

    res.json({
      success: true,
      data: schedule,
      message: `Exam scheduled for ${enrolledStudents.length} students`
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:courseId/schedule - Get exam schedule
router.get('/modules/:courseId/schedule', authenticate, async (req: AuthRequest, res: Response) => {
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
router.get('/attempt/:attemptId', authenticate, examRateLimiters.viewResults, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId: rawAttemptId } = req.params;
    const attemptId = Array.isArray(rawAttemptId) ? rawAttemptId[0] : rawAttemptId;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';

    const attempt = await lmsDB.getQuizAttemptById(attemptId);
    if (!attempt) {
      res.status(404).json({ success: false, error: 'Attempt not found' });
      return;
    }

    // Check authorization
    if (!isAdmin && attempt.user_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'Not authorized to view this attempt' });
      return;
    }

    res.json({ success: true, data: attempt });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM SESSION ENDPOINTS
// ============================================

// GET /api/exams/modules/:examId/sessions - Get available exam sessions
router.get('/modules/:examId/sessions', authenticate, reqStudent, async (req: AuthRequest, res: Response) => {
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
    const activeSchedule = schedules.find(s => s.is_active);

    // Build available sessions
    const sessions = schedules.map((schedule: any, index: number) => ({
      id: `${schedule.id || index}`,
      courseId: course.id,
      scheduleId: schedule.id,
      title: schedule.title || course.title,
      startDate: schedule.start_date,
      endDate: schedule.end_date,
      isActive: schedule.is_active,
      quizCount: publishedQuizzes.length,
      totalQuestions: publishedQuizzes.reduce((sum: number, q: any) => sum + (q.question_count || 0), 0),
      duration: course.duration_hours || 3,
      instructions: schedule.instructions,
      canAttempt: schedule.is_active
    }));

    res.json({
      success: true,
      data: {
        course,
        quizzes: publishedQuizzes,
        sessions,
        activeSession: sessions.find(s => s.isActive) || null
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/modules/:examId/sessions/:sessionId - Get exam session details
router.get('/modules/:examId/sessions/:sessionId', authenticate, reqStudent, async (req: AuthRequest, res: Response) => {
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

    // Get quizzes
    const quizzes = await lmsDB.getQuizzesByCourseId(course.id);
    const publishedQuizzes = quizzes.filter((q: any) => q.is_published !== false);

    // Get questions with sanitized format
    const questions: any[] = [];
    for (const quiz of publishedQuizzes) {
      const quizQuestions = await lmsDB.getQuestionsByQuizId(quiz.id);
      quizQuestions.forEach((q: any) => {
        let options = q.options;
        if (typeof options === 'string') {
          try { options = JSON.parse(options); } catch (_) { options = []; }
        }
        questions.push({
          id: q.id,
          quizId: q.quiz_id,
          quizTitle: quiz.title,
          questionText: q.question_text,
          type: q.type,
          options,
          marks: q.marks,
          orderIndex: q.order_index
        });
      });
    }

    const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);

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
          quizCount: publishedQuizzes.length,
          totalQuestions: questions.length,
          totalMarks,
          passingMarks: Math.ceil(totalMarks * 0.4), // 40% passing
          proctored: schedule.is_proctored !== false
        },
        quizzes: publishedQuizzes.map(q => ({
          id: q.id,
          title: q.title,
          description: q.description,
          questionCount: q.question_count
        }))
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/modules/:examId/sessions/:sessionId/conduct - Start proctored exam session
router.post('/modules/:examId/sessions/:sessionId/conduct', authenticate, reqStudent, async (req: AuthRequest, res: Response) => {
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

    // Check if exam is active
    if (!schedule.is_active) {
      res.status(400).json({ success: false, error: 'This exam session is not currently active' });
      return;
    }

    // Check if already attempted
    const existingAttempts = await lmsDB.getQuizAttemptsByUserAndCourse(req.user!.userId, course.id);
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
    res.status(500).json({ success: false, error: err.message });
  }
});

// Helper middleware for student-required route
function reqStudent(req: AuthRequest, res: Response, next: Function) {
  if (!req.user || req.user.role !== 'student') {
    res.status(401).json({ success: false, error: 'Authentication required' });
    return;
  }
  next();
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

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

// POST /api/exams/import-set — Import extracted questions into a quiz (with optional shuffled sets)
router.post('/import-set', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { quizId, questions, shuffle } = req.body || {};
    if (!quizId || !Array.isArray(questions) || questions.length === 0) {
      res.status(400).json({ success: false, error: 'quizId and questions array are required' });
      return;
    }

    const list = shuffle ? [...questions].sort(() => Math.random() - 0.5) : questions;
    let importedCount = 0;

    for (const q of list) {
      if (!q.questionText || !Array.isArray(q.options)) continue;
      await lmsDB.createQuestion(quizId, {
        questionText: q.questionText,
        options: q.options,
        correctAnswerIndex: typeof q.correctAnswerIndex === 'number' ? q.correctAnswerIndex : 0,
        explanation: q.explanation || '',
        marks: q.marks || 1,
      });
      importedCount++;
    }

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