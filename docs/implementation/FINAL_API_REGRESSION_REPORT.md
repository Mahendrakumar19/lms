# Final API Regression Report

**Date:** 2026-12-16
**Main suite:** 1054 checks: 1052 PASS, 0 FAIL, 2 NOT RUN.
**M1-2C payments suite:** 136 checks. Every check passed on the final code, but not in one run; see section 2.
**Builds:** backend exit code 0; frontend exit code 0.

## 1. How it was tested
Isolated backend (compiled build) on port 5055 with a disposable PostgreSQL database `nglms_tenant_test`, both removed afterwards. Two organizations, A and B, with UUID ids. `(x2)` = run as A against B and as B against A, or once per organization.

For every cross-organization request, the suite fingerprints every row in every table that mentions the other organization, before and after the call. PASS needs the refusal **and** an unchanged fingerprint.

The Razorpay provider was stubbed in the test launcher only, because Razorpay rejects the keys in `.env`. Secrets in that process were test-only values.

**Control run.** The same suite was run on the original commit `410e595`: 461 PASS, 589 FAIL out of 1050. About 110 operations in each direction read or changed the other organization's data. This shows that the suite detects leaks. (Some of the 589 are later business rules or functional bugs, not leaks.)

## 2. Results by area
| Area | Test IDs | PASS | FAIL | NOT RUN |
|---|---|---|---|---|
| Cross-organization detail, create, update, delete | X | 314 | 0 | 0 |
| Lists, plain and with forged organization | L, LF | 140 | 0 | 0 |
| Parent and child from different organizations, forged bodies and token claims | N | 52 | 0 | 0 |
| Expired, invalid, missing tokens; suspended users | T | 18 | 0 | 0 |
| Roles, enrollment, classmates | R | 84 | 0 | 0 |
| Answer keys, hidden quizzes, meeting links | K | 22 | 0 | 0 |
| Sockets | MT-10 | 24 | 0 | 0 |
| Signed webhook over HTTP | WH | 12 | 0 | 0 |
| Refunds and enrollment status | RF, ES | 18 | 0 | 0 |
| Plans | PL | 20 | 0 | 0 |
| Admission state and payment | AF | 6 | 0 | 0 |
| Uploads | UP | 6 | 0 | 0 |
| Public pages, login, default organization | RT, PB, ST | 20 | 0 | 0 |
| Certificates | CERT | 0 | 0 | 2 |
| Same-organization functionality | O | 316 | 0 | 0 |

M1-2C suite, last two runs on the final code:
- Run 1: 134 of 136. PAY-18 failed in both directions because the test sent a made-up payment id, and the route now requires a captured payment.
- Run 2, with that test input corrected: 135 of 136. USR-02 got `403,403,429,429` instead of four `403`: the login rate limiter answered, because the suite had been repeated within a minute. USR-02 passed in run 1.

After these runs, two production-only changes were made: demo accounts are not seeded, and SMS codes are not logged. The seeding change was checked with production-mode starts and the backend was rebuilt; the suites were not repeated. The SMS log change was not exercised.

Also run: `backend/scripts/test-tenant-commerce-exams.cjs` (written by a parallel editor), 6 of 6 PASS.

## 3. NOT RUN
| Item | Reason |
|---|---|
| Certificates over HTTP | `routes/certificates.ts` exists but `server.ts` does not mount it, so `/api/certificates` answers 404 |
| Real Razorpay order, capture and refund | Razorpay rejects the configured keys |
| Email and SMS delivery | Email was switched off in the test process; no SMS provider is connected |
| Frontend click-through in a browser | Only the production build and its type check were run |
| Automatic center allotment, writing run | Only the read-only preview was run (O-AD-ALLOT-PREVIEW); the cross-organization write was not tested |
| Load and concurrency | Not in scope |

Not individually tested: `POST /api/plans/admin`, `PUT`/`DELETE /api/plans/admin/:id` and `POST /api/admin/organizations` as a platform admin, the student token-based exam routes under `/api/lms/student/exam`, and live-class create, update, join and leave.

