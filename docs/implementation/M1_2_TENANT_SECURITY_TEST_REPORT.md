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
