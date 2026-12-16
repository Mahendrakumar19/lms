# M1-2 Tenant Security Test Report

**Test Environment**: `http://localhost:5000` (local backend + PostgreSQL `twelve_edu`).

## Executed Tests
| Test ID | Scenario | Request | Expected | Actual | Status |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | Unauthenticated course mutation | `PUT /api/lms/courses/nonexistent` | `401 Unauthorized` | `401` | **PASS** |
| MT-11 | Existing `default-org` compatibility | `GET /api/lms/courses` | `200 OK` | `200 OK` (`2` courses returned) | **PASS** |

## Not Run (Requires Dedicated Multi-Org Staging Seed)
`org-a` and `org-b` multi-organization test fixtures were not seeded in this verification-only pass:
- **MT-01** (`Org A lists Org B's courses`): **NOT RUN**
- **MT-02** (`Org A views Org B's course by ID`): **NOT RUN**
- **MT-03** (`Org A updates/deletes Org B's course`): **NOT RUN**
- **MT-04** (`Org A accesses Org B's users`): **NOT RUN**
- **MT-05** (`Cross-tenant enrollment`): **NOT RUN**
- **MT-06** (`Cross-tenant payment access`): **NOT RUN**
- **MT-07** (`Cross-tenant section/lesson mutation`): **NOT RUN**
- **MT-08** (`Forged organizationId in request body`): **NOT RUN**
- **MT-09** (`Manipulated JWT organizationId claim`): **NOT RUN**
- **MT-10** (`Socket.IO cross-tenant room access`): **NOT RUN**

## Remaining Vulnerabilities
- `GET /api/lms/courses`, `admin.ts`, `payments.ts`, `exams.ts`, and `socket/index.ts` room joins do not yet enforce `organization_id` filtering when multiple organizations exist.

## Update 2026-12-16: roadmap completion

MT-01 to MT-10 have now been run. The "Not Run" list above is kept as the record of the earlier pass.

| Test ID | Covered by | Result |
|---|---|---|
| MT-01 | L-admin.lms.courses, L-lms.courses | **PASS** |
| MT-02 | X-CRS-GET, X-ADM-CRS-GET | **PASS** |
| MT-03 | X-CRS-PUT, X-CRS-DEL, X-ADM-CRS-PUT, X-ADM-CRS-DEL | **PASS** |
| MT-04 | X-USR-GET, X-USR-PUT, X-USR-DEL, L-admin.users | **PASS** |
| MT-05 | X-ENR-ADM, ENR-13 to ENR-17 | **PASS** |
| MT-06 | X-PAY-GET, PAY-01 to PAY-03 | **PASS** |
| MT-07 | X-SEC-*, X-LES-* | **PASS** |
| MT-08 | N-13 to N-17, all LF-* | **PASS** |
| MT-09 | N-18, N-19, AUTH-01 | **PASS** |
| MT-10 | MT-10a to MT-10l | **PASS** |

Method and full table: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).