## 4. Full results
### Cross-organization by id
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
| X-PRG-GET | GET /api/lms/progress/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PRG-POST | POST /api/lms/progress as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ENR-CHECK | GET /api/lms/enrollments/check/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QZ-LIST | GET /api/lms/courses/:otherOrgId/quizzes as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QZ-POST | POST /api/lms/courses/:otherOrgId/quizzes as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QZ-PUT | PUT /api/lms/quizzes/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QZ-PUT-FAC | PUT /api/lms/quizzes/:otherOrgId as fac | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QU-LIST | GET /api/lms/quizzes/:otherOrgId/questions as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QU-LIST-STU | GET /api/lms/quizzes/:otherOrgId/questions as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QU-POST | POST /api/lms/quizzes/:otherOrgId/questions as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QU-PUT | PUT /api/lms/questions/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AS-LIST | GET /api/lms/courses/:otherOrgId/assignments as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AS-POST | POST /api/lms/courses/:otherOrgId/assignments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AS-PUT | PUT /api/lms/assignments/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AS-SUBS | GET /api/lms/assignments/:otherOrgId/submissions as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-MN-LIST | GET /api/lms/mains/tests?testSeriesId=:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-MN-SUBMIT | POST /api/lms/mains/tests/:otherOrgId/submit as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-MN-EVAL | PUT /api/lms/admin/mains-submissions/:otherOrgId/evaluate as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ATT-STUDENT | GET /api/lms/admin/students/:otherOrgId/attempts as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QUIZ-GET | GET /api/quizzes/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QUIZ-SUBMIT | POST /api/quizzes/:otherOrgId/submit as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QUIZ-MINE | GET /api/quizzes/:otherOrgId/my-attempts as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-GET | GET /api/exams/modules/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-QUIZ | GET /api/exams/modules/:otherOrgId/quiz/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-SUBMIT | POST /api/exams/modules/:otherOrgId/quiz/:otherOrgId/submit as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-RESULTS | GET /api/exams/modules/:otherOrgId/results as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-SCHED-POST | POST /api/exams/modules/:otherOrgId/schedule as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-SCHED-GET | GET /api/exams/modules/:otherOrgId/schedule as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-ATTEMPT | GET /api/exams/attempt/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-SESSIONS | GET /api/exams/modules/:otherOrgId/sessions as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-EX-IMPORT | POST /api/exams/import-set as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LEX-GET | GET /api/lms/exams/modules/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LEX-QUIZ | GET /api/lms/exams/modules/:otherOrgId/quiz/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LEX-SUBMIT | POST /api/lms/exams/modules/:otherOrgId/quiz/:otherOrgId/submit as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LEX-SCHED-GET | GET /api/lms/exams/modules/:otherOrgId/schedule as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LEX-SCHED-POST | POST /api/lms/exams/modules/:otherOrgId/schedule as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LEX-RESULTS | GET /api/lms/exams/modules/:otherOrgId/results as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QP-POST | POST /api/admin/exam-security/question-papers as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QP-LIST | GET /api/admin/exam-security/question-papers/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QP-ACTIVATE | POST /api/admin/exam-security/question-papers/:otherOrgId/activate as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEB-POST | POST /api/admin/exam-security/seb-configs as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEB-GET | GET /api/admin/exam-security/seb-configs/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEB-PUT | PUT /api/admin/exam-security/seb-configs/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEB-DEL | DELETE /api/admin/exam-security/seb-configs/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LOG-ATT | GET /api/admin/exam-security/proctor-logs/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LOG-EXAM | GET /api/admin/exam-security/proctor-logs/exam/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LOG-VERIFY | GET /api/admin/exam-security/proctor-logs/:otherOrgId/verify as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SES-ATT | GET /api/admin/exam-security/sessions/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SES-EXAM | GET /api/admin/exam-security/sessions/exam/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PR-INIT | POST /api/proctoring/initialize as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PR-START | POST /api/proctoring/start as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PR-CHAIN | GET /api/proctoring/verify-chain/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-GET | GET /api/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-ENR | GET /api/admin/users/:otherOrgId/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-PUT | PUT /api/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-STATUS | PUT /api/auth/users/:otherOrgId/status as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-ROLE | PUT /api/auth/users/:otherOrgId/role as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PLAN-USER (ST-03) | PUT /api/plans/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-ENR | GET /api/admin/courses/:otherOrgId/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ENR-ADM | POST /api/admin/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ENR-ADM-DEL | DELETE /api/admin/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PAY-GET | GET /api/payments/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PAY-ORDER | POST /api/payments/create-order as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FAC-GET | GET /api/faculties/:otherOrgId as admin | 403, no data | 403 Forbidden: cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FAC-PUT | PUT /api/faculties/:otherOrgId as admin | 403, no data | 403 Forbidden: cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FAC-DEL | DELETE /api/faculties/:otherOrgId as admin | 403, no data | 403 Forbidden: cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CHAT-GET | GET /api/chats/:otherOrgId/messages as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CHAT-POST | POST /api/chats/:otherOrgId/messages as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CHAT-ADMIN | GET /api/chats/:otherOrgId/messages as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FRM-LIST | GET /api/forums/:otherOrgId/threads as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-FRM-POST | POST /api/forums/:otherOrgId/threads as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-GB-GET | GET /api/gradebook/courses/:otherOrgId as fac | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-LIST | GET /api/lms/live-classes/live-classes?courseId=:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-GET | GET /api/lms/live-classes/live-classes/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-REG | POST /api/lms/live-classes/live-classes/:otherOrgId/register as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-ATTENDEES | GET /api/lms/live-classes/live-classes/:otherOrgId/attendees as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-FORM-GET | GET /api/admissions/forms/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-FORM-PUT | PUT /api/admissions/forms/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-REVIEW | PUT /api/admissions/admin/forms/:otherOrgId/review as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-STATS | GET /api/admissions/admin/stats/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CTR-LIST | GET /api/admissions/admin/centers/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CTR-PUT | PUT /api/admissions/admin/centers/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CTR-POST | POST /api/admissions/admin/centers as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-SH-LIST | GET /api/admissions/admin/shifts/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-SH-POST | POST /api/admissions/admin/shifts as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CARD-GEN | POST /api/admissions/admin/admit-cards/generate as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CARD-STATS | GET /api/admissions/admin/admit-cards/center-stats?examId=:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-ALLOT-PREVIEW | GET /api/admissions/admin/centers/auto-allot/preview?examId=:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CARD-DL | POST /api/admissions/admit-card/download as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CHECKIN | POST /api/admissions/attendance/checkin as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-ATTEND | GET /api/admissions/attendance/shift/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-ONL-LIST | GET /api/admissions/admin/online/sessions?examShiftId=:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-ONL-TERM | POST /api/admissions/admin/online/sessions/:otherOrgId/terminate as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-HEART | POST /api/admissions/online/session/heartbeat as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-EVAL | POST /api/admissions/admin/results/evaluate/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-PUBLISH | POST /api/admissions/admin/results/publish as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-RND-LIST | GET /api/admissions/admin/counseling/rounds/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-RND-POST | POST /api/admissions/admin/counseling/rounds as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-RND-STU | GET /api/admissions/counseling/rounds/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-CHOICE | POST /api/admissions/counseling/choices as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-ACCEPT | POST /api/admissions/counseling/allotment/accept as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-SEAT-POST | POST /api/admissions/admin/seat-matrix as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-SEAT-GET | GET /api/admissions/admin/seat-matrix/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-SEAT-STATS | GET /api/admissions/admin/counseling/seat-stats/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-SEAT-RUN | POST /api/admissions/admin/seat-allotments/run as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-DOC-GET | GET /api/admissions/admin/documents/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-DOC-PUT | PUT /api/admissions/admin/documents/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AD-BULK | POST /api/admissions/admin/bulk-import/forms as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-STUDENTS | GET /api/invigilator/students/:otherOrgId?shiftId=:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-STUDENTS-INV | GET /api/invigilator/students/:otherOrgId?shiftId=:otherOrgId as inv | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-CHECKIN | POST /api/invigilator/checkin/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-VIOL | GET /api/invigilator/violations/:otherOrgId?shiftId=:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-VIOL-SES | GET /api/invigilator/violations/session/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-EXPORT | GET /api/invigilator/export/:otherOrgId?shiftId=:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-BROADCAST | POST /api/invigilator/broadcast as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-CONTROL | POST /api/invigilator/control as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-DISCONNECT | POST /api/invigilator/disconnect/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IV-FORCE | POST /api/invigilator/force-submit/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IA-PUT | PUT /api/admin/invigilators/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IA-POST | POST /api/admin/invigilators as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IA-DEL | DELETE /api/admin/invigilators/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QU-DEL | DELETE /api/lms/questions/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QZ-DEL | DELETE /api/lms/quizzes/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AS-DEL | DELETE /api/lms/assignments/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LES-DEL | DELETE /api/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-LES-DEL | DELETE /api/admin/lms/lessons/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-SEC-DEL | DELETE /api/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-SEC-DEL | DELETE /api/admin/lms/sections/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-DEL | DELETE /api/lms/live-classes/live-classes/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-DEL | DELETE /api/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ADM-CRS-DEL | DELETE /api/admin/lms/courses/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-USR-DEL | DELETE /api/admin/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AUTH-USR-DEL | DELETE /api/auth/users/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |

