import { Router, Request, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { lmsDB } from '../dbPostgres';
import { inOrg, enrolledOrStaff, isStaff } from '../services/tenant';
import { studentAttempt } from '../services/quizVisibility';
import { isLiveQuiz } from '../services/liveExam';

const router = Router();

// GET /api/quizzes/:id - Get quiz detail with questions (without answers for students)
router.get('/:id', authenticate, inOrg('quiz', 'params.id'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const quizId = Array.isArray(rawId) ? rawId[0] : rawId;
    const quiz = await lmsDB.getQuizById?.(quizId);

    if (!quiz || (!isStaff(req) && quiz.is_published === false)) {
      res.status(404).json({ success: false, error: 'Quiz not found' });
      return;
    }

    if (!isStaff(req) && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Open this quiz through your scheduled live exam.' });
      return;
    }
    const questions = await lmsDB.getQuestionsByQuizId(quizId);
    const isAdmin = isStaff(req);

    // Strip correct answers and explanations for students taking the test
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

    res.json({
      success: true,
      data: {
        ...quiz,
        questions: sanitizedQuestions
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/quizzes/:id/submit - Submit quiz attempt and calculate score
router.post('/:id/submit', authenticate, inOrg('quiz', 'params.id'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  const { id: rawId } = req.params;
  const quizId = Array.isArray(rawId) ? rawId[0] : rawId;
  const { answers, timeSpentSeconds, proctorData } = req.body; // { [questionId]: selectedOptionIndex }

  try {
    const quiz = await lmsDB.getQuizById?.(quizId);
    if (!quiz || (!isStaff(req) && quiz.is_published === false)) {
      res.status(404).json({ success: false, error: 'Quiz not found' });
      return;
    }
    const revealAnswers = isStaff(req);
    if (!revealAnswers && await isLiveQuiz(quizId)) {
      res.status(403).json({ success: false, error: 'Submit this quiz through your scheduled live exam.' });
      return;
    }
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
        correctAnswer: revealAnswers ? q.correct_answer : undefined,
        isCorrect,
        explanation: revealAnswers ? q.explanation : undefined,
        marksAwarded: isCorrect ? qMarks : 0
      });
    }

    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
    const passed = percentage >= 40;

    const attempt = {
      // no id: DB layer generates a UUID (quiz_attempts.id is a uuid column)
      userId: req.user!.userId,
      quizId,
      courseId: (quiz as any)?.course_id || (quiz as any)?.courseId || '',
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
    await lmsDB.createQuizAttempt(attempt);

    res.json({
      success: true,
      data: {
        score,
        totalMarks,
        percentage,
        passed,
        answers: revealAnswers ? evaluatedAnswers : studentAttempt({ answers: evaluatedAnswers, show_results_immediately: quiz.show_results_immediately }).answers
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/quizzes/:id/my-attempts - Get current student's attempts for a quiz
router.get('/:id/my-attempts', authenticate, inOrg('quiz', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const quizId = Array.isArray(rawId) ? rawId[0] : rawId;
    const attempts = await lmsDB.getQuizAttemptsByUserAndQuiz(req.user!.userId, quizId);
    res.json({ success: true, data: isStaff(req) ? attempts : attempts.map(studentAttempt) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
