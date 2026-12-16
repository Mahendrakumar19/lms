# M1-2B/C/D Cross-Module Regression Report

## Executed Multi-Org Tests (`http://localhost:5000`, `mt_bcd_test.js`)
| Test | Scenario | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| M1-2A `MT-06` | Org A `POST /api/lms/courses` with forged `organizationId=org-b` | DB `organization_id = "org-a"` | `201`, DB `organization_id = "org-a"` | **PASS** |
| M1-2B `LIST` | Org A `GET /api/admin/users` excludes `u-adm-b` | `true` | `true` | **PASS** |
| M1-2B `DETAIL` | Org A `GET /api/admin/users/u-adm-b` | `403` | `403` | **PASS** |
| M1-2D `LIST` | Org A `GET /api/exams/modules` excludes `c-b-exam` | `true` | `true` | **PASS** |

- **M1-2C**: run on 2026-12-15; see the M1-2C section below. Signed webhook over HTTP remains **NOT RUN** (`RAZORPAY_WEBHOOK_SECRET` not configured).
- **Build**: `npm --prefix d:\NG-LMS\backend run build` (`prisma generate && tsc`) exited with code `0`.


---

## M1-2B Faculty Tenant Isolation — Regression Summary (2026-12-15)

- **Build:** `npm --prefix d:\NG-LMS\backend run build` — **EXIT 0**
- **Tests:** `FAC-01` through `FAC-07` executed against `http://localhost:5000` with disposable `org-a-fac-test` and `org-b-fac-test` fixtures — **7/7 PASS** (`200`/`201` for same-org, `403` for cross-org, PostgreSQL verified unchanged on denied mutations and `org-a-fac-test` stored on forged `organizationId`).


---

## M1-2C Payments & Enrollments - Regression Summary (2026-12-15)

- **Build:** `npm --prefix d:\NG-LMS\backend run build` - exit code `0`
- **Runtime:** `http://localhost:5000` with disposable organizations, tested in both directions. Full table: `M1_2C_PAYMENTS_ENROLLMENTS_REPORT.md`.

| Area | Checks | Result |
|---|---|---|
| Payments list, detail, mutation | 30 | **PASS** |
| Enrollments list, detail, create, delete | 56 | **PASS** |
| Expired, invalid, missing token; organization claim in token | 8 | **PASS** |
| Webhook fails closed (HTTP) | 1 | **PASS** |
| Webhook signature and event mapping (function level) | 14 | **PASS** |
| Cleanup to baseline row counts | 1 | **PASS** |
| Signed webhook over HTTP | - | **NOT RUN** (no secret) |
| Admission fee payments | - | **NOT RUN** (no `admission_forms` table) |
| Real Razorpay order | - | **NOT RUN** (keys rejected with `401`) |
| `/api/auth/users` routes: admin only, own organization only | 10 | **PASS** |
| `/api/payments/verify` refuses unsigned and fallback orders | 8 | **PASS** |

Cross-module checks in this run: M1-2A admin edit of own course (ENR-28) **PASS**; M1-2A cross-organization course delete (ENR-27) **PASS** after a fix in `verifyCourseOwnership`; gradebook student list (ENR-11) **PASS**. The M1-2B and M1-2D suites were **NOT RUN** again; their rows above are earlier results. `exams.ts` changed in two call sites. The last two areas were **FAIL** in the first M1-2C run and were fixed afterwards.

## Update 2026-12-16: roadmap completion

Main suite: 1052 PASS, 0 FAIL, 2 NOT RUN. The M1-2C suite and its two reruns are described in section 2 of the final report. Method and full table: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).