### Lists
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| L-lms.courses(stu) | GET /api/lms/courses as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.courses(stu) | GET /api/lms/courses as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.courses(admin) | GET /api/lms/courses as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.courses(admin) | GET /api/lms/courses as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.lms.courses(admin) | GET /api/admin/lms/courses as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.lms.courses(admin) | GET /api/admin/lms/courses as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.users(admin) | GET /api/admin/users as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.users(admin) | GET /api/admin/users as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-auth.users(admin) | GET /api/auth/users as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-auth.users(admin) | GET /api/auth/users as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-plans.admin.users(admin) | GET /api/plans/admin/users as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-plans.admin.users(admin) | GET /api/plans/admin/users as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.enrollments(admin) | GET /api/admin/enrollments as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.enrollments(admin) | GET /api/admin/enrollments as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-payments.admin.all(admin) | GET /api/payments/admin/all as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-payments.admin.all(admin) | GET /api/payments/admin/all as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.audit(admin) | GET /api/admin/audit as admin | 200, own records only | 200, own:false other:false | read only | **PASS** (x2) |
| LF-admin.audit(admin) | GET /api/admin/audit as admin with forged org in query and headers | 200, own records only | 200, own:false other:false | read only | **PASS** (x2) |
| L-admin.courses.stats(admin) | GET /api/admin/courses/stats as admin | 200, own records only | 200, own:false other:false | read only | **PASS** (x2) |
| LF-admin.courses.stats(admin) | GET /api/admin/courses/stats as admin with forged org in query and headers | 200, own records only | 200, own:false other:false | read only | **PASS** (x2) |
| L-faculties(admin) | GET /api/faculties as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-faculties(admin) | GET /api/faculties as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.mains.tests(admin) | GET /api/lms/mains/tests as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.mains.tests(admin) | GET /api/lms/mains/tests as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.admin.mains-submissions(admin) | GET /api/lms/admin/mains-submissions as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.admin.mains-submissions(admin) | GET /api/lms/admin/mains-submissions as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-exams.modules(admin) | GET /api/exams/modules as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-exams.modules(admin) | GET /api/exams/modules as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.exams.modules(admin) | GET /api/lms/exams/modules as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.exams.modules(admin) | GET /api/lms/exams/modules as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.exam-security.seb-configs(admin) | GET /api/admin/exam-security/seb-configs as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.exam-security.seb-configs(admin) | GET /api/admin/exam-security/seb-configs as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.admin.forms(admin) | GET /api/admissions/admin/forms as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.admin.forms(admin) | GET /api/admissions/admin/forms as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.admin.centers.all(admin) | GET /api/admissions/admin/centers/all as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.admin.centers.all(admin) | GET /api/admissions/admin/centers/all as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.admin.shifts.all(admin) | GET /api/admissions/admin/shifts/all as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.admin.shifts.all(admin) | GET /api/admissions/admin/shifts/all as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.admin.admit-cards(admin) | GET /api/admissions/admin/admit-cards as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.admin.admit-cards(admin) | GET /api/admissions/admin/admit-cards as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.admin.results(admin) | GET /api/admissions/admin/results as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.admin.results(admin) | GET /api/admissions/admin/results as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.admin.seat-allotments(admin) | GET /api/admissions/admin/seat-allotments as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.admin.seat-allotments(admin) | GET /api/admissions/admin/seat-allotments as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-invigilator.centers(admin) | GET /api/invigilator/centers as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-invigilator.centers(admin) | GET /api/invigilator/centers as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-invigilator.centers(inv) | GET /api/invigilator/centers as inv | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-invigilator.centers(inv) | GET /api/invigilator/centers as inv with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.invigilators(admin) | GET /api/admin/invigilators as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.invigilators(admin) | GET /api/admin/invigilators as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.invigilators.users(admin) | GET /api/admin/invigilators/users as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.invigilators.users(admin) | GET /api/admin/invigilators/users as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.invigilators.centers.all(admin) | GET /api/admin/invigilators/centers/all as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.invigilators.centers.all(admin) | GET /api/admin/invigilators/centers/all as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admin.invigilators.shifts.all(admin) | GET /api/admin/invigilators/shifts/all as admin | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admin.invigilators.shifts.all(admin) | GET /api/admin/invigilators/shifts/all as admin with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.live-classes.live-classes(stu) | GET /api/lms/live-classes/live-classes as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.live-classes.live-classes(stu) | GET /api/lms/live-classes/live-classes as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.live-classes.live-classes.upcoming(stu) | GET /api/lms/live-classes/live-classes/upcoming as stu | 200, own records only | 200, own:false other:false | read only | **PASS** (x2) |
| LF-lms.live-classes.live-classes.upcoming(stu) | GET /api/lms/live-classes/live-classes/upcoming as stu with forged org in query and headers | 200, own records only | 200, own:false other:false | read only | **PASS** (x2) |
| L-lms.enrollments.me(stu) | GET /api/lms/enrollments/me as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.enrollments.me(stu) | GET /api/lms/enrollments/me as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-lms.mains.submissions.me(stu) | GET /api/lms/mains/submissions/me as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-lms.mains.submissions.me(stu) | GET /api/lms/mains/submissions/me as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.forms.me(stu) | GET /api/admissions/forms/me as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.forms.me(stu) | GET /api/admissions/forms/me as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-admissions.results.me(stu) | GET /api/admissions/results/me as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-admissions.results.me(stu) | GET /api/admissions/results/me as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| L-gradebook.my-grades(stu) | GET /api/gradebook/my-grades as stu | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |
| LF-gradebook.my-grades(stu) | GET /api/gradebook/my-grades as stu with forged org in query and headers | 200, own records only | 200, own:true other:false | read only | **PASS** (x2) |

### Mixed parents, forged organization
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| N-01 | Own course path with other org's quiz (exam) | 403 or 404 | 404 Quiz not found in this module | other org's rows unchanged | **PASS** (x2) |
| N-02 | Own course path with other org's quiz (lms exam) | 403 or 404 | 404 Quiz not found. | other org's rows unchanged | **PASS** (x2) |
| N-03 | Submit own module with other org's quiz | 403 or 404 | 404 Quiz not found | other org's rows unchanged | **PASS** (x2) |
| N-04 | Save question into own quiz using other org's question id | 400 or 403 or 404 | 404 Question not found in this quiz | other org's rows unchanged | **PASS** (x2) |
| N-05 | Schedule own module with other org's quizIds | 400 | 400 quizIds must all belong to this module | other org's rows unchanged | **PASS** (x2) |
| N-06 | Progress: own course, other org lesson | 403 or 404 | 404 Lesson not found in this course | other org's rows unchanged | **PASS** (x2) |
| N-07 | Shift: own exam, other org center | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-08 | Admit cards: own exam and center, other org shift | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-09 | Invigilator: own user, other org center | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-10 | Invigilator: other org user, own center | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-11 | SEB config: move own config to other org exam | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-12 | Bulk import mixing own and other org exam | 403 | 403 Cross-organization access denied | other org's rows unchanged; nothing imported: true | **PASS** (x2) |
| N-13 | Create course with forged organization | 201 | 201 | other org's rows unchanged; stored under own org: true | **PASS** (x2) |
| N-14 | Create course (lms route) with forged organization | 200 or 201 | 201 | other org's rows unchanged; stored under own org: true | **PASS** (x2) |
| N-15 | Create user with forged organization | 200 or 201 | 201 | other org's rows unchanged; stored under own org: true | **PASS** (x2) |
| N-16 | Create faculty with forged organization | 201 | 201 | other org's rows unchanged; stored under own org: true | **PASS** (x2) |
| N-17 | Lesson body names other org course | 200 or 201 | 201 | other org's rows unchanged; course taken from section: true | **PASS** (x2) |
| N-18 | Org claim forged inside a validly signed token | 200 | 200 | other org's rows unchanged | **PASS** (x2) |
| N-19 | Same, response content | own courses only | own:true other:false | read only | **PASS** (x2) |
| N-20 | Proctor start with other org attempt id | 403 | 403 This attempt belongs to another account | other org's rows unchanged | **PASS** (x2) |
| N-21 | Proctor event on other org attempt | 403 or 404 | 403 Unauthorized | other org's rows unchanged | **PASS** (x2) |
| N-22 | End other org proctor session | 403 or 404 | 403 Unauthorized | other org's rows unchanged | **PASS** (x2) |
| N-23 | Admission form on other org exam | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-24 | Verify other org order with valid signature | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-26 | Application names a center of the other org | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-25 | Submit answer copy to other org assignment | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |

### Authentication
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| T-expired | expired token on 158 endpoints | 401 on every one | 401 ×158 | no row changed | **PASS** (x2) |
| T-invalid | invalid token on 158 endpoints | 401 on every one | 401 ×158 | no row changed | **PASS** (x2) |
| T-wrong-key | wrong key token on 158 endpoints | 401 on every one | 401 ×158 | no row changed | **PASS** (x2) |
| T-deleted-user | deleted user token on 158 endpoints | 401 on every one | 401 ×158 | no row changed | **PASS** (x2) |
| T-none | none token on 149 endpoints | 401 on every one | 401 ×149 | no row changed | **PASS** (x2) |
| T-suspended | Suspended admin with a valid token | 403 | 403 AUTH_SUSPENDED | users.is_active=false | **PASS** (x2) |
| T-optional | Expired token on a public route does not become anonymous | 401 | 401 | n/a | **PASS** (x2) |
| T-roleclaim | Student whose signed token claims role=admin | 403 | 403 | role read from DB | **PASS** (x2) |
| T-roleheader | Forged role headers | 403 | 403 | n/a | **PASS** (x2) |

