"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const router = (0, express_1.Router)();
// GET /api/gradebook/courses/:courseId - Get comprehensive gradebook for a course
router.get('/courses/:courseId', auth_1.authenticate, role_1.requireFaculty, async (req, res) => {
    try {
        const { courseId: rawCourseId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        // Get all enrolled students for this course
        const enrolledStudents = await dbPostgres_1.lmsDB.getTestSeriesEnrolledStudents(courseId);
        const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(courseId);
        const quizIds = quizzes.map(q => q.id);
        const assignments = await dbPostgres_1.lmsDB.getAssignmentsByCourseId(courseId);
        const assignmentIds = assignments.map(a => a.id);
        const grades = await Promise.all(enrolledStudents.map(async (enr) => {
            const userAttempts = await dbPostgres_1.lmsDB.getQuizAttemptsByUserAndQuiz(enr.id, quizIds[0]);
            // Get all attempts for all quizzes in course
            let allAttempts = [];
            for (const quizId of quizIds) {
                const attempts = await dbPostgres_1.lmsDB.getQuizAttemptsByUserAndQuiz(enr.id, quizId);
                allAttempts.push(...attempts);
            }
            // Get assignment submissions
            const userSubs = await dbPostgres_1.lmsDB.getStudentMainsSubmissions(enr.id);
            const courseSubs = userSubs.filter((s) => assignmentIds.includes(s.assignment_id));
            const quizAverage = allAttempts.length > 0
                ? Math.round(allAttempts.reduce((acc, curr) => acc + (curr.percentage || 0), 0) / allAttempts.length)
                : null;
            return {
                studentId: enr.id,
                studentName: enr.full_name,
                studentEmail: enr.email,
                enrolledAt: enr.enrolled_at,
                quizzesTaken: allAttempts.length,
                quizAveragePercentage: quizAverage,
                assignmentsSubmitted: courseSubs.length,
                submissions: courseSubs.map((s) => ({
                    assignmentId: s.assignment_id,
                    grade: s.grade || 'Ungraded',
                    status: s.status
                }))
            };
        }));
        res.json({
            success: true,
            data: {
                courseId,
                totalStudents: enrolledStudents.length,
                gradebook: grades
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/gradebook/my-grades - Student view for personal grades
router.get('/my-grades', auth_1.authenticate, async (req, res) => {
    try {
        const userId = req.user.userId;
        const quizAttempts = await dbPostgres_1.lmsDB.getAllStudentQuizAttempts(userId);
        const assignmentSubs = await dbPostgres_1.lmsDB.getStudentMainsSubmissions(userId);
        res.json({
            success: true,
            data: {
                quizAttempts,
                assignmentSubmissions: assignmentSubs
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
