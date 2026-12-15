import { Router, Request, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireFaculty } from '../middleware/role';
import { lmsDB } from '../dbPostgres';

const router = Router();

// GET /api/gradebook/courses/:courseId - Get comprehensive gradebook for a course
router.get('/courses/:courseId', authenticate, requireFaculty, async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;

    // Get all enrolled students for this course
    const enrolledStudents = await lmsDB.getTestSeriesEnrolledStudents(courseId, req.user!.organizationId || 'default-org');
    const quizzes = await lmsDB.getQuizzesByCourseId(courseId);
    const quizIds = quizzes.map(q => q.id);
    const assignments = await lmsDB.getAssignmentsByCourseId(courseId);
    const assignmentIds = assignments.map(a => a.id);

    const grades = await Promise.all(
      enrolledStudents.map(async (enr: any) => {
        const userAttempts = await lmsDB.getQuizAttemptsByUserAndQuiz(enr.id, quizIds[0]);
        // Get all attempts for all quizzes in course
        let allAttempts: any[] = [];
        for (const quizId of quizIds) {
          const attempts = await lmsDB.getQuizAttemptsByUserAndQuiz(enr.id, quizId);
          allAttempts.push(...attempts);
        }

        // Get assignment submissions
        const userSubs = await lmsDB.getStudentMainsSubmissions(enr.id);
        const courseSubs = userSubs.filter((s: any) => assignmentIds.includes(s.assignment_id));

        const quizAverage = allAttempts.length > 0
          ? Math.round(allAttempts.reduce((acc: number, curr: any) => acc + (curr.percentage || 0), 0) / allAttempts.length)
          : null;

        return {
          studentId: enr.id,
          studentName: enr.full_name,
          studentEmail: enr.email,
          enrolledAt: enr.enrolled_at,
          quizzesTaken: allAttempts.length,
          quizAveragePercentage: quizAverage,
          assignmentsSubmitted: courseSubs.length,
          submissions: courseSubs.map((s: any) => ({
            assignmentId: s.assignment_id,
            grade: s.grade || 'Ungraded',
            status: s.status
          }))
        };
      })
    );

    res.json({
      success: true,
      data: {
        courseId,
        totalStudents: enrolledStudents.length,
        gradebook: grades
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/gradebook/my-grades - Student view for personal grades
router.get('/my-grades', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const quizAttempts = await lmsDB.getAllStudentQuizAttempts(userId);
    const assignmentSubs = await lmsDB.getStudentMainsSubmissions(userId);

    res.json({
      success: true,
      data: {
        quizAttempts,
        assignmentSubmissions: assignmentSubs
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;