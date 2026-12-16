# M1-2A: LMS Tenant Query Isolation — Post-Fix Runtime Retest Report

## 1. Environment & Build
- Restarted `localhost:5000` (`npm --prefix d:\NG-LMS\backend run dev`).
- `GET /api/health`: `ok` (`200 OK`).
- `npm --prefix d:\NG-LMS\backend run build` (`prisma generate && tsc`): **PASSED** (exit code `0`).

## 2. Executed Test Results (`mt_test.js`)
| ID | Scenario | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| MT-01 | Org A lists courses (`includeUnpublished=true`) | No Org B private courses | `true` (`c-b-unpub` excluded) | **PASS** |
| MT-02 | Org A accesses Org B course by ID | `403` / `404` | `404` | **PASS** |
| MT-03 | Org A updates Org B course | Denied (`403` / `404`) | `404` | **PASS** |
| MT-04 | Org A accesses Org B sections | `403` / `404` | `404` | **PASS** |
| MT-05 | Org A accesses/modifies Org B lessons (`PUT`/`DELETE`) | `403` / `404` | `404` (`PUT`), `404` (`DELETE`) | **PASS** |
| MT-06 | Org A creates course with `organizationId=org-b` | Saved as `org-a` | `201` (`DB organization_id = "org-a"`) | **PASS** |
| MT-07 | Org B accesses Org A private course | Denied (`403` / `404`) | `404` | **PASS** |
| MT-08 | Anonymous accesses unpublished Org A course | `404` | `404` | **PASS** |
| MT-09 | Expired JWT | `401` | `401` | **PASS** |
| MT-10 | Default-org catalog | `200` | `200` | **PASS** |

## 3. Cleanup
- All disposable `org-a` / `org-b` fixtures (`organizations`, `users`, `courses`, `sections`, `lessons`) were deleted in `finally`.
- **Additional DELETE Regression**: `DELETE /api/lms/courses/c-b-unpub` as Org A returned `404` (**PASS**).

## Update 2026-12-16: roadmap completion

The earlier MT-02 to MT-05 and MT-07 used ids that were not UUIDs, so a 404 there did not prove the organization check. Repeated with UUID ids. Method and full table: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| X-CRS-GET | GET /api/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-GET-STU | GET /api/lms/courses/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-SECTIONS | GET /api/lms/courses/:otherOrgId/sections as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-PUT | PUT /api/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-CRS-GET | GET /api/admin/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-CRS-PUT | PUT /api/admin/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-CRS-UNPUB | POST /api/admin/lms/courses/:otherOrgId/unpublish as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-CRS-PUB | POST /api/admin/lms/courses/:otherOrgId/publish as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEC-POST | POST /api/lms/courses/:otherOrgId/sections as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEC-POST-FAC | POST /api/lms/courses/:otherOrgId/sections as fac | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEC-PUT | PUT /api/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-SEC-LIST | GET /api/admin/lms/courses/:otherOrgId/sections as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-SEC-POST | POST /api/admin/lms/courses/:otherOrgId/sections as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-SEC-GET | GET /api/admin/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-SEC-PUT | PUT /api/admin/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LES-POST | POST /api/lms/sections/:otherOrgId/lessons as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LES-PUT | PUT /api/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LES-CRED | POST /api/lms/lessons/:otherOrgId/live-stream-credentials as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LES-LIVE | POST /api/lms/lessons/:otherOrgId/live-status as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-POST | POST /api/admin/lms/sections/:otherOrgId/lessons as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-GET | GET /api/admin/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-PUT | PUT /api/admin/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-CRED | POST /api/admin/lms/lessons/:otherOrgId/live-stream-credentials as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-LIVE | POST /api/admin/lms/lessons/:otherOrgId/live-status as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LES-DEL | DELETE /api/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-DEL | DELETE /api/admin/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEC-DEL | DELETE /api/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-SEC-DEL | DELETE /api/admin/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-DEL | DELETE /api/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-CRS-DEL | DELETE /api/admin/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