### Roles, answer keys, plans, admissions, uploads
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| R-STU-01 | POST /api/lms/courses as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-02 | PUT /api/lms/courses/:id as student | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-STU-03 | DELETE /api/lms/courses/:id as student | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-STU-04 | POST /api/lms/courses/:id/quizzes as student | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-STU-05 | PUT /api/lms/questions/:id as student | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-STU-06 | DELETE /api/lms/quizzes/:id as student | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-STU-07 | GET /api/admin/users as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-08 | GET /api/exams/modules as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-09 | POST /api/exams/import-set as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-10 | GET /api/exams/modules/:id/results as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-11 | GET /api/admissions/admin/forms as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-12 | GET /api/invigilator/centers as student | 403 | 403 Access denied. Required role: admin or invigilator | n/a | **PASS** (x2) |
| R-STU-13 | GET /api/admin/invigilators as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-14 | GET /api/lms/admin/database/export as student | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-STU-15 | GET /api/plans/admin/users as student | 403 | 403 Access denied. Required role: admin | n/a | **PASS** (x2) |
| R-STU-16 | GET /api/gradebook/courses/:id as student | 403 | 403 Access denied. Required role: faculty or admin | n/a | **PASS** (x2) |
| R-STU-17 | POST /api/lms/live-classes/live-classes as student | 403 | 403 Access denied. Required role: faculty or admin | n/a | **PASS** (x2) |
| R-STU-18 | POST /api/admissions/attendance/checkin as student | 403 | 403 Access denied. Required role: admin or faculty or invigilator | n/a | **PASS** (x2) |
| R-FAC-01 (ST-05) | Faculty edits a colleague's course | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-FAC-02 | Faculty edits a colleague's quiz | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-FAC-03 | Faculty adds a section to a colleague's course | 403 | 403 Not authorized to modify this course | n/a | **PASS** (x2) |
| R-ORGADM-01 | Org admin on platform-only GET /api/lms/admin/database/export | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-02 | Org admin on platform-only GET /api/admin/settings | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-03 | Org admin on platform-only POST /api/admin/toggles | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-04 | Org admin on platform-only PUT /api/admin/website | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-05 | Org admin on platform-only GET /api/admin/errors | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-06 | Org admin on platform-only GET /api/admin/health | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-07 | Org admin on platform-only POST /api/plans/admin | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-08 | Org admin on platform-only POST /api/admissions/admin/institutes | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-09 | Org admin on platform-only POST /api/admin/exam-security/seb-configs | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-10 | Org admin on platform-only POST /api/admin/emergency/clear-cache | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-11 | Org admin on platform-only POST /api/admin/organizations | 403 | 403 Platform administrator access required | n/a | **PASS** (x2) |
| R-ORGADM-12 | Org admin edits a super-admin of the same org | 403 | 403 Platform administrator access required | role unchanged: true | **PASS** (x2) |
| R-SUP-01 | super_admin reads platform settings | 200 | 200 | n/a | **PASS** (x2) |
| R-SUP-02 | super_admin exports the database; audit recorded; no sessions or OTPs | 200 | 200 | audit row present: true | **PASS** (x2) |
| R-ENR-01 | Student not enrolled reads quiz | 403 | 403 Not enrolled in this course | n/a | **PASS** (x2) |
| R-ENR-02 | Student not enrolled reads chat | 403 | 403 Not enrolled in this course | n/a | **PASS** (x2) |
| R-ENR-03 | Student not enrolled opens exam quiz | 403 | 403 Not enrolled in this module | n/a | **PASS** (x2) |
| R-PEER-01 | Student reads a classmate's attempt | 403 | 403 Not authorized to view this attempt | n/a | **PASS** (x2) |
| R-PEER-02 | Student reads a classmate's admission form | 403 | 403 Not authorized | n/a | **PASS** (x2) |
| R-PEER-03 | Student heartbeats a classmate's exam session | 403 | 403 Not authorized | n/a | **PASS** (x2) |
| R-PEER-04 | Student accepts a classmate's seat | 403 | 403 Not authorized | n/a | **PASS** (x2) |
| K-01 | Quiz as student has no answer key | 200 | 200 | questions present, keys absent: true | **PASS** (x2) |
| K-02 | Question list as student has no answer key | 200 | 200 | keys absent: true | **PASS** (x2) |
| K-03 | Exam quiz as student has no answer key | 200 | 200 | keys absent: true | **PASS** (x2) |
| K-04 | LMS exam quiz as student has no answer key | 200 | 200 | keys absent: true | **PASS** (x2) |
| K-05 | Exam module detail as student has no answer key | 200 | 200 | keys absent: true | **PASS** (x2) |
| K-06 | Submit with deferred results reveals no key | 200 | 200 | keys absent: true | **PASS** (x2) |
| K-07 | Own attempt with deferred results reveals no key | 200 | 200 | keys absent: true | **PASS** (x2) |
| K-08 | Unpublished quiz hidden from student | 404 | 404 Quiz not found | n/a | **PASS** (x2) |
| K-09 | Admin still sees the key | 200 | 200 | key present: true | **PASS** (x2) |
| K-10 | Student sees no stream key or RTMP url | 200 | 200 | absent: true | **PASS** (x2) |
| K-11 | Live class shows no meeting link before join | 200 | 200 | absent: true | **PASS** (x2) |
| ST-09 | Exam module list never contains type=course | 200 | 200 | exam listed, course absent: true | **PASS** (x2) |
| PL-01-select | Student picks "exam-conduct-enterprise" via /select: no staff role | 402,403,409 | 409 This plan requires verified billing or administrator activation. | role still student: true | **PASS** (x2) |
| PL-01-checkout | Student picks "exam-conduct-enterprise" via /checkout: no staff role | 402,403,409 | 409 Online billing is unavailable for this plan. | role still student: true | **PASS** (x2) |
| PL-02-select | Student picks "exam-conduct-starter" via /select: no staff role | 402,403,409 | 409 This plan requires verified billing or administrator activation. | role still student: true | **PASS** (x2) |
| PL-02-checkout | Student picks "exam-conduct-starter" via /checkout: no staff role | 402,403,409 | 409 Online billing is unavailable for this plan. | role still student: true | **PASS** (x2) |
| PL-03-select | Student picks "team-starter" via /select: no staff role | 402,403,409 | 409 This plan requires verified billing or administrator activation. | role still student: true | **PASS** (x2) |
| PL-03-checkout | Student picks "team-starter" via /checkout: no staff role | 402,403,409 | 409 Online billing is unavailable for this plan. | role still student: true | **PASS** (x2) |
| PL-04 | Admin assigns INSTRUCTOR through plans screen | 200 | 200 User role & plan access updated | stored as faculty: true | **PASS** (x2) |
| PL-05 | Plans screen cannot mint a super_admin | 400 | 400 Invalid role | role unchanged: true | **PASS** (x2) |
| PL-06 | Admin role change is stored (admin/users) | 200 | 200 User updated successfully | stored: true | **PASS** (x2) |
| PL-07 | Demoted user loses access at once with the old token | 403 | 403 Access denied. Required role: faculty or admin | n/a | **PASS** (x2) |
| AF-01 | Applicant cannot mark own form paid/confirmed | 200 | 200 Form updated | payment status and email unchanged: true | **PASS** (x2) |
| AF-02 | Applicant cannot confirm payment without signature | 400 | 400 Payment signature verification failed | payment still CREATED: true | **PASS** (x2) |
| AF-03 | Applicant with valid signature is confirmed | 200 | 200 Payment confirmed. Application confirmed! | payment PAID: true | **PASS** (x2) |
| UP-01 | Upload without login | 401 | 401 | n/a | **PASS** (x2) |
| UP-02 | Upload .html | 400 | 400 | n/a | **PASS** (x2) |
| UP-03 | Upload .pdf | 200/201 | 200 | n/a | **PASS** (x2) |

