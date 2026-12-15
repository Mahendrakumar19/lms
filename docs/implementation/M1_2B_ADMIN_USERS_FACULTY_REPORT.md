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
