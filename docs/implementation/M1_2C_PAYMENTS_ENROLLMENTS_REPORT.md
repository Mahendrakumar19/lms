# M1-2C: Payments & Enrollments Implementation Report

**Date:** 2026-12-15
**Build:** `npm --prefix d:\NG-LMS\backend run build` - exit code `0`
**Checks:** 128/128 PASS. Items NOT RUN are in section 4; open findings are in section 5.

## 1. State found before the change
- `POST /api/payments/webhook` did not exist, although the M1-2C audit describes it. There was no existing signature check to preserve, so it was built.
- `GET /api/payments/admin/all`, `POST /api/lms/admin/enrollments` and `DELETE /api/lms/admin/enrollments` had no authentication.
- `payments.updated_at` and `enrollments.updated_at` are `NOT NULL` without a default, and both INSERTs omitted them, so creating either record failed. Both tables were empty.
- Orders were not stored at checkout, so a callback could not be mapped to a buyer, course or organization.
- In `lms.ts`, `verifyCourseOwnership` let any admin through before comparing organizations. Deleting a course cascades to its payments and enrollments.

## 2. Changes
- **`dbPostgres.ts`**: payment and enrollment helpers filter by organization in SQL. Inserts write nothing unless the user and course both belong to that organization. `razorpay_signature` is no longer returned. INSERTs set `updated_at`. New `settlePayment` locks the stored order row, checks it, marks it paid and enrolls in one transaction.
- **`services/tenant.ts`** (new): organization comes only from `req.user`; shared course and user checks.
- **`routes/payments.ts`**: orders are stored with buyer, course and organization. `/verify` checks tenant, owner and course before changing anything. `/admin/all` requires an admin. Added `GET /:id` and `POST /webhook`.
- **`services/razorpayWebhook.ts`** (new) and **`server.ts`**: HMAC check over the raw body; event handling.
- **`routes/lms.ts`, `routes/admin.ts`**: tenant checks on all enrollment list, detail, create and delete routes; organization check now precedes the admin shortcut; dashboard stats are per organization.
- **`routes/admissions.ts`**: the fee payment must be the one on the form, in the caller's organization, and the caller must be its payer or staff.
- **`routes/exams.ts`, `routes/gradebook.ts`, `routes/lms_live_classes.ts`**: pass the organization to the scoped helpers only.

- **`routes/auth.ts`** (follow-up fix): `/api/auth/users` list, status, role and delete require an admin and are limited to that admin's organization. Before the fix, probes showed anyone could list all users and delete one without a login.
- **`/verify`** (follow-up fix): a valid Razorpay signature is always required, including for `order_fallback_` orders. Before the fix, a probe without a signature marked an order paid.

Behaviour changes: the simulated purchase on the course page (`pay_sim_...`, no signature) is now refused with `400` until real Razorpay checkout is connected; `/verify` with a course now needs an order created by the same user; an order created with a caller-chosen amount cannot unlock a course; `DELETE /api/admin/enrollments` returns `404` when nothing matches.

### Webhook
- No `RAZORPAY_WEBHOOK_SECRET`: `503`, nothing processed. Missing or wrong signature: `400`.
- Handles `payment.captured`, `order.paid`, `payment.failed`. Other events, including refunds, are acknowledged and ignored.
- The payment is found by stored order ID; amount, currency and organization must match. IDs in event notes are ignored.

## 3. Runtime results
HTTP against `http://localhost:5000` plus PostgreSQL assertions, using disposable organizations A and B. `(x2)` means run as A against B and B against A (or once per organization). The test script was not added to the repository.

### Payments
| ID | Scenario | Actual | Result |
|---|---|---|---|
| PAY-01 | Admin list has own, excludes other org, no signature | 200 | **PASS** (x2) |
| PAY-02 | Forged org in query ignored | 200 | **PASS** (x2) |
| PAY-03 | Admin detail of other-org payment | 403 | **PASS** (x2) |
| PAY-04 | Admin detail of own-org payment | 200 | **PASS** (x2) |
| PAY-05 | Same-org student cannot read a peer payment | 403 | **PASS** (x2) |
| PAY-06 | my-payments returns only own | 200, 1 row | **PASS** (x2) |
| PAY-07 | Student denied admin list | 403 | **PASS** (x2) |
| PAY-08 | Verify other-org order (valid signature) denied, row unchanged | 403, DB CREATED | **PASS** (x2) |
| PAY-09 | Verify own order against other-org course denied | 403, DB CREATED | **PASS** (x2) |
| PAY-10 | Same-org peer cannot settle the order | 403 | **PASS** (x2) |
| PAY-11 | Wrong signature rejected, row unchanged | 400 | **PASS** (x2) |
| PAY-12 | Order cannot unlock a different course | 409 COURSE_MISMATCH | **PASS** (x2) |
| PAY-13 | Same-org verify works; forged org ignored | 200, DB PAID/own org | **PASS** (x2) |
| PAY-14 | Create order for other-org course denied, nothing stored | 403 | **PASS** (x2) |
| PAY-15 | Same-org create order recorded under own org | 200, fallback order | **PASS** (x2) |