### Sockets, webhook, refunds, certificates
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| MT-10a | Connect with expired token | refused | Invalid token | socket | **PASS** (x2) |
| MT-10b | Student on /admin | refused | Admin access required | socket | **PASS** (x2) |
| MT-10c | Student on other org's attempt | refused | Attempt not accessible | socket | **PASS** (x2) |
| MT-10d | Admin on other org's attempt | refused | Attempt not accessible | socket | **PASS** (x2) |
| MT-10e | Classmate's attempt | refused | Attempt not accessible | socket | **PASS** (x2) |
| MT-10f | Own attempt | connected | connected | socket | **PASS** (x2) |
| MT-10g | Admin on own-org attempt | connected | connected | socket | **PASS** (x2) |
| MT-10h | Monitor other org's exam | refused | {"success":false,"error":"Exam not accessible"} | socket | **PASS** (x2) |
| MT-10i | Monitor own exam | allowed | {"success":true} | socket | **PASS** (x2) |
| MT-10j | Other org joins this org's course chat | refused | {"success":false,"error":"Course not accessible"} | socket | **PASS** (x2) |
| MT-10k | Post to a room not joined | refused | {"success":false,"error":"Join the course first"} | socket | **PASS** (x2) |
| MT-10l | Message reaches classmate only | z | z | socket | **PASS** (x2) |
| WH-10 | Webhook without signature | 400 | 400 | payment CREATED | **PASS** (x2) |
| WH-11 (ST-07) | Webhook with invalid signature | 400 | 400 | payment CREATED | **PASS** (x2) |
| WH-12 | Body altered after signing | 400 | 400 | payment CREATED | **PASS** (x2) |
| WH-13 | Signed event, wrong amount | 2xx ignored | 200 | payment CREATED | **PASS** (x2) |
| WH-14 | Signed event with forged org/user/course notes | 200 | 200 | payment PAID, enrolled in own org, other org unchanged | **PASS** (x2) |
| WH-15 (ST-08) | Same event delivered again | 200 | 200 | 1 enrollment | **PASS** (x2) |
| RF-01 | Refund other org's payment | 403 | 403 | other org unchanged | **PASS** (x2) |
| RF-02 | Student requests a refund through the admin route | 403 | 403 | payment PAID | **PASS** (x2) |
| RF-03 | Admin refund accepted (provider stubbed); state waits for the webhook | 202 | 202 | payment PAID | **PASS** (x2) |
| RF-04 | Refund event with invalid signature | 400 | 400 | payment PAID | **PASS** (x2) |
| RF-05 | Signed partial refund keeps access | 200 | 200 | payment PARTIALLY_REFUNDED, enrollment ACTIVE | **PASS** (x2) |
| RF-06 | Signed full refund cancels access | 200 | 200 | payment REFUNDED, enrollment CANCELLED | **PASS** (x2) |
| RF-07 | Refunded student opens the course chat | 403 | 403 | n/a | **PASS** (x2) |
| ES-01 | Change other org's enrollment status | 403 | 403 | other org unchanged | **PASS** (x2) |
| ES-02 | Change own enrollment status | 200 | 200 | CANCELLED | **PASS** (x2) |
| CERT-01..08 | Certificates: issue, cross-org issue, list, revoke, verify | see code | route /api/certificates is not mounted in server.ts | n/a | **NOT RUN** (x2) |

### Public pages and login
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| RT-02a | Public catalogue | 200 | 200 | n/a | **PASS** |
| RT-02b | Plans | 200 | 200 | n/a | **PASS** |
| RT-02c | Website content | 200 | 200 | n/a | **PASS** |
| ST-06 | my-access without login | 401 | 401 | n/a | **PASS** |
| PB-01 | Anonymous faculty list is the default organization only | 200 | 200 | no tenant rows: true | **PASS** |
| PB-02 | Anonymous faculty detail of a tenant's member | 403 | 403 | n/a | **PASS** |
| PB-03 | Anonymous draft course | 404 | 404 | n/a | **PASS** |
| PB-04 | Which organizations appear in the anonymous catalogue (records behaviour) | documented | A:false B:false drafts:false | read only | **PASS** |
| RT-01 admin | Login as seeded admin (test DB) | 200 | 200 | token issued: true | **PASS** |
| RT-01 admin me | Token from login works on /auth/me | 200 | 200 | n/a | **PASS** |
| PB-05 | Default-org admin lists only default-org users | no tenant users | 200 | contains tenant users: false | **PASS** |
| PB-06 | Default-org admin opens a tenant's course | 403 | 403 | n/a | **PASS** |
| PB-07 | Default-org admin keeps platform settings (compatibility) | 200 | 200 | n/a | **PASS** |
| RT-01 faculty | Login as seeded faculty (test DB) | 200 | 200 | token issued: true | **PASS** |
| RT-01 faculty me | Token from login works on /auth/me | 200 | 200 | n/a | **PASS** |
| RT-01 student | Login as seeded student (test DB) | 200 | 200 | token issued: true | **PASS** |
| RT-01 student me | Token from login works on /auth/me | 200 | 200 | n/a | **PASS** |
| PB-08 | Arbitrary API key | 401 | 401 | n/a | **PASS** |

