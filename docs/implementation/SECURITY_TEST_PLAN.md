# Security Test Plan

## 1. Multi-Tenant Isolation Tests
- **ST-01**: Org A user calls `GET /api/lms/courses/:orgBCourseId` → Expect `403 Forbidden` or `404 Not Found`.
- **ST-02**: Org A admin calls `GET /api/admin/users` → Expect only Org A users returned.
- **ST-03**: Org A user attempts `PUT /api/plans/admin/users/:orgBUserId` → Expect `403 Forbidden`.

## 2. Instructor & Role Authorization Tests
- **ST-04**: `STUDENT` calls `POST /api/lms/courses` → Expect `403 Forbidden`.
- **ST-05**: `INSTRUCTOR` A calls `PUT /api/lms/courses/:instructorBCourseId` → Expect `403 Forbidden`.
- **ST-06**: Unauthenticated request to `/api/plans/my-access` → Expect `401 Unauthorized`.

## 3. Payment & Exam Security Tests
- **ST-07**: `POST /api/payments/webhook` with invalid `x-razorpay-signature` → Expect `400 Bad Request`.
- **ST-08**: Duplicate `POST /api/payments/webhook` with same `payment_id` → Expect idempotent `200 OK` without duplicate enrollment.
- **ST-09**: Exam Conduct isolation: `GET /api/exams/modules` never exposes `type === 'course'` LMS courses in `/admin/test-centers`.
