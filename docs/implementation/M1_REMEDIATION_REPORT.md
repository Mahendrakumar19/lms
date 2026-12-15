# M1-1 and M1-3 Remediation Report

## 1. Files Changed
- [lms.ts](file:///d:/NG-LMS/backend/routes/lms.ts)
- [dbPostgres.ts](file:///d:/NG-LMS/backend/dbPostgres.ts)
- [schema.prisma](file:///d:/NG-LMS/backend/schema.prisma)

## 2. Protected Routes (`backend/routes/lms.ts`)
All course, section, and lesson mutation routes now enforce `authenticate` + `verifyCourseOwnership(courseId, req.user, res)` (returning `404` when missing, permitting `ADMIN`, and denying `403` when `instructorId` is `null` or does not match `req.user.userId`):
- `PUT /api/lms/courses/:id`
- `DELETE /api/lms/courses/:id`
- `POST /api/lms/courses/:courseId/sections`
- `PUT /api/lms/sections/:sectionId` (resolves `course_id` from `sections`)
- `DELETE /api/lms/sections/:sectionId` (resolves `course_id` from `sections`)
- `POST /api/lms/sections/:sectionId/lessons` (resolves `course_id` from `sections`, ignores untrusted `req.body.courseId`)
- `PUT /api/lms/lessons/:lessonId` (resolves `courseId` from `lessons`)
- `DELETE /api/lms/lessons/:lessonId` (resolves `courseId` from `lessons`)

## 3. Organization Schema & Prisma Sync (`dbPostgres.ts` & `schema.prisma`)
- Added `model organizations` and `organizationId` (`@default("default-org")`, `@map("organization_id")`, `@@index([organizationId])`, `onDelete: SetNull`) to `users`, `courses`, `enrollments`, and `payments` in `backend/schema.prisma`.
- SQL initialization in `backend/dbPostgres.ts` idempotently creates `organizations`, seeds `default-org`, backfills `NULL`/orphaned `organization_id` values to `'default-org'`, creates `idx_<table>_organization_id`, and adds `FOREIGN KEY (organization_id) REFERENCES organizations(id)`.

## 4. Verification Results
- `npx prisma validate --schema=d:\NG-LMS\backend\schema.prisma`: **PASSED** (`The schema at backend\schema.prisma is valid`).
- `npm --prefix d:\NG-LMS\backend run build` (`prisma generate && tsc`): **PASSED** (exit code `0`).
- **Live HTTP Security & Regression Tests**: **NOT RUN** (to be executed against staging/Render after deploy).

## 5. Remaining Gaps
- **M1-2 (Tenant-Aware Auth & Query Scoping)**: Not started yet (per scope).
