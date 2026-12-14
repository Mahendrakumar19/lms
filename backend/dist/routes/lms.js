"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const router = (0, express_1.Router)();
// GET /api/lms/courses - Public: list all published courses
router.get('/courses', async (req, res) => {
    try {
        const includeUnpublished = req.query.includeUnpublished === 'true';
        const courses = await dbPostgres_1.lmsDB.getCourses(includeUnpublished);
        res.json({ success: true, data: courses });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/courses - Admin: create a course
router.post('/courses', async (req, res) => {
    try {
        const course = await dbPostgres_1.lmsDB.createCourse(req.body);
        res.status(201).json({ success: true, data: course });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/courses/:id - Public: single course detail
router.get('/courses/:id', async (req, res) => {
    try {
        const { id: rawId } = req.params;
        const id = Array.isArray(rawId) ? rawId[0] : rawId;
        const course = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
            return;
        }
        res.json({ success: true, data: course });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/courses/:id/sections - Course curriculum with enrollment check
router.get('/courses/:id/sections', async (req, res) => {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    try {
        let enrolled = false;
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            try {
                const { verifyAccessToken } = await Promise.resolve().then(() => __importStar(require('../services/jwt')));
                const token = authHeader.split(' ')[1];
                const payload = verifyAccessToken(token);
                if (payload.role === 'admin' || payload.role === 'faculty') {
                    enrolled = true;
                }
                else {
                    enrolled = await dbPostgres_1.lmsDB.isEnrolled(payload.userId, id);
                }
            }
            catch {
                enrolled = false;
            }
        }
        const course = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course not found.', code: 'LMS_002' });
            return;
        }
        const sections = await dbPostgres_1.lmsDB.getSectionsByCourseId(id);
        const sectionsWithLessons = await Promise.all(sections.map(async (section) => {
            const lessons = await dbPostgres_1.lmsDB.getLessonsBySectionId(section.id);
            return {
                ...section,
                lessons: lessons.map((lesson) => ({
                    ...lesson,
                    videoUrl: (enrolled || lesson.isFree) ? lesson.videoUrl : null,
                    liveMeetingUrl: (enrolled || lesson.isFree) ? lesson.liveMeetingUrl : null,
                    recordingUrl: (enrolled || lesson.isFree) ? lesson.recordingUrl : null,
                    isLocked: !enrolled && !lesson.isFree
                }))
            };
        }));
        res.json({ success: true, data: { course, sections: sectionsWithLessons, isEnrolled: enrolled } });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/enrollments/check/:courseId
router.get('/enrollments/check/:courseId', auth_1.authenticate, async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const enrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, courseId);
        res.json({ success: true, data: { enrolled } });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/enrollments/me
router.get('/enrollments/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const enrollments = await dbPostgres_1.lmsDB.getUserEnrollments(req.user.userId);
        res.json({ success: true, data: enrollments });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/enrollments
router.post('/enrollments', auth_1.authenticate, async (req, res) => {
    const { courseId, paymentOrderId, amountPaid } = req.body;
    if (!courseId) {
        res.status(400).json({ success: false, error: 'courseId is required.' });
        return;
    }
    try {
        const alreadyEnrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, courseId);
        if (alreadyEnrolled) {
            res.status(409).json({ success: false, error: 'Already enrolled in this course.', code: 'PAY_002' });
            return;
        }
        const enrollment = await dbPostgres_1.lmsDB.createEnrollment(req.user.userId, courseId, paymentOrderId, amountPaid);
        res.status(201).json({ success: true, data: enrollment });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/admin/enrollments - Admin manual enrollment
router.post('/admin/enrollments', async (req, res) => {
    const { userId, courseId, amountPaid } = req.body;
    if (!userId || !courseId) {
        res.status(400).json({ success: false, error: 'userId and courseId are required.' });
        return;
    }
    try {
        const alreadyEnrolled = await dbPostgres_1.lmsDB.isEnrolled(userId, courseId);
        if (alreadyEnrolled) {
            res.status(409).json({ success: false, error: 'User is already enrolled in this program.' });
            return;
        }
        const enrollment = await dbPostgres_1.lmsDB.createEnrollment(userId, courseId, 'ADMIN_MANUAL_ASSIGN', amountPaid || 0);
        res.status(201).json({ success: true, data: enrollment });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/admin/enrollments
router.delete('/admin/enrollments', async (req, res) => {
    const { userId, courseId } = req.body;
    if (!userId || !courseId) {
        res.status(400).json({ success: false, error: 'userId and courseId are required.' });
        return;
    }
    try {
        const ok = await dbPostgres_1.lmsDB.deleteEnrollment(userId, courseId);
        res.json({ success: ok });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/progress/:courseId
router.get('/progress/:courseId', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const progress = await dbPostgres_1.lmsDB.getUserProgress(req.user.userId, courseId);
        res.json({ success: true, data: progress });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/progress
const ProgressSchema = zod_1.z.object({
    courseId: zod_1.z.string(),
    lessonId: zod_1.z.string(),
    completed: zod_1.z.boolean().optional(),
    watchedSeconds: zod_1.z.number().int().nonnegative().optional(),
    totalSeconds: zod_1.z.number().int().nonnegative().optional(),
    lastPosition: zod_1.z.number().int().nonnegative().optional()
});
router.post('/progress', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    const parsed = ProgressSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, error: parsed.error.issues[0].message });
        return;
    }
    try {
        const ok = await dbPostgres_1.lmsDB.saveProgress(req.user.userId, parsed.data);
        res.json({ success: ok });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/analytics/me
router.get('/analytics/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const metrics = await dbPostgres_1.lmsDB.getStudentProgressMetrics(req.user.userId);
        res.json({ success: true, data: metrics });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/courses/:id
router.put('/courses/:id', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        await dbPostgres_1.lmsDB.updateCourse(id, req.body);
        res.json({ success: true, message: 'Course updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/courses/:id
router.delete('/courses/:id', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        await dbPostgres_1.lmsDB.deleteCourse(id);
        res.json({ success: true, message: 'Course deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/courses/:courseId/sections
router.post('/courses/:courseId/sections', async (req, res) => {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const { title } = req.body;
    try {
        const id = `sect-${courseId}-${Date.now()}`;
        const result = await dbPostgres_1.lmsDB.createSection({ id, courseId, title, orderIndex: 1 });
        res.status(201).json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/sections/:sectionId
router.put('/sections/:sectionId', async (req, res) => {
    try {
        const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
        await dbPostgres_1.lmsDB.updateSection(sectionId, req.body.title);
        res.json({ success: true, message: 'Section updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/sections/:sectionId
router.delete('/sections/:sectionId', async (req, res) => {
    try {
        const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
        await dbPostgres_1.lmsDB.deleteSection(sectionId);
        res.json({ success: true, message: 'Section deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/sections/:sectionId/lessons
router.post('/sections/:sectionId/lessons', async (req, res) => {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
    const { courseId, title, type, videoUrl, duration, liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl, isFree } = req.body;
    try {
        const id = `les-${sectionId}-${Date.now()}`;
        const lesson = await dbPostgres_1.lmsDB.createLesson({
            id, sectionId, courseId: courseId || '', title,
            type: type || 'video', videoUrl: videoUrl || '',
            duration: duration || '10 mins', durationSeconds: 600,
            orderIndex: 1, isFree: isFree ? 1 : 0, isPublished: 1,
            liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl
        });
        res.status(201).json({ success: true, data: lesson });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/lessons/:lessonId
router.put('/lessons/:lessonId', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        await dbPostgres_1.lmsDB.updateLesson(lessonId, req.body);
        res.json({ success: true, message: 'Lesson updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/lessons/:lessonId
router.delete('/lessons/:lessonId', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        await dbPostgres_1.lmsDB.deleteLesson(lessonId);
        res.json({ success: true, message: 'Lesson deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/courses/:courseId/quizzes
router.get('/courses/:courseId/quizzes', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const includeUnpublished = req.query.includeUnpublished === 'true' || req.query.admin === 'true';
        let enrolled = false;
        let isAdminOrFaculty = includeUnpublished;
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];
            try {
                const { verifyAccessToken } = await Promise.resolve().then(() => __importStar(require('../services/jwt')));
                const payload = verifyAccessToken(token);
                if (payload.role === 'admin' || payload.role === 'faculty') {
                    enrolled = true;
                    isAdminOrFaculty = true;
                }
                else {
                    enrolled = await dbPostgres_1.lmsDB.isEnrolled(payload.userId, courseId);
                }
            }
            catch {
                enrolled = false;
            }
        }
        const list = await dbPostgres_1.lmsDB.getQuizzesByCourseId(courseId);
        if (isAdminOrFaculty) {
            res.json({ success: true, data: list });
            return;
        }
        const published = list.filter((q) => q.isPublished !== false);
        res.json({ success: true, data: published });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/courses/:courseId/quizzes
router.post('/courses/:courseId/quizzes', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const quiz = await dbPostgres_1.lmsDB.createQuiz({ ...req.body, courseId });
        res.status(201).json({ success: true, data: quiz });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/quizzes/:quizId
router.put('/quizzes/:quizId', async (req, res) => {
    try {
        const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
        await dbPostgres_1.lmsDB.updateQuiz(quizId, req.body);
        res.json({ success: true, message: 'Quiz updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/quizzes/:quizId
router.delete('/quizzes/:quizId', async (req, res) => {
    try {
        const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
        await dbPostgres_1.lmsDB.deleteQuiz(quizId);
        res.json({ success: true, message: 'Quiz deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/quizzes/:quizId/questions
router.get('/quizzes/:quizId/questions', async (req, res) => {
    try {
        const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
        const list = await dbPostgres_1.lmsDB.getQuestionsByQuizId(quizId);
        res.json({ success: true, data: list });
    }
    catch (err) {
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
            await dbPostgres_1.lmsDB.updateQuestion(body.id, body);
            question = body;
        }
        else {
            question = await dbPostgres_1.lmsDB.createQuestion(body);
        }
        res.status(200).json({ success: true, data: question });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/questions/:questionId
router.put('/questions/:questionId', async (req, res) => {
    try {
        const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
        await dbPostgres_1.lmsDB.updateQuestion(questionId, req.body);
        res.json({ success: true, message: 'Question updated successfully', data: req.body });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/questions/:questionId
router.delete('/questions/:questionId', async (req, res) => {
    try {
        const questionId = Array.isArray(req.params.questionId) ? req.params.questionId[0] : req.params.questionId;
        await dbPostgres_1.lmsDB.deleteQuestion(questionId);
        res.json({ success: true, message: 'Question deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/courses/:courseId/assignments
router.get('/courses/:courseId/assignments', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const list = await dbPostgres_1.lmsDB.getAssignmentsByCourseId(courseId);
        res.json({ success: true, data: list });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/courses/:courseId/assignments
router.post('/courses/:courseId/assignments', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const assign = await dbPostgres_1.lmsDB.createAssignment({ ...req.body, courseId });
        res.status(201).json({ success: true, data: assign });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/assignments/:assignmentId
router.put('/assignments/:assignmentId', async (req, res) => {
    try {
        const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
        await dbPostgres_1.lmsDB.updateAssignment(assignmentId, req.body);
        res.json({ success: true, message: 'Assignment updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/assignments/:assignmentId
router.delete('/assignments/:assignmentId', async (req, res) => {
    try {
        const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
        await dbPostgres_1.lmsDB.deleteAssignment(assignmentId);
        res.json({ success: true, message: 'Assignment deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/assignments/:assignmentId/submissions
router.get('/assignments/:assignmentId/submissions', async (req, res) => {
    try {
        const assignmentId = Array.isArray(req.params.assignmentId) ? req.params.assignmentId[0] : req.params.assignmentId;
        const submissions = await dbPostgres_1.lmsDB.getAssignmentSubmissions(assignmentId);
        res.json({ success: true, data: submissions });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/mains/tests
router.get('/mains/tests', async (req, res) => {
    try {
        const { testSeriesId } = req.query;
        let list = [];
        if (testSeriesId && typeof testSeriesId === 'string') {
            list = await dbPostgres_1.lmsDB.getAssignmentsByTestSeriesId(testSeriesId);
        }
        else {
            list = await dbPostgres_1.lmsDB.getAllMainsAssignments();
        }
        res.json({ success: true, data: list });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/mains/tests/:id/submit
router.post('/mains/tests/:id/submit', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    const assignmentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { submissionUrl, submissionText } = req.body;
    if (!submissionUrl) {
        res.status(400).json({ success: false, error: 'Answer Copy PDF file is required.' });
        return;
    }
    try {
        const test = await dbPostgres_1.lmsDB.getAssignmentById(assignmentId);
        if (!test) {
            res.status(404).json({ success: false, error: 'Mains test not found.' });
            return;
        }
        const sub = await dbPostgres_1.lmsDB.submitAssignmentResponse(req.user.userId, assignmentId, submissionUrl, submissionText);
        res.status(201).json({ success: true, data: sub, message: 'Answer Copy submitted successfully for evaluation.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/mains/submissions/me
router.get('/mains/submissions/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const submissions = await dbPostgres_1.lmsDB.getStudentMainsSubmissions(req.user.userId);
        res.json({ success: true, data: submissions });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/admin/students/:userId/attempts
router.get('/admin/students/:userId/attempts', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
        const attempts = await dbPostgres_1.lmsDB.getAllStudentQuizAttempts(userId);
        res.json({ success: true, data: attempts });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/admin/mains-submissions
router.get('/admin/mains-submissions', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const submissions = await dbPostgres_1.lmsDB.getAllMainsSubmissionsForAdmin();
        res.json({ success: true, data: submissions });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/admin/mains-submissions/:submissionId/evaluate
router.put('/admin/mains-submissions/:submissionId/evaluate', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    const { grade, feedback, evaluatedCopyUrl, status } = req.body;
    const submissionId = Array.isArray(req.params.submissionId) ? req.params.submissionId[0] : req.params.submissionId;
    try {
        const ok = await dbPostgres_1.lmsDB.evaluateMainsSubmission(submissionId, { grade, feedback, evaluatedCopyUrl, status: status || 'Evaluated' });
        res.json({ success: ok, message: 'Mains submission evaluated successfully.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/admin/database/export
router.get('/admin/database/export', async (req, res) => {
    try {
        const data = await dbPostgres_1.lmsDB.exportBackup();
        const fileName = `twelve_edu_db_backup_${new Date().toISOString().split('T')[0]}.json`;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.send(JSON.stringify(data, null, 2));
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules - Public: list exam modules
router.get('/exams/modules', async (req, res) => {
    try {
        const list = await dbPostgres_1.lmsDB.getExamModules();
        res.json({ success: true, data: list });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId
router.get('/exams/modules/:courseId', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const module = await dbPostgres_1.lmsDB.getExamModuleByCourseId(courseId);
        if (!module) {
            res.status(404).json({ success: false, error: 'Exam module not found.' });
            return;
        }
        res.json({ success: true, data: module });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId/quiz/:quizId
router.get('/exams/modules/:courseId/quiz/:quizId', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
        const quiz = await dbPostgres_1.lmsDB.getExamQuiz(courseId, quizId);
        if (!quiz) {
            res.status(404).json({ success: false, error: 'Quiz not found.' });
            return;
        }
        res.json({ success: true, data: quiz });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/exams/modules/:courseId/quiz/:quizId/submit
router.post('/exams/modules/:courseId/quiz/:quizId/submit', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
        const { answers, timeSpentSeconds, proctorData } = req.body;
        const result = await dbPostgres_1.lmsDB.submitExamQuiz(req.user.userId, courseId, quizId, answers, timeSpentSeconds, proctorData);
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/student/modules - Student enrolled exam modules
router.get('/exams/student/modules', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const modules = await dbPostgres_1.lmsDB.getStudentExamModules(req.user.userId);
        res.json({ success: true, data: modules });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId/schedule
router.get('/exams/modules/:courseId/schedule', auth_1.authenticate, async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const schedule = await dbPostgres_1.lmsDB.getExamSchedule(courseId);
        res.json({ success: true, data: schedule });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/exams/modules/:courseId/schedule - Admin: schedule exam
router.post('/exams/modules/:courseId/schedule', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const schedule = await dbPostgres_1.lmsDB.createExamSchedule({ ...req.body, courseId });
        res.status(201).json({ success: true, data: schedule });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/exams/modules/:courseId/results
router.get('/exams/modules/:courseId/results', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const results = await dbPostgres_1.lmsDB.getExamResults(req.user.userId, courseId);
        res.json({ success: true, data: results });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ========== ADMIT CARD ENDPOINTS ==========
// GET /api/student/admit-card/me - Get current user's admit card
router.get('/student/admit-card/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const admitCard = await dbPostgres_1.admissionDB.getStudentAdmitCard(req.user.userId);
        if (!admitCard) {
            res.status(404).json({ success: false, error: 'Admit card not found. It may not be generated yet.' });
            return;
        }
        res.json({ success: true, data: admitCard });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/student/admit-card/:id/download - Mark admit card as downloaded
router.post('/student/admit-card/:id/download', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const admitCardId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await dbPostgres_1.admissionDB.markAdmitCardDownloaded(admitCardId, req.user.userId);
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ========== PRE-EXAM CHECK ENDPOINTS ==========
// GET /api/student/exam/validate-token/:token - Validate exam token
router.get('/student/exam/validate-token/:token', async (req, res) => {
    try {
        const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
        const validation = await dbPostgres_1.examSecurityDB.validateExamToken(token);
        if (!validation.valid) {
            res.status(401).json({ success: false, error: validation.error });
            return;
        }
        res.json({ success: true, data: validation.data });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/student/exam/validate-device - Validate device fingerprint
router.post('/student/exam/validate-device', async (req, res) => {
    try {
        const { token, fingerprint } = req.body;
        if (!token || !fingerprint) {
            res.status(400).json({ success: false, error: 'Token and fingerprint are required.' });
            return;
        }
        const result = await dbPostgres_1.examSecurityDB.validateDeviceForExam(token, fingerprint);
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/student/exam/check-vpn-proxy - Check for VPN/Proxy
router.get('/student/exam/check-vpn-proxy', async (req, res) => {
    try {
        // In production, use IP geolocation service
        const ip = req.ip || req.socket.remoteAddress || 'unknown';
        const result = await dbPostgres_1.examSecurityDB.checkVPNProxy(ip);
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ========== LIVE EXAM ENDPOINTS ==========
// GET /api/student/exam/start/:token - Start exam session
router.get('/student/exam/start/:token', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
        const session = await dbPostgres_1.examSecurityDB.startExamSession(req.user.userId, token);
        if (!session) {
            res.status(401).json({ success: false, error: 'Invalid or expired exam token.' });
            return;
        }
        res.json({ success: true, data: session });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/student/exam/:attemptId/save - Auto-save answers
router.post('/student/exam/:attemptId/save', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
        const result = await dbPostgres_1.examSecurityDB.saveExamAnswers(attemptId, req.user.userId, req.body);
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/student/exam/:attemptId/submit - Submit exam
router.post('/student/exam/:attemptId/submit', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
        const result = await dbPostgres_1.examSecurityDB.submitExam(attemptId, req.user.userId, req.body);
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/student/exam/:attemptId/proctoring-events - Submit proctoring events
router.post('/student/exam/:attemptId/proctoring-events', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
        const { events } = req.body;
        await dbPostgres_1.examSecurityDB.saveProctoringEvents(attemptId, req.user.userId, events);
        res.json({ success: true });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/student/exam/result/:attemptId - Get exam result
router.get('/student/exam/result/:attemptId', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const attemptId = Array.isArray(req.params.attemptId) ? req.params.attemptId[0] : req.params.attemptId;
        const result = await dbPostgres_1.examSecurityDB.getExamResult(attemptId, req.user.userId);
        if (!result) {
            res.status(404).json({ success: false, error: 'Result not found.' });
            return;
        }
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/student/exam/results - Get all exam results for student
router.get('/student/exam/results', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const results = await dbPostgres_1.lmsDB.getStudentExamResults(req.user.userId);
        res.json({ success: true, data: results });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
