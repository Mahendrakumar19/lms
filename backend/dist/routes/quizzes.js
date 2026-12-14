"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const dbPostgres_1 = require("../dbPostgres");
const router = (0, express_1.Router)();
// GET /api/quizzes/:id - Get quiz detail with questions (without answers for students)
router.get('/:id', auth_1.optionalAuth, async (req, res) => {
    try {
        const { id: rawId } = req.params;
        const quizId = Array.isArray(rawId) ? rawId[0] : rawId;
        const quiz = await dbPostgres_1.lmsDB.getQuizById?.(quizId);
        // Fallback: search in quizzes by course if direct lookup not available
        if (!quiz) {
            // We need to find which course this quiz belongs to
            // For now, return 404
            res.status(404).json({ success: false, error: 'Quiz not found' });
            return;
        }
        const questions = await dbPostgres_1.lmsDB.getQuestionsByQuizId(quizId);
        const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';
        // Strip correct answers and explanations for students taking the test
        const sanitizedQuestions = questions.map((q) => {
            let options = q.options;
            if (typeof options === 'string') {
                try {
                    options = JSON.parse(options);
                }
                catch (_) {
                    options = [];
                }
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
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/quizzes/:id/submit - Submit quiz attempt and calculate score
router.post('/:id/submit', auth_1.authenticate, async (req, res) => {
    const { id: rawId } = req.params;
    const quizId = Array.isArray(rawId) ? rawId[0] : rawId;
    const { answers, timeSpentSeconds, proctorData } = req.body; // { [questionId]: selectedOptionIndex }
    try {
        const quiz = await dbPostgres_1.lmsDB.getQuizById?.(quizId);
        const questions = await dbPostgres_1.lmsDB.getQuestionsByQuizId(quizId);
        let score = 0;
        let totalMarks = 0;
        const evaluatedAnswers = [];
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
                correctAnswer: q.correct_answer,
                isCorrect,
                explanation: q.explanation,
                marksAwarded: isCorrect ? qMarks : 0
            });
        }
        const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
        const passed = percentage >= 40;
        const attempt = {
            // no id: DB layer generates a UUID (quiz_attempts.id is a uuid column)
            userId: req.user.userId,
            quizId,
            courseId: quiz?.course_id || quiz?.courseId || '',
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
        await dbPostgres_1.lmsDB.createQuizAttempt(attempt);
        res.json({
            success: true,
            data: {
                score,
                totalMarks,
                percentage,
                passed,
                answers: evaluatedAnswers
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/quizzes/:id/my-attempts - Get current student's attempts for a quiz
router.get('/:id/my-attempts', auth_1.authenticate, async (req, res) => {
    try {
        const { id: rawId } = req.params;
        const quizId = Array.isArray(rawId) ? rawId[0] : rawId;
        const attempts = await dbPostgres_1.lmsDB.getQuizAttemptsByUserAndQuiz(req.user.userId, quizId);
        res.json({ success: true, data: attempts });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
