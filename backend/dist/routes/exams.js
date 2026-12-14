"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const rateLimiter_1 = require("../middleware/rateLimiter");
const router = (0, express_1.Router)();
// GET /api/exams/modules - Admin: List all exam modules (courses with quizzes)
router.get('/modules', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const courses = await dbPostgres_1.lmsDB.getCourses(true);
        // Filter courses that have quizzes
        const modulesWithQuizzes = [];
        for (const course of courses) {
            const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(course.id);
            if (quizzes.length > 0) {
                modulesWithQuizzes.push({
                    ...course,
                    quizCount: quizzes.length,
                    totalQuestions: 0 // Will be calculated per quiz
                });
            }
        }
        res.json({ success: true, data: modulesWithQuizzes });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId - Get full exam module with all quizzes and questions
router.get('/modules/:courseId', auth_1.authenticate, rateLimiter_1.examRateLimiters.loadQuiz, async (req, res) => {
    try {
        const { courseId: rawCourseId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';
        const course = await dbPostgres_1.lmsDB.getCourseById(courseId);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course/Module not found' });
            return;
        }
        // Use the actual course UUID for database queries
        const actualCourseId = course.id;
        // Check enrollment for students
        let enrolled = isAdmin;
        if (!isAdmin) {
            enrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, actualCourseId);
            if (!enrolled) {
                res.status(403).json({ success: false, error: 'Not enrolled in this module' });
                return;
            }
        }
        // Get all quizzes for this course
        const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(actualCourseId);
        // Get questions for each quiz
        const quizzesWithQuestions = await Promise.all(quizzes.map(async (quiz) => {
            const questions = await dbPostgres_1.lmsDB.getQuestionsByQuizId(quiz.id);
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
            return {
                ...quiz,
                questions: sanitizedQuestions,
                questionCount: questions.length,
                totalMarks: questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0)
            };
        }));
        // Get student's previous attempts if not admin
        let previousAttempts = [];
        if (!isAdmin) {
            for (const quiz of quizzes) {
                const attempts = await dbPostgres_1.lmsDB.getQuizAttemptsByUserAndQuiz(req.user.userId, quiz.id);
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
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId/quiz/:quizId - Get single quiz with questions
router.get('/modules/:courseId/quiz/:quizId', auth_1.authenticate, rateLimiter_1.examRateLimiters.loadQuiz, async (req, res) => {
    try {
        const { courseId: rawCourseId, quizId: rawQuizId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const quizId = Array.isArray(rawQuizId) ? rawQuizId[0] : rawQuizId;
        const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';
        // Verify course exists
        const course = await dbPostgres_1.lmsDB.getCourseById(courseId);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course/Module not found' });
            return;
        }
        // Use the actual course UUID for database queries
        const actualCourseId = course.id;
        // Check enrollment for students
        let enrolled = isAdmin;
        if (!isAdmin) {
            enrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, actualCourseId);
            if (!enrolled) {
                res.status(403).json({ success: false, error: 'Not enrolled in this module' });
                return;
            }
        }
        // Get quiz
        const quiz = await dbPostgres_1.lmsDB.getQuizById?.(quizId) || (await dbPostgres_1.lmsDB.getQuizzesByCourseId(actualCourseId)).find((q) => q.id === quizId);
        if (!quiz) {
            res.status(404).json({ success: false, error: 'Quiz not found in this module' });
            return;
        }
        // Get questions
        const questions = await dbPostgres_1.lmsDB.getQuestionsByQuizId(quizId);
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
        // Get previous attempts
        let previousAttempts = [];
        if (!isAdmin) {
            previousAttempts = await dbPostgres_1.lmsDB.getQuizAttemptsByUserAndQuiz(req.user.userId, quizId);
        }
        res.json({
            success: true,
            data: {
                course,
                quiz: {
                    ...quiz,
                    questions: sanitizedQuestions,
                    questionCount: questions.length,
                    totalMarks: questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0)
                },
                previousAttempts,
                isEnrolled: enrolled,
                canAttempt: isAdmin || enrolled
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/exams/modules/:courseId/quiz/:quizId/submit - Submit quiz attempt with proctor data
router.post('/modules/:courseId/quiz/:quizId/submit', auth_1.authenticate, rateLimiter_1.examRateLimiters.submitExam, async (req, res) => {
    try {
        const { courseId: rawCourseId, quizId: rawQuizId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const quizId = Array.isArray(rawQuizId) ? rawQuizId[0] : rawQuizId;
        const { answers, timeSpentSeconds, proctorData } = req.body;
        const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';
        // Verify course exists and get actual UUID
        const course = await dbPostgres_1.lmsDB.getCourseById(courseId);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course/Module not found' });
            return;
        }
        const actualCourseId = course.id;
        let enrolled = isAdmin;
        if (!isAdmin) {
            enrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, actualCourseId);
            if (!enrolled) {
                res.status(403).json({ success: false, error: 'Not enrolled in this module' });
                return;
            }
        }
        // Verify quiz belongs to course
        const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(actualCourseId);
        const quiz = quizzes.find((q) => q.id === quizId);
        if (!quiz) {
            res.status(404).json({ success: false, error: 'Quiz not found' });
            return;
        }
        // Get questions for evaluation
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
                correctAnswer: isAdmin ? q.correct_answer : undefined,
                isCorrect,
                explanation: isAdmin ? q.explanation : undefined,
                marksAwarded: isCorrect ? qMarks : 0
            });
        }
        const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
        const passed = percentage >= (quiz.passing_marks || 40);
        const attempt = {
            userId: req.user.userId,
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
        const savedAttempt = await dbPostgres_1.lmsDB.createQuizAttempt(attempt);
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
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId/results - Get all results for a module (admin)
router.get('/modules/:courseId/results', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { courseId: rawCourseId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const course = await dbPostgres_1.lmsDB.getCourseById(courseId);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course/Module not found' });
            return;
        }
        const actualCourseId = course.id;
        const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(actualCourseId);
        const quizIds = quizzes.map(q => q.id);
        // Get all attempts for these quizzes - using direct query
        const attempts = await dbPostgres_1.lmsDB.getAllQuizAttemptsByQuizIds?.(quizIds) || [];
        // Enrich with user info
        const enrichedAttempts = attempts.map((attempt) => {
            const user = { full_name: attempt.student_name, email: attempt.student_email, mobile: attempt.student_mobile };
            const quiz = quizzes.find((q) => q.id === attempt.quiz_id);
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
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/student/modules - Student: Get enrolled modules with exam info
router.get('/student/modules', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const enrollments = await dbPostgres_1.lmsDB.getUserEnrollments(req.user.userId);
        const modulesWithExams = await Promise.all(enrollments.map(async (enrollment) => {
            const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(enrollment.course_id);
            const publishedQuizzes = quizzes.filter((q) => q.is_published !== false);
            // Get attempt counts
            let attemptsCount = 0;
            let bestScore = 0;
            for (const quiz of publishedQuizzes) {
                const attempts = await dbPostgres_1.lmsDB.getQuizAttemptsByUserAndQuiz(req.user.userId, quiz.id);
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
        }));
        res.json({
            success: true,
            data: modulesWithExams.filter(m => m.hasExams)
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/exams/modules/:courseId/schedule - Admin: Schedule exam for module
router.post('/modules/:courseId/schedule', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { courseId: rawCourseId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const { startDate, endDate, quizIds, instructions } = req.body;
        const course = await dbPostgres_1.lmsDB.getCourseById(courseId);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course/Module not found' });
            return;
        }
        const actualCourseId = course.id;
        // Store schedule info
        const schedule = await dbPostgres_1.lmsDB.createExamSchedule({
            courseId: actualCourseId,
            title: `Exam for ${course.title}`,
            description: instructions || '',
            startDate,
            endDate,
            quizIds: quizIds || [],
            instructions: instructions || '',
            isActive: true,
            createdBy: req.user.userId
        });
        // Notify enrolled students
        const enrolledStudents = await dbPostgres_1.lmsDB.getTestSeriesEnrolledStudents(actualCourseId);
        res.json({
            success: true,
            data: schedule,
            message: `Exam scheduled for ${enrolledStudents.length} students`
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId/schedule - Get exam schedule
router.get('/modules/:courseId/schedule', auth_1.authenticate, async (req, res) => {
    try {
        const { courseId: rawCourseId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const course = await dbPostgres_1.lmsDB.getCourseById(courseId);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course/Module not found' });
            return;
        }
        const actualCourseId = course.id;
        const schedules = await dbPostgres_1.lmsDB.getExamSchedules(actualCourseId);
        res.json({ success: true, data: schedules });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/attempt/:attemptId - Get single attempt details
router.get('/attempt/:attemptId', auth_1.authenticate, rateLimiter_1.examRateLimiters.viewResults, async (req, res) => {
    try {
        const { attemptId: rawAttemptId } = req.params;
        const attemptId = Array.isArray(rawAttemptId) ? rawAttemptId[0] : rawAttemptId;
        const isAdmin = req.user?.role === 'admin' || req.user?.role === 'faculty';
        const attempt = await dbPostgres_1.lmsDB.getQuizAttemptById(attemptId);
        if (!attempt) {
            res.status(404).json({ success: false, error: 'Attempt not found' });
            return;
        }
        // Check authorization
        if (!isAdmin && attempt.user_id !== req.user.userId) {
            res.status(403).json({ success: false, error: 'Not authorized to view this attempt' });
            return;
        }
        res.json({ success: true, data: attempt });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
