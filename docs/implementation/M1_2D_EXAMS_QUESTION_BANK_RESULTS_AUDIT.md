# M1-2D: Exams, Question Bank & Results Audit

## Scope Inspected
- `backend/routes/exams.ts` (`GET /modules`, `GET /modules/:courseId`, `POST /extract-questions`, `POST /import-set`, `GET /modules/:courseId/results`)
- `backend/routes/quizzes.ts`

## Findings
1. `GET /api/exams/modules` calls `lmsDB.getCourses(true)` without filtering by `req.user.organizationId`.
2. `GET /api/exams/modules/:courseId` does not verify `course.organizationId === req.user.organizationId`.
3. `POST /api/exams/import-set` should verify the target quiz's parent course belongs to `req.user.organizationId`.