### Enrollments
| ID | Scenario | Actual | Result |
|---|---|---|---|
| ENR-01 | Admin list excludes other org | 200 | **PASS** (x2) |
| ENR-02 | Forged org in query ignored | 200 | **PASS** (x2) |
| ENR-03 | List by other-org course | 403 | **PASS** (x2) |
| ENR-04 | List by other-org user | 403 | **PASS** (x2) |
| ENR-05 | Course enrollments, other org | 403 | **PASS** (x2) |
| ENR-06 | User enrollments, other org | 403 | **PASS** (x2) |
| ENR-07 | Own course enrollments | 200 | **PASS** (x2) |
| ENR-08 | Own user enrollments | 200 | **PASS** (x2) |
| ENR-09 | enrollments/me | 200 | **PASS** (x2) |
| ENR-10 | check on other-org course | 403 | **PASS** (x2) |
| ENR-11 | Gradebook leaks no other-org students | 200, 0 students | **PASS** (x2) |
| ENR-12 | Stats count only own org | 200, 2/2 | **PASS** (x2) |
| ENR-13 | Self-enroll in other-org course, forged org | 403, no DB row: true | **PASS** (x2) |
| ENR-14 | Admin: own student into other-org course | 403, no DB row: true | **PASS** (x2) |
| ENR-15 | Admin: other-org student into own course | 403, no DB row: true | **PASS** (x2) |
| ENR-16 | Admin: both from other org | 403, no DB row: true | **PASS** (x2) |
| ENR-17 | LMS admin route: other org | 403, no DB row: true | **PASS** (x2) |
| ENR-18 | LMS admin route as student | 403, no DB row: true | **PASS** (x2) |
| ENR-19 | Citing other-org's order | 403, no DB row: true | **PASS** (x2) |
| ENR-20 | Same-org self-enroll; forged org ignored | 201, DB own org: true | **PASS** (x2) |
| ENR-21 | Same-org admin enroll; forged org ignored | 201, DB own org: true | **PASS** (x2) |
| ENR-22 | Same-org LMS admin enroll | 201 | **PASS** (x2) |
| ENR-23 | DELETE /admin/enrollments on other org denied, row intact | 403 | **PASS** (x2) |
| ENR-24 | DELETE /lms/admin/enrollments on other org denied, row intact | 403 | **PASS** (x2) |
| ENR-25 | Same-org delete (admin) | 200 | **PASS** (x2) |
| ENR-26 | Same-org delete (LMS admin) | 200 | **PASS** (x2) |
| ENR-27 | Deleting other-org course (cascades to payments/enrollments) denied | 403 | **PASS** (x2) |
| ENR-28 | Admin can still edit own course | 200 | **PASS** (x2) |

### Checkout signature
| ID | Scenario | Actual | Result |
|---|---|---|---|
| SIG-01 | No signature refused, not enrolled | 400, DB CREATED | **PASS** (x2) |
| SIG-02 | Fallback order without signature refused, not enrolled | 400, DB CREATED | **PASS** (x2) |
| SIG-03 | Fallback order with bogus signature refused, not enrolled | 400, DB CREATED | **PASS** (x2) |
| SIG-04 | Anonymous unsigned verify no longer reports success | 400 | **PASS** (x2) |

### User routes (`/api/auth/users`)
| ID | Scenario | Actual | Result |
|---|---|---|---|
| USR-01 | No token: list, status, role, delete denied, user unchanged | 401,401,401,401 | **PASS** |
| USR-02 | Student token: list, status, role, delete denied, user unchanged | 403,403,403,403 | **PASS** |
| USR-03 | Admin list: own users only | 200 | **PASS** (x2) |
| USR-04 | Cross-org status, role, delete denied, user unchanged | 403,403,403 | **PASS** (x2) |
| USR-05 | Same-org status change works | 200 | **PASS** (x2) |
| USR-06 | Same-org delete works | 200 | **PASS** (x2) |

### Authentication
| ID | Scenario | Actual | Result |
|---|---|---|---|
| AUTH-01 | Org claim in token loses to DB | 200 | **PASS** (x2) |
| AUTH-02 | Expired token rejected on 8 endpoints | 401,401,401,401,401,401,401,401 | **PASS** (x2) |
| AUTH-03 | Invalid token rejected on 8 endpoints | 401,401,401,401,401,401,401,401 | **PASS** (x2) |
| AUTH-04 | No token rejected on 8 endpoints | 401,401,401,401,401,401,401,401 | **PASS** (x2) |

### Webhook
WH-01 is over HTTP. WH-02 to WH-09 call the functions directly, with real database rows for WH-04 to WH-09.