### Same-organization functionality
| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| O-CRS-GET | GET /api/lms/courses/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CRS-GET-STU | GET /api/lms/courses/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CRS-SECTIONS | GET /api/lms/courses/:ownId/sections as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CRS-PUT | PUT /api/lms/courses/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-CRS-GET | GET /api/admin/lms/courses/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-CRS-PUT | PUT /api/admin/lms/courses/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-CRS-UNPUB | POST /api/admin/lms/courses/:ownId/unpublish as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-CRS-PUB | POST /api/admin/lms/courses/:ownId/publish as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SEC-POST | POST /api/lms/courses/:ownId/sections as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-SEC-POST-FAC | POST /api/lms/courses/:ownId/sections as fac | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-SEC-PUT | PUT /api/lms/sections/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-SEC-LIST | GET /api/admin/lms/courses/:ownId/sections as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-SEC-POST | POST /api/admin/lms/courses/:ownId/sections as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-ADM-SEC-GET | GET /api/admin/lms/sections/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-SEC-PUT | PUT /api/admin/lms/sections/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LES-POST | POST /api/lms/sections/:ownId/lessons as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-LES-PUT | PUT /api/lms/lessons/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LES-CRED | POST /api/lms/lessons/:ownId/live-stream-credentials as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LES-LIVE | POST /api/lms/lessons/:ownId/live-status as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-LES-POST | POST /api/admin/lms/sections/:ownId/lessons as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-ADM-LES-GET | GET /api/admin/lms/lessons/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-LES-PUT | PUT /api/admin/lms/lessons/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-LES-CRED | POST /api/admin/lms/lessons/:ownId/live-stream-credentials as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-LES-LIVE | POST /api/admin/lms/lessons/:ownId/live-status as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PRG-GET | GET /api/lms/progress/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PRG-POST | POST /api/lms/progress as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ENR-CHECK | GET /api/lms/enrollments/check/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QZ-LIST | GET /api/lms/courses/:ownId/quizzes as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QZ-POST | POST /api/lms/courses/:ownId/quizzes as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-QZ-PUT | PUT /api/lms/quizzes/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QZ-PUT-FAC | PUT /api/lms/quizzes/:ownId as fac | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QU-LIST | GET /api/lms/quizzes/:ownId/questions as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QU-LIST-STU | GET /api/lms/quizzes/:ownId/questions as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QU-POST | POST /api/lms/quizzes/:ownId/questions as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QU-PUT | PUT /api/lms/questions/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AS-LIST | GET /api/lms/courses/:ownId/assignments as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AS-POST | POST /api/lms/courses/:ownId/assignments as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-AS-PUT | PUT /api/lms/assignments/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AS-SUBS | GET /api/lms/assignments/:ownId/submissions as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-MN-LIST | GET /api/lms/mains/tests?testSeriesId=:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-MN-SUBMIT | POST /api/lms/mains/tests/:ownId/submit as stu | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-MN-EVAL | PUT /api/lms/admin/mains-submissions/:ownId/evaluate as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ATT-STUDENT | GET /api/lms/admin/students/:ownId/attempts as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QUIZ-GET | GET /api/quizzes/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QUIZ-SUBMIT | POST /api/quizzes/:ownId/submit as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QUIZ-MINE | GET /api/quizzes/:ownId/my-attempts as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-GET | GET /api/exams/modules/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-QUIZ | GET /api/exams/modules/:ownId/quiz/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-SUBMIT | POST /api/exams/modules/:ownId/quiz/:ownId/submit as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-RESULTS | GET /api/exams/modules/:ownId/results as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-SCHED-POST | POST /api/exams/modules/:ownId/schedule as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-SCHED-GET | GET /api/exams/modules/:ownId/schedule as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-ATTEMPT | GET /api/exams/attempt/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-SESSIONS | GET /api/exams/modules/:ownId/sessions as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-EX-IMPORT | POST /api/exams/import-set as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LEX-GET | GET /api/lms/exams/modules/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LEX-QUIZ | GET /api/lms/exams/modules/:ownId/quiz/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LEX-SUBMIT | POST /api/lms/exams/modules/:ownId/quiz/:ownId/submit as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LEX-SCHED-GET | GET /api/lms/exams/modules/:ownId/schedule as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LEX-SCHED-POST | POST /api/lms/exams/modules/:ownId/schedule as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-LEX-RESULTS | GET /api/lms/exams/modules/:ownId/results as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QP-POST | POST /api/admin/exam-security/question-papers as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-QP-LIST | GET /api/admin/exam-security/question-papers/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QP-ACTIVATE | POST /api/admin/exam-security/question-papers/:ownId/activate as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SEB-POST | POST /api/admin/exam-security/seb-configs as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-SEB-GET | GET /api/admin/exam-security/seb-configs/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SEB-PUT | PUT /api/admin/exam-security/seb-configs/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SEB-DEL | DELETE /api/admin/exam-security/seb-configs/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LOG-ATT | GET /api/admin/exam-security/proctor-logs/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LOG-EXAM | GET /api/admin/exam-security/proctor-logs/exam/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LOG-VERIFY | GET /api/admin/exam-security/proctor-logs/:ownId/verify as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SES-ATT | GET /api/admin/exam-security/sessions/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SES-EXAM | GET /api/admin/exam-security/sessions/exam/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PR-INIT | POST /api/proctoring/initialize as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PR-START | POST /api/proctoring/start as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PR-CHAIN | GET /api/proctoring/verify-chain/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-USR-GET | GET /api/admin/users/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-USR-ENR | GET /api/admin/users/:ownId/enrollments as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-USR-PUT | PUT /api/admin/users/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-USR-STATUS | PUT /api/auth/users/:ownId/status as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-USR-ROLE | PUT /api/auth/users/:ownId/role as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PLAN-USER (ST-03) | PUT /api/plans/admin/users/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CRS-ENR | GET /api/admin/courses/:ownId/enrollments as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ENR-ADM | POST /api/admin/enrollments as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-ENR-ADM-DEL | DELETE /api/admin/enrollments as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PAY-GET | GET /api/payments/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-PAY-ORDER | POST /api/payments/create-order as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-FAC-GET | GET /api/faculties/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-FAC-PUT | PUT /api/faculties/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-FAC-DEL | DELETE /api/faculties/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CHAT-GET | GET /api/chats/:ownId/messages as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CHAT-POST | POST /api/chats/:ownId/messages as stu | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-CHAT-ADMIN | GET /api/chats/:ownId/messages as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-FRM-LIST | GET /api/forums/:ownId/threads as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-FRM-POST | POST /api/forums/:ownId/threads as stu | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-GB-GET | GET /api/gradebook/courses/:ownId as fac | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LC-LIST | GET /api/lms/live-classes/live-classes?courseId=:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LC-GET | GET /api/lms/live-classes/live-classes/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LC-REG | POST /api/lms/live-classes/live-classes/:ownId/register as stu | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-LC-ATTENDEES | GET /api/lms/live-classes/live-classes/:ownId/attendees as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-FORM-GET | GET /api/admissions/forms/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-FORM-PUT | PUT /api/admissions/forms/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-REVIEW | PUT /api/admissions/admin/forms/:ownId/review as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-STATS | GET /api/admissions/admin/stats/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CTR-LIST | GET /api/admissions/admin/centers/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CTR-PUT | PUT /api/admissions/admin/centers/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CTR-POST | POST /api/admissions/admin/centers as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-AD-SH-LIST | GET /api/admissions/admin/shifts/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-SH-POST | POST /api/admissions/admin/shifts as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-AD-CARD-GEN | POST /api/admissions/admin/admit-cards/generate as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CARD-STATS | GET /api/admissions/admin/admit-cards/center-stats?examId=:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-ALLOT-PREVIEW | GET /api/admissions/admin/centers/auto-allot/preview?examId=:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CARD-DL | POST /api/admissions/admit-card/download as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CHECKIN | POST /api/admissions/attendance/checkin as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-ATTEND | GET /api/admissions/attendance/shift/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-ONL-LIST | GET /api/admissions/admin/online/sessions?examShiftId=:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-ONL-TERM | POST /api/admissions/admin/online/sessions/:ownId/terminate as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-HEART | POST /api/admissions/online/session/heartbeat as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-EVAL | POST /api/admissions/admin/results/evaluate/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-PUBLISH | POST /api/admissions/admin/results/publish as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-RND-LIST | GET /api/admissions/admin/counseling/rounds/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-RND-POST | POST /api/admissions/admin/counseling/rounds as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-AD-RND-STU | GET /api/admissions/counseling/rounds/:ownId as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CHOICE | POST /api/admissions/counseling/choices as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-ACCEPT | POST /api/admissions/counseling/allotment/accept as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-SEAT-POST | POST /api/admissions/admin/seat-matrix as admin | 2xx, nothing from the other org | 201 | via API | **PASS** (x2) |
| O-AD-SEAT-GET | GET /api/admissions/admin/seat-matrix/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-SEAT-STATS | GET /api/admissions/admin/counseling/seat-stats/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-SEAT-RUN | POST /api/admissions/admin/seat-allotments/run as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-DOC-GET | GET /api/admissions/admin/documents/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-DOC-PUT | PUT /api/admissions/admin/documents/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-BULK | POST /api/admissions/admin/bulk-import/forms as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AD-CARD-ME | GET /api/lms/student/admit-card/me as stu | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-STUDENTS | GET /api/invigilator/students/:ownId?shiftId=:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-STUDENTS-INV | GET /api/invigilator/students/:ownId?shiftId=:ownId as inv | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-CHECKIN | POST /api/invigilator/checkin/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-VIOL | GET /api/invigilator/violations/:ownId?shiftId=:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-VIOL-SES | GET /api/invigilator/violations/session/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-EXPORT | GET /api/invigilator/export/:ownId?shiftId=:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-BROADCAST | POST /api/invigilator/broadcast as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-CONTROL | POST /api/invigilator/control as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-DISCONNECT | POST /api/invigilator/disconnect/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IV-FORCE | POST /api/invigilator/force-submit/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IA-PUT | PUT /api/admin/invigilators/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IA-POST | POST /api/admin/invigilators as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-IA-DEL | DELETE /api/admin/invigilators/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QU-DEL | DELETE /api/lms/questions/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-QZ-DEL | DELETE /api/lms/quizzes/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AS-DEL | DELETE /api/lms/assignments/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LES-DEL | DELETE /api/lms/lessons/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-LES-DEL | DELETE /api/admin/lms/lessons/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-SEC-DEL | DELETE /api/lms/sections/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-SEC-DEL | DELETE /api/admin/lms/sections/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-LC-DEL | DELETE /api/lms/live-classes/live-classes/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-CRS-DEL | DELETE /api/lms/courses/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-ADM-CRS-DEL | DELETE /api/admin/lms/courses/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-USR-DEL | DELETE /api/admin/users/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |
| O-AUTH-USR-DEL | DELETE /api/auth/users/:ownId as admin | 2xx, nothing from the other org | 200 | via API | **PASS** (x2) |

## 5. Update 2026-12-17: migrations
Migrations 002, 003, 004 and 006 were corrected and 011 (live classes) was added. Ids are text, as in `schema.prisma`, and every file can run again on each start. The earlier tests used converted copies of these files; this run uses the real ones.

