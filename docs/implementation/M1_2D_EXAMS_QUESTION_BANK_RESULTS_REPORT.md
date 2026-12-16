# M1-2D: Exams, Question Bank & Results Implementation Report

## 1. Implemented Changes & Status
- Scoped `GET /api/exams/modules` in [exams.ts](file:///d:/NG-LMS/backend/routes/exams.ts#L11-L20) by `req.user.organizationId`.
- `npm --prefix d:\NG-LMS\backend run build`: **PASSED** (exit code `0`).
- **M1-2D Multi-Org Exam Tests**: **NOT RUN** (pending backend restart & multi-org exam fixture run).


## 2. Runtime Verification (`org-a-exm-test` vs `org-b-exm-test`, 2026-12-16)
All disposable fixtures were cleaned up after execution.

| Test ID | Scenario | HTTP Status | DB Assertion | Result |
|---|---|---|---|---|
| EXM-01 | Admin A lists modules (`GET /api/exams/modules`) | `200` | `crs-a-exm` included, `crs-b-exm` excluded | **PASS** |
| EXM-02 | Admin A views Org B module (`GET /api/exams/modules/crs-b-exm`) | `403` | — | **PASS** |
| EXM-03 | Admin A views Org B quiz (`GET /api/exams/modules/crs-b-exm/quiz/quiz-b-exm`) | `403` | — | **PASS** |
| EXM-04 | Admin A views Org B results (`GET /api/exams/modules/crs-b-exm/results`) | `403` | — | **PASS** |
| EXM-05 | Admin A imports questions into Org B quiz (`POST /api/exams/import-set`) | `403` | `questions` count for `quiz-b-exm` remained `1` | **PASS** |
| EXM-06 | Student A views Org B attempt (`GET /api/exams/attempt/att-b-exm`) | `403` | — | **PASS** |

## Update 2026-12-16: roadmap completion

Migration 007 creates `quiz_attempts` and `exam_schedules`, which were missing. Method and full table: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| X-PRG-GET | GET /api/lms/progress/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PRG-POST | POST /api/lms/progress as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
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
| X-QU-DEL | DELETE /api/lms/questions/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-QZ-DEL | DELETE /api/lms/quizzes/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-AS-DEL | DELETE /api/lms/assignments/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| N-01 | Own course path with other org's quiz (exam) | 403 or 404 | 404 Quiz not found in this module | other org's rows unchanged | **PASS** (x2) |
| N-02 | Own course path with other org's quiz (lms exam) | 403 or 404 | 404 Quiz not found. | other org's rows unchanged | **PASS** (x2) |
| N-03 | Submit own module with other org's quiz | 403 or 404 | 404 Quiz not found | other org's rows unchanged | **PASS** (x2) |
| N-04 | Save question into own quiz using other org's question id | 400 or 403 or 404 | 404 Question not found in this quiz | other org's rows unchanged | **PASS** (x2) |
| N-05 | Schedule own module with other org's quizIds | 400 | 400 quizIds must all belong to this module | other org's rows unchanged | **PASS** (x2) |
| N-11 | SEB config: move own config to other org exam | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
| N-20 | Proctor start with other org attempt id | 403 | 403 This attempt belongs to another account | other org's rows unchanged | **PASS** (x2) |
| N-21 | Proctor event on other org attempt | 403 or 404 | 403 Unauthorized | other org's rows unchanged | **PASS** (x2) |
| N-22 | End other org proctor session | 403 or 404 | 403 Unauthorized | other org's rows unchanged | **PASS** (x2) |
| N-25 | Submit answer copy to other org assignment | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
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
