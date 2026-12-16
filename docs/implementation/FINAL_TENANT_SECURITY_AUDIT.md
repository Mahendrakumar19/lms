# Final Tenant Security Audit

**Date:** 2026-12-16
**Conclusion:** no cross-organization read or write was found in the 530 isolation checks, in both directions. Items in section 4 remain open. Evidence: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).

## 1. How isolation works now
- **Who the caller is.** `middleware/auth.ts` reads role, organization and active state from the `users` table on every request. Claims in the token are not used for access. A missing user gets 401, a suspended user 403, and a database failure 503. An expired or invalid token is refused, also on public routes.
- **Which organization.** Only `orgOf(req)` in `services/tenant.ts`. Values in the body, query or headers are ignored.
- **Who owns a record.** Most tables have no organization column, so `inOrg(...)` joins up to the course or user that the record belongs to. Another organization's record gives 403; a missing one gives 404.
- **Lists.** Filtered in SQL. Reading unpublished courses without an organization is an error in code.
- **Platform admin and organization admin.** `requireSuperAdmin` guards platform settings, feature toggles, error logs, health, cache, website content, plan definitions, database export, shared institutes and programs, and global SEB configs.
- **Sockets.** The same database check at connect. Rooms carry the organization; joining an attempt, exam or course room checks ownership.

## 2. Holes closed
| Area | Before |
|---|---|
| Admin courses, sections, lessons, live streams | An admin could read, edit, publish and delete another organization's records |
| Quizzes, questions, assignments, submissions, attempts | No organization check; several routes had no login check; answer keys were sent to students |
| Admissions, centers, shifts, admit cards, results, counselling | No organization check. The seat allotment job mixed the results of all organizations |
| Invigilators, proctoring, exam security | No organization check on centers, sessions, logs or configs |
| Plans | A student could get the ADMIN role by choosing a plan. An admin could change users of other organizations |
| Database export | Every admin could export all organizations, including sessions and login codes |
| Uploads | No login needed; predictable file names |
| Sockets | Any user could join any exam, attempt or chat room |
| Role changes | Answered 200 but were not saved |
| Master key | A hard-coded fallback key worked when the variable was not set |
| Production start | Created an admin with a published password; printed SMS codes in the log |
| `npm start` | Ran `prisma db push --accept-data-loss`, which can delete columns and tables |

## 3. Faculty pages without a login
`GET /api/faculties` shows only `default-org` to visitors who are not logged in. This is intended: that organization is the public site. A signed-in user always gets their own organization, an invalid token gets 401, and a faculty member of another organization gets 403 (PB-01, PB-02, T-*).

## 4. Open risks
| # | Severity | Risk | What to do |
|---|---|---|---|
| 1 | **Critical** | `ADMIN_MASTER_KEY` in the local `.env` equals the default that was published in the source code and is still in git history. It gives full platform access without a login. | Generate a new key, or remove the variable. Check every deployed environment. |
| 2 | **Critical** | An environment started before this change has `admin@twelveedu.com`, `faculty@twelveedu.com` and `student@twelveedu.com` with published passwords. New production starts no longer create them. | Change or delete these accounts in every environment. |
| 3 | Closed 2026-12-17 | Admissions, exam centers, invigilator, proctoring and live-class tables were missing. | Migrations fixed and applied; see section 5 of [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md). |
| 4 | High | Admins of `default-org` count as platform admins, for compatibility. | Create a `super_admin` user, then set `PLATFORM_ADMIN_STRICT=true`. |
| 5 | High | Real payments are unproven: Razorpay rejects the configured keys, and `RAZORPAY_WEBHOOK_SECRET` is not set, so webhooks answer 503. | Set working keys and the secret, then test one payment and one refund. |
| 6 | Medium | Uploaded files are served without a login. Names are now unguessable, and HTML, SVG and script files are refused. | Move private documents to signed links. |
| 7 | Medium | `/api/lms/streaming/on-publish` and `on-unpublish` accept calls without authentication. They change no data today. | Add a shared secret before giving them an effect. |
| 8 | Medium | A user can change their own email through `PUT /api/auth/profile` without confirming it. Admission forms are matched by email. | Confirm the new address with a code first. |
| 9 | Medium | Rate limits trust `X-Forwarded-For` from one proxy. If the API is reachable directly, a caller can avoid the per-address limits. | Expose the API only behind the proxy. |
| 10 | Medium | The anonymous course list shows published courses of every organization. Drafts are hidden. | Decide whether the public catalogue should be per organization. |
| 11 | Medium | SMS codes cannot be delivered: no provider is connected. The API still answers that the code was sent. | Connect a provider or hide mobile login. |
| 12 | Closed 2026-12-17 | Live-class routes were mounted under a doubled path, so the website's calls missed them. | Served at `/api/lms/live-classes`; the old path still answers. Students use them on `/student/live-classes`. |
| 13 | Low | SEB config names are unique across all organizations, so a name used by one is refused for another. | Make the name unique per organization. |
| 14 | Low | `GET /api/lms/exams/student/modules` compares status with lowercase `active`, so it returns nothing. | Correct the value. |
| 15 | Closed 2026-12-17 | The admission exam for students could not work, and three of its routes needed no login. | Rewritten in `services/admissionExam.ts`: own session only, end time set by the server, answer key never sent. See section 6 of [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md). |