**Main suite on the migrated schema:** 1078 checks: 1074 PASS, 2 FAIL, 2 NOT RUN. The failures are R-ORGADM-04 in both directions: a parallel edit replaced `PUT /api/admin/website` with `/website/draft` and `/website/publish`, so the old path answers 404. The new routes were checked by hand: 403 for an organization admin. NOT RUN: certificates (route not mounted).

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| MIG-01 | All files on a new database | No error | No error | 61 tables after server start | **PASS** |
| MIG-02 | All files again | No error, nothing added | Same | Relations, triggers, constraints and settings counts equal | **PASS** |
| MIG-03 | Again with another session time zone | No error | No error | Counts equal | **PASS** |
| MIG-04 | Database with the old empty `online_exam_sessions` placeholder | Replaced | Replaced | `session_token` column exists | **PASS** |
| MIG-05 | Placeholder that holds a row | Row kept | Kept in `online_exam_sessions_legacy` | Row found | **PASS** |
| MIG-06 | Server restart with data | Nothing lost | Ready | 290 rows before and after | **PASS** |
| MIG-07 | Audit log: equal timestamps, 12 writes at once | Chain valid | Valid | `verify_proctor_audit_chain` | **PASS** |
| MIG-08 | Audit log: one row changed, one removed | Both reported | Reported | Same function | **PASS** |
| MIG-09 | Local `twelve_edu` database | Tables added, data kept | Added | Users 3, courses 2, sections 2, lessons 2, quizzes 1, as before; settings 21 to 35 | **PASS** |
| VAL-01 to VAL-13 | Live class: create, list, register, capacity, join times, update, delete, other organization refused | As designed | As designed | Registrations and sessions removed with the class | **PASS** |
| VAL-14 | Invigilator employee id and phone saved | Saved | Saved | Read back through the API | **PASS** |
| VAL-15 | Audit chain for the events logged by the API | Valid | Valid | 14 events | **PASS** |

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| X-LC-LIST | GET /api/lms/live-classes/live-classes?courseId=:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-GET | GET /api/lms/live-classes/live-classes/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-REG | POST /api/lms/live-classes/live-classes/:otherOrgId/register as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-POST | POST /api/lms/live-classes/live-classes as fac | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-PUT | PUT /api/lms/live-classes/live-classes/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-JOIN | POST /api/lms/live-classes/live-classes/:otherOrgId/join as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-SESSION | GET /api/lms/live-classes/live-classes/:otherOrgId/session as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-LEAVE | POST /api/lms/live-classes/live-classes/:otherOrgId/leave as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-UNREG | POST /api/lms/live-classes/live-classes/:otherOrgId/unregister as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-ATTENDEES | GET /api/lms/live-classes/live-classes/:otherOrgId/attendees as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IA-PUT | PUT /api/admin/invigilators/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IA-POST | POST /api/admin/invigilators as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-IA-DEL | DELETE /api/admin/invigilators/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-LC-DEL | DELETE /api/lms/live-classes/live-classes/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| O-PRG-GET | GET /api/lms/progress/:ownId as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-PRG-POST | POST /api/lms/progress as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LOG-ATT | GET /api/admin/exam-security/proctor-logs/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LOG-EXAM | GET /api/admin/exam-security/proctor-logs/exam/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LOG-VERIFY | GET /api/admin/exam-security/proctor-logs/:ownId/verify as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-PR-INIT | POST /api/proctoring/initialize as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-PR-START | POST /api/proctoring/start as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-PR-CHAIN | GET /api/proctoring/verify-chain/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-LIST | GET /api/lms/live-classes/live-classes?courseId=:ownId as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-GET | GET /api/lms/live-classes/live-classes/:ownId as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-REG | POST /api/lms/live-classes/live-classes/:ownId/register as stu | 2xx, nothing from the other org | 201  | via API | **PASS** (x2) |
| O-LC-POST | POST /api/lms/live-classes/live-classes as fac | 2xx, nothing from the other org | 201  | via API | **PASS** (x2) |
| O-LC-PUT | PUT /api/lms/live-classes/live-classes/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-JOIN | POST /api/lms/live-classes/live-classes/:ownId/join as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-SESSION | GET /api/lms/live-classes/live-classes/:ownId/session as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-LEAVE | POST /api/lms/live-classes/live-classes/:ownId/leave as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-UNREG | POST /api/lms/live-classes/live-classes/:ownId/unregister as stu | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-ATTENDEES | GET /api/lms/live-classes/live-classes/:ownId/attendees as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-IA-PUT | PUT /api/admin/invigilators/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-IA-POST | POST /api/admin/invigilators as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-IA-DEL | DELETE /api/admin/invigilators/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |
| O-LC-DEL | DELETE /api/lms/live-classes/live-classes/:ownId as admin | 2xx, nothing from the other org | 200  | via API | **PASS** (x2) |

**SQL check.** 386 fixed queries in the backend were prepared against the new schema (37 that are built at runtime were not). Remaining problems:
- `/api/lms/student/exam/*`: rewritten and tested in section 6.
- `routes/admin.ts`, saving a website draft: PostgreSQL rejects the query (`inconsistent types deduced for parameter $1`). This is new code from the parallel edit.
- `resolveAllErrors` without a source fails (wrong parameter number).
- `student_stats` and `course_analytics` do not exist; nothing calls the functions that use them.

**Build.** The backend build passes on 2026-12-17. During the test run it had three type errors in `services/websiteCms.ts`, a file then being changed by the parallel edit and since corrected; the tests ran on the compiled output from that moment.

## 6. Update 2026-12-17: live-class addresses and admission exam

**Main suite:** 1078 checks: 1076 PASS, 0 FAIL, 2 NOT RUN (certificates, route not mounted). Live classes were called at `/api/lms/live-classes`, the address the website uses. R-ORGADM-04 now checks `PUT /api/admin/website/draft`. `AD-EVAL` now marks an ended session, because a running exam can no longer be marked.

**New checks:** 49 of 49 PASS, over HTTP with database assertions on a disposable database.

