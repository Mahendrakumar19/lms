# Final Implementation Status

**Date:** 2026-12-16. Nothing has been committed; all changes are in the working tree.

## 1. Phases
| Phase | Status | Evidence |
|---|---|---|
| M1-2A Courses, sections, lessons | **Complete** | X-CRS, X-SEC, X-LES, X-ADM-*, repeated with UUID ids. The first M1-2A test ids were not UUIDs, so those results were not conclusive |
| M1-2B Admin users and faculty | **Complete** | X-USR, X-FAC, PL-04 to PL-07, USR-01 to USR-06 |
| M1-2C Payments and enrollments | **Complete in code**, real Razorpay not proven | 136-check suite, WH-10 to WH-15, RF-01 to RF-07, ES-01, ES-02 |
| M1-2D Exams, question bank, results | **Complete** | X-EX, X-LEX, X-QU, X-QZ, N-01 to N-05, K-01 to K-11, ST-09 |
| M1-2E | **Not defined** | No document, code or commit describes it. Nothing was invented |
| M1-2F | **Not defined** | Same |
| Remaining modules (plans, chats, forums, gradebook, uploads, live classes, proctoring, invigilators, admissions, audit, settings, sockets) | **Isolation complete**, under the global tenant rules | See the regression report. Tables for admissions, proctoring, invigilators and live classes were added on 2026-12-17 |

## 2. Parallel work in the same folder
While this work ran, another editor changed the same working tree. Those changes were kept and are covered by the final test run: captured-payment checks, refunds, free-course enrollment, cancelled instead of deleted enrollments, plan activation rules, organization setup, quiz visibility, and the readiness check.

The certificate routes are mounted and covered by the local issuance, cross-tenant denial, verification, and revocation checks. The learner page and printable QR verification are built. See [SaaS beta readiness](SAAS_BETA_READINESS.md) for the current roadmap and release gates, including the remaining Redis and email checks.

## 3. Database
- `007_exam_runtime_tables.sql` adds `quiz_attempts`, `exam_schedules`, `chat_messages`, `questions.negative_marks` and lookup indexes. It only adds, and running it twice is safe. The running dev server has already applied it to the local `twelve_edu` database.
- `schema.prisma`: `faculty.organization_id` and `questions.negative_marks` added. The Prisma file was validated when they were added.

## 4. Bugs fixed along the way
- Question import (`/exams/import-set`) always failed.
- Invigilator screens and admit card download used `admission_forms.user_id`, which does not exist.
- Invigilator force-submit and disconnect wrote to missing columns.
- Center allotment failed in the compiled build because its script was not copied.
- Assignments and submissions could not be saved (`updated_at`).

## 5. Changed behaviour
- `npm start` no longer changes the database. For a new environment, run `npm run db:bootstrap` first.
- In production, the server does not start without `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- In production, the first admin is created only when `SEED_ADMIN_PASSWORD` is set.
- `GET /api/exams/modules` no longer lists ordinary courses (ST-09).
- Institutes, programs and plan definitions can be changed only by a platform admin.

## 6. Builds
| Build | Result |
|---|---|
| `npm --prefix backend run build` | exit code 0 |
| `npm --prefix frontend run build` | exit code 0, type check included |

## 7. Update 2026-12-17: migrations
- 002, 003, 004_fixed2 and 006 corrected; 011 adds live classes, registrations and attendance. The unused `proctor_events` table was dropped from 004 because its definition was invalid.
- Live classes could not be created (wrong number of values in the query) or shown (field names did not match). Both fixed in `dbPostgres.ts`.
- Saving an invigilator failed because `users.employee_id` and `users.phone` did not exist. `employee_id` was added; phone is saved to the existing `mobile` column.
- The backend build passes.

## 8. Update 2026-12-17: live classes and admission exam

- Live classes answer at `/api/lms/live-classes`. Also fixed: the upcoming list was always empty, "my registrations" and the attendee list did not work, and a student who unregistered could still join but not register again.
- Admission exam: new `services/admissionExam.ts` and `routes/studentExam.ts` replace two broken copies of the same helpers in `dbPostgres.ts`. The older `/api/admissions/online/session/*` routes follow the same start and marking rules.
- Marking never stored a result before (it saved `system` as a user id). It now covers the whole paper with negative marks, and publishing also marks exams that were abandoned or force-submitted.
- Website: the exam, system check and results pages were repaired, a result page was added, and the admit card page opens the exam. The results page showed made-up sample scores; it now shows real ones.
- Changed behaviour: an exam can only be started during its shift, and a running exam cannot be marked by an admin.
- New page `/student/live-classes`, linked in the student menu: register, unregister and join. The upcoming list used to drop a class the moment it started, so it could never be joined; it now stays until the class ends.
- New pages `/admin/live-classes` and `/faculty/live-classes`: schedule, edit and delete classes, save drafts, see registered students. Admins manage every class of their organization; teachers those of their own courses and those they teach or created.
- Fixed on the server: editing any field of a class unpublished it and reset its student limit; a class could end before it started; drafts were hidden from staff as well. Teachers can no longer schedule classes in a colleague's course.
- Open: teachers cannot use "Upload New Course" or "Manage Content" on their dashboard, because both lead to admin-only addresses, and no page sets the teacher of a course.
