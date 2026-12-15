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