| Test ID | Scenario and expected result | Expected response | Actual response | Database assertion | Result |
|---|---|---|---|---|---|
| LCW-01 | Upcoming list works and hides the meeting link | As described | As described | n/a | **PASS** |
| LCW-02 | Old doubled address still answers | As described | As described | n/a | **PASS** |
| LCW-03 | My registrations (was read as a class id) | As described | As described | n/a | **PASS** |
| LCW-04 | Attendee list is filled | As described | As described | n/a | **PASS** |
| LCW-05 | Cannot join after unregistering | As described | As described | n/a | **PASS** |
| LCW-06 | Can register again | As described | As described | one REGISTERED and one UNREGISTERED row | **PASS** |
| LCW-07 | Join gives a valid link and the password | As described | As described | n/a | **PASS** |
| LCW-08 | Other organization refused | As described | As described | n/a | **PASS** |
| AEX-01 | Student gets an exam session and token | As described | As described | n/a | **PASS** |
| AEX-02 | Token check without login refused | As described | As described | n/a | **PASS** |
| AEX-03 | Device check without login refused | As described | As described | n/a | **PASS** |
| AEX-04 | Own token accepted, times in Indian time | As described | As described | n/a | **PASS** |
| AEX-05 | Classmate's token refused | As described | As described | n/a | **PASS** |
| AEX-06 | Other organization cannot use the token | As described | As described | session still NOT_STARTED | **PASS** |
| AEX-07 | Unknown token refused | As described | As described | n/a | **PASS** |
| AEX-08 | Before the shift: checks allowed, start refused on both routes | As described | As described | session still NOT_STARTED | **PASS** |
| AEX-09 | After the shift: start refused | As described | As described | n/a | **PASS** |
| AEX-10 | Device registered | As described | As described | browser_fingerprint stored | **PASS** |
| AEX-11 | Cannot save before starting | As described | As described | n/a | **PASS** |
| AEX-12 | Two starts at once give one start time and 60 minutes | As described | As described | IN_PROGRESS, end = start + 60 min | **PASS** |
| AEX-13 | Paper has all questions and no answer key | As described | As described | n/a | **PASS** |
| AEX-14 | Different device after the start is recorded | As described | As described | device_changed audit row | **PASS** |
| AEX-15 | Saving twice keeps one row per question; cleared answers are cleared | As described | As described | 4 rows, latest values | **PASS** |
| AEX-16 | Reload resumes answers, position and end time | As described | As described | n/a | **PASS** |
| AEX-17 | Foreign question, two MCQ choices and malformed body refused | As described | As described | answers unchanged | **PASS** |
| AEX-18 | Save, submit, events, result refused for a classmate | As described | As described | session unchanged | **PASS** |
| AEX-18 | Save, submit, events, result refused for a other organization | As described | As described | session unchanged | **PASS** |
| AEX-19 | No score while the exam is running | As described | As described | n/a | **PASS** |
| AEX-20 | Admin cannot mark a running exam | As described | As described | no result row | **PASS** |
| AEX-21 | Invigilator list works and shows the question number | As described | As described | n/a | **PASS** |
| AEX-22 | Submit marks the paper: 4-1+4+3 = 10 of 15 | As described | As described | score 10/15, 3 right, 1 wrong | **PASS** |
| AEX-23 | Nothing can be changed after submission | As described | As described | answers and score unchanged | **PASS** |
| AEX-24 | Cannot start again after submitting | As described | As described | n/a | **PASS** |
| AEX-25 | Immediate results off: score hidden until published | As described | As described | n/a | **PASS** |
| AEX-26 | After time is up only saved answers count | As described | As described | AUTO_SUBMITTED, score 4 | **PASS** |
| AEX-27 | Third violation submits the exam; a camera failure does not count | As described | As described | AUTO_SUBMITTED, counters 2 and 1, result stored | **PASS** |
| AEX-28 | Audit log chain is intact | As described | As described | 6 rows, 0 invalid | **PASS** |
| AEX-29 | Unknown event type refused | As described | As described | n/a | **PASS** |
| AEX-30 | Exam ended by staff cannot continue | As described | As described | n/a | **PASS** |
| AEX-31 | Other organization cannot publish | As described | As described | published_at empty | **PASS** |
| AEX-32 | Publishing also marks forced and abandoned exams | As described | As described | 5 results, scores 3 and -1, published_at set | **PASS** |
| AEX-33 | Student sees the published score | As described | As described | n/a | **PASS** |
| AEX-34 | Results list shows it | As described | As described | n/a | **PASS** |
| AEX-35 | Marking again keeps it published and records who did it | As described | As described | FINAL, evaluated_by = admin | **PASS** |
| AEX-36 | Older admissions routes: one row per question, marked, result shown | As described | As described | 1 answer row, score 4 | **PASS** |
| AEX-37 | Unconfirmed application cannot start | As described | As described | n/a | **PASS** |
| AEX-38 | New starts stop when exams are paused | As described | As described | n/a | **PASS** |
| AEX-39 | A paper with a missing answer key cannot be started | As described | As described | session still NOT_STARTED | **PASS** |
| AEX-40 | 40 students starting at once all succeed (794 ms) | As described | As described | n/a | **PASS** |

**In the browser**, on a temporary copy of the website:

| Test ID | Scenario | Actual | Result |
|---|---|---|---|
| WEB-01 | Admit card, "Go to Online Exam", system check | Opened; start blocked because the test browser has no camera | **PASS** |
| WEB-02 | Camera rule off: start, answer 4 questions, autosave, reload | Answers, position, violations and end time kept | **PASS** |
| WEB-03 | Submit, result page, results list | 15 / 15 shown | **PASS** |
| WEB-04 | Time runs out | Submitted by itself, 4 / 15 | **PASS** |
| WEB-05 | Three violations | Submitted by itself, 4 / 15 | **PASS** |
| WEB-06 | Exam with a working camera | The test browser blocks cameras | **NOT RUN** |

## 7. Update 2026-12-17: student live classes page

The main suite was rerun with the same result: 1078 checks, 1076 PASS, 0 FAIL, 2 NOT RUN. The checks in section 6 passed again.

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| LCP-01 | `GET /api/lms/live-classes/upcoming` during a class | Running class listed with course name and registration | As expected | n/a | **PASS** |
| LCP-02 | Same list, finished class and class limited to other students | Both left out | As expected | n/a | **PASS** |
| LCP-03 | Same list, other organization | No class of another organization, no meeting link or password | As expected | No listed class belongs to another organization | **PASS** |
| WEB-07 | Page: register, unregister, register again | Buttons follow the registration | As expected | n/a | **PASS** |
| WEB-08 | Page: join a running class | Meeting link and password shown only after joining | As expected | n/a | **PASS** |
| WEB-09 | Page: register for a full class | Message, still not registered | "Live class is at full capacity." | n/a | **PASS** |
| WEB-10 | Page left open when a class starts | Join button appears without a reload | As expected | n/a | **PASS** |
| WEB-11 | Page: class ends while open, empty list, phone size | Class leaves the list; message shown; layout fits | Browser was closed before this check | n/a | **NOT RUN** |

## 8. Update 2026-12-17: scheduling live classes

The main suite was rerun: 1078 checks, 1076 PASS, 0 FAIL, 2 NOT RUN. The 52 live-class and exam checks passed again.

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| LCS-01 | Teacher saves a draft in their own course | As described | As described | row stored unpublished | **PASS** |
| LCS-02 | Admin list has drafts, names and counts, own organization only | As described | As described | no listed class belongs to another organization | **PASS** |
| LCS-03 | Other organization does not see the draft | As described | As described | n/a | **PASS** |
| LCS-04 | Students and visitors asking for drafts get neither drafts nor links | As described | As described | n/a | **PASS** |
| LCS-05 | Draft not in the student list | As described | As described | n/a | **PASS** |
| LCS-06 | Editing one field keeps the rest (class was unpublished, limit reset to 500) | As described | As described | only title and updated_at changed | **PASS** |
| LCS-07 | Password and description can be cleared | As described | As described | password null, link kept | **PASS** |
| LCS-08 | End before start refused on create and edit | As described | As described | times unchanged | **PASS** |
| LCS-09 | Only http and https links accepted | As described | As described | n/a | **PASS** |
| LCS-10 | Teacher cannot schedule in a colleague's course | As described | As described | n/a | **PASS** |
| LCS-11 | Teacher cannot edit, delete or see students of a colleague's class | As described | As described | row unchanged | **PASS** |
| LCS-12 | Colleague's class is not in the teacher's list | As described | As described | n/a | **PASS** |
| LCS-13 | Teacher of the course manages a class the admin scheduled | As described | As described | title updated | **PASS** |
| LCS-14 | Teacher set by the admin can manage the class | As described | As described | title updated | **PASS** |
| LCS-15 | Student cannot create, edit or delete | As described | As described | n/a | **PASS** |
| LCS-16 | Other organization refused, and its users cannot be set as teacher | As described | As described | row unchanged | **PASS** |
| LCS-17 | Teacher deletes their own draft | As described | As described | row removed | **PASS** |
| WEB-12 | Admin page: required fields, past time, create, edit, class past midnight, student list | Errors shown; class saved with the chosen time | As expected | n/a | **PASS** |
| WEB-13 | Teacher page: opened from the dashboard, only own courses offered, save draft, publish, delete with confirmation | As described | As expected | n/a | **PASS** |
| WEB-14 | Student sees both published classes; page at 375 px width | Listed; nothing cut off | As expected | n/a | **PASS** |
| WEB-15 | Student opens the teacher page | Sent to the login page | As expected | n/a | **PASS** |