| ID | Scenario | Actual | Result |
|---|---|---|---|
| WH-01 | Missing secret fails closed (secret configured here: false) | 503 WEBHOOK_NOT_CONFIGURED | **PASS** |
| WH-02 | HMAC matches RFC 4231 test case 2 (function level) | true | **PASS** |
| WH-03 | Rejects altered body, altered/missing signature, empty secret (function level) | all false | **PASS** |
| WH-04 | Amount mismatch not applied | AMOUNT_MISMATCH | **PASS** (x2) |
| WH-05 | Captured maps to stored payment/org; forged notes ignored | {"processed":true} | **PASS** (x2) |
| WH-06 | Replay is idempotent | {"processed":true} | **PASS** (x2) |
| WH-07 | Late failure does not downgrade PAID | PAYMENT_NOT_FOUND_OR_SETTLED | **PASS** (x2) |
| WH-08 | Payment row spanning two orgs refused | TENANT_MISMATCH | **PASS** (x2) |
| WH-09 | Unknown order not applied | PAYMENT_NOT_FOUND | **PASS** (x2) |

### Cleanup
| ID | Scenario | Actual | Result |
|---|---|---|---|
| CLEANUP | Row counts back to baseline | {"orgs":1,"users":3,"courses":2,"enrollments":0,"payments":0} | **PASS** |

Correction during testing: on the first run PAY-08 (B against A) failed because the test reused a payment its owner had already paid. The request was denied with `403`. The test now uses a fresh unpaid payment.

## 4. NOT RUN
| Item | Reason |
|---|---|
| Signed webhook over HTTP: valid accepted, invalid rejected | No `RAZORPAY_WEBHOOK_SECRET` locally; none was invented |
| Real Razorpay order and checkout | Razorpay answers `401 Authentication failed` for the keys in `.env`; PAY-15 used the app's fallback order |
| PAY-16 to PAY-18, admission fee payment (both directions) | Table `admission_forms` does not exist in this database |
| Refund isolation | There is no refund endpoint |
| Enrollment update isolation | There is no enrollment update endpoint; create and delete are covered |

## 5. Open findings (not fixed)
1. **Enrollment without payment.** `POST /api/lms/enrollments` enrolls a logged-in user in any course of their own organization, paid or not (ENR-20 shows this: a course priced 500, no payment, `201`). Admission `payment-success` does not check a signature.
2. **Role change has no effect.** `PUT /api/auth/users/:id/role` answers `200` but the role is not saved, because `updateProfile` ignores `role`. `PUT /api/admin/users/:id` uses the same helper.
3. **`npm start` may drop `faculty.organization_id`.** It runs `prisma db push --accept-data-loss`, and the `faculty` model in `schema.prisma` lacks that column. Startup would then re-add it with every row set to `default-org`. Found by reading; not executed.
4. **Earlier M1-2A evidence.** MT-02 to MT-05 and MT-07 recorded `404`, not `403`. Their fixture IDs were not UUIDs, which `getCourseById` does not look up, so those results may not have exercised the organization check. ENR-27 now covers course deletion with UUIDs.
5. **Live-stream routes (`lms.ts`).** `live-stream-credentials` and `live-status` check for an admin but not the organization. Found by reading; not tested.

## Update 2026-12-16: roadmap completion

This replaces these earlier NOT RUN items and findings: the signed webhook, admission fee payments, refunds and enrollment status are now tested, and a priced course can no longer be joined without paying. Still not run: a real Razorpay payment (keys rejected). The Razorpay provider was stubbed in the test launcher only, because Razorpay rejects the keys in `.env`. Secrets in that process were test-only values. Method and full table: [FINAL_API_REGRESSION_REPORT.md](FINAL_API_REGRESSION_REPORT.md).

| Test ID | Scenario | Expected | Actual | Database assertion | Result |
|---|---|---|---|---|---|
| X-ENR-CHECK | GET /api/lms/enrollments/check/:otherOrgId as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-CRS-ENR | GET /api/admin/courses/:otherOrgId/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ENR-ADM | POST /api/admin/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-ENR-ADM-DEL | DELETE /api/admin/enrollments as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PAY-GET | GET /api/payments/:otherOrgId as admin | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| X-PAY-ORDER | POST /api/payments/create-order as stu | 403, no data | 403 Cross-organization access denied | other org's rows unchanged (all tables) | **PASS** (x2) |
| N-24 | Verify other org order with valid signature | 403 | 403 Cross-organization access denied | other org's rows unchanged | **PASS** (x2) |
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
| AF-01 | Applicant cannot mark own form paid/confirmed | 200 | 200 Form updated | payment status and email unchanged: true | **PASS** (x2) |
| AF-02 | Applicant cannot confirm payment without signature | 400 | 400 Payment signature verification failed | payment still CREATED: true | **PASS** (x2) |
| AF-03 | Applicant with valid signature is confirmed | 200 | 200 Payment confirmed. Application confirmed! | payment PAID: true | **PASS** (x2) |
