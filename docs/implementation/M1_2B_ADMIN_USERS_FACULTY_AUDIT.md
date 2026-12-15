# M1-2B: Admin, Users & Faculty Audit

## Scope Inspected
- `backend/routes/admin.ts` (`GET /users`, `PUT /users/:id`, `DELETE /users/:id`, `GET /lms/courses`, `GET /enrollments`, `GET /courses/stats`)
- `backend/routes/faculties.ts`
- `backend/dbPostgres.ts` (`authDB`)

## Findings
1. `GET /api/admin/users` currently queries all users without `organization_id` filtering.
2. `PUT /api/admin/users/:id` and `DELETE /api/admin/users/:id` do not verify that the target user belongs to `req.user.organizationId`.
3. `admin.ts` uses `requireAdmin` at router level, but does not distinguish organization-admin from global super-admin.
