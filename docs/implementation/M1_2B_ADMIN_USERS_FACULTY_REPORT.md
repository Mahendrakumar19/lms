# M1-2B: Admin, Users & Faculty Implementation Report

## 1. Implemented Changes
- Fixed `lmsDB.createCourse()` in [dbPostgres.ts](file:///d:/NG-LMS/backend/dbPostgres.ts#L442-L448) to explicitly insert `organization_id` and `instructor_id`.
- Updated `authDB.getAllUsers()` and `authDB.getUserById()` in [dbPostgres.ts](file:///d:/NG-LMS/backend/dbPostgres.ts#L261-L283) to select `organization_id as "organizationId"`.
- Scoped `GET /api/admin/users`, `GET /api/admin/users/:userId`, `PUT /api/admin/users/:id`, and `DELETE /api/admin/users/:id` in [admin.ts](file:///d:/NG-LMS/backend/routes/admin.ts#L1270-L1445) by `req.user.organizationId` (`403 Cross-organization access denied` on mismatch).

## 2. Build & Runtime Test Results (`http://localhost:5000`)
- `npm --prefix d:\NG-LMS\backend run build` (`prisma generate && tsc`): **PASSED** (exit code `0`).
- `GET /api/admin/users` (Org A excludes Org B `u-adm-b`): **PASS** (`true`).
- `GET /api/admin/users/u-adm-b` (Org A accesses Org B user): **PASS** (`403`).
- `PUT /api/admin/users/u-adm-b` (Org A): **PASS** (`403`, DB `full_name` unchanged: `"Admin B"`).
- `DELETE /api/admin/users/u-adm-b` (Org A): **PASS** (`403`, DB row intact).
- `PUT /api/admin/users/u-adm-a` (Org B): **PASS** (`403`, DB `full_name` unchanged: `"Admin A"`).
- `DELETE /api/admin/users/u-adm-a` (Org B): **PASS** (`403`, DB row intact).
- `backend/routes/faculties.ts` per-org isolation: **NOT RUN**.


---

## M1-2B Faculty Tenant Isolation — Runtime Verification

**Date:** 2026-12-15
**Build:** `npm --prefix d:\NG-LMS\backend run build` — **EXIT 0**

### Modified Files
- `backend/dbPostgres.ts`: Added `organization_id VARCHAR(64) DEFAULT 'default-org'` migration on `faculty`; updated `getFaculty(organizationId?)`, `getFacultyById(id, organizationId?)`, `createFaculty(data)`, `updateFaculty(id, data, organizationId?)`, and `deleteFaculty(id, organizationId?)` to project and filter by `organization_id`.
- `backend/routes/faculties.ts`: Applied `optionalAuth` on `GET /` and `GET /:id`; enforced `req.user?.organizationId || 'default-org'` on all reads and mutations; ignored client-supplied `organizationId`; returned `403` on cross-organization `GET /:id`, `PUT /:id`, and `DELETE /:id` and `404` on missing records.

### Runtime Test Results (`org-a-fac-test` vs `org-b-fac-test`)
All disposable fixtures were cleaned up after execution.

| Test ID | Scenario | HTTP Status | DB Assertion | Result |
|---|---|---|---|---|
| FAC-01 | Org A lists faculties (`GET /api/faculties`) | `200` | `fac-a-test` included, `fac-b-test` excluded | **PASS** |
| FAC-02 | Org A views Org B faculty (`GET /api/faculties/fac-b-test`) | `403` | — | **PASS** |
| FAC-03 | Org A updates Org B faculty (`PUT /api/faculties/fac-b-test`) | `403` | `name` remained `'Dr. Beta'` | **PASS** |
| FAC-04 | Org A deletes Org B faculty (`DELETE /api/faculties/fac-b-test`) | `403` | Row `fac-b-test` still exists | **PASS** |
| FAC-05 | Reverse: Org B `GET`/`PUT`/`DELETE` on Org A faculty | `403`, `403`, `403` | `name` remained `'Dr. Alpha'` | **PASS** |
| FAC-06 | Org A creates faculty with forged `organizationId: org-b-fac-test` | `201` | `organization_id = 'org-a-fac-test'` | **PASS** |
| FAC-07 | Same-org CRUD (`GET`, `PUT`, `DELETE` by Org A on own faculty) | `200`, `200`, `200` | Created, updated, and deleted | **PASS** |

## Update 2026-12-16: roadmap completion

Role changes are now saved, new users always get the admin's organization, and `faculty.organization_id` is in `schema.prisma`. Faculty pages without a login show only `default-org`; this is intended. Method and full table: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| X-USR-GET | GET /api/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-ENR | GET /api/admin/users/:otherOrgId/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-PUT | PUT /api/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-STATUS | PUT /api/auth/users/:otherOrgId/status as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-ROLE | PUT /api/auth/users/:otherOrgId/role as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PLAN-USER (ST-03) | PUT /api/plans/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FAC-GET | GET /api/faculties/:otherOrgId as admin | 403, no data | 403 Forbidden: cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FAC-PUT | PUT /api/faculties/:otherOrgId as admin | 403, no data | 403 Forbidden: cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FAC-DEL | DELETE /api/faculties/:otherOrgId as admin | 403, no data | 403 Forbidden: cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-DEL | DELETE /api/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AUTH-USR-DEL | DELETE /api/auth/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| N-15 | Create user with forged organization | 200 or 201 | 201 | other org's rows unchanged; stored under own org: true | **PASS** (x2) |
| N-16 | Create faculty with forged organization | 201 | 201 | other org's rows unchanged; stored under own org: true | **PASS** (x2) |
| PB-01 | Anonymous faculty list is the default organization only | 200 | 200 | no tenant rows: true | **PASS** |
| PB-02 | Anonymous faculty detail of a tenant's member | 403 | 403 | n/a | **PASS** |
| R-ORGADM-12 | Org admin edits a super-admin of the same org | 403 | 403 Platform administrator access required | role unchanged: true | **PASS** (x2) |
| PL-04 | Admin assigns INSTRUCTOR through plans screen | 200 | 200 User role & plan access updated | stored as faculty: true | **PASS** (x2) |
| PL-05 | Plans screen cannot mint a super_admin | 400 | 400 Invalid role | role unchanged: true | **PASS** (x2) |
| PL-06 | Admin role change is stored (admin/users) | 200 | 200 User updated successfully | stored: true | **PASS** (x2) |
| PL-07 | Demoted user loses access at once with the old token | 403 | 403 Access denied. Required role: faculty or admin | n/a | **PASS** (x2) |
