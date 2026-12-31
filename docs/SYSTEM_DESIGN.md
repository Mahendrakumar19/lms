# NG-LMS system design

NG-LMS serves public applicants, learners, faculty, invigilators, tenant administrators, and platform administrators. The Next.js frontend uses an Express API. PostgreSQL holds durable application state. Redis supports caching, rate limiting, and real-time coordination where configured.

## Organization lifecycle

| Entry point | Initial state | Next step |
| --- | --- | --- |
| Business registration | Active organization, tenant administrator, and persisted session | The administrator lands on the workspace dashboard. |
| University registration | Organization awaiting approval with a tenant administrator account | A platform administrator approves the organization in **Platform → Organizations**. The institution administrator then signs in with the submitted credentials. |
| Platform administrator provisioning | Active organization and tenant administrator | The administrator signs in with their provisioned credentials. |

Public registration follows the platform registration switch and the authentication rate limiter. The signup transaction includes organization and user creation and, for a business, the initial session. Duplicate organization slugs and administrator emails return a conflict. Protected requests determine organization membership and activity from the database.

## Application ownership

| Workflow | Source of truth | Operational screen |
| --- | --- | --- |
| Organizations and membership | Organization and user records in PostgreSQL | Organizations, Users, Audit Trail |
| Learning delivery | Courses, curriculum, enrollments, and session records | Courses, Enrollments, Live Classes |
| Assessments | Schedules, attempts, persisted answers, submissions, and grades | Exam Operations and Exam Security |
| Course payments | Local payment and enrollment records reconciled with verified provider events | Course and enrollment workflows |
| Public site content | Separate PostgreSQL records for the draft and published release | Website CMS |
| External integrations | Organization-scoped keys, webhook configuration, and delivery records | Integrations & API |

## Production work

| Area | Work needed | Evidence required |
| --- | --- | --- |
| Exam capacity | Exercise the full browser and API flow with distributed clients at the target concurrency | A staging run covering synchronized starts and submissions, database and Redis saturation, reconnects, and AZ failure |
| Subscription billing | Configure the mapped Razorpay plans and validate hosted checkout and signed events in test mode | Demonstrate capture, renewal, period-end cancellation, and recovery from failed payment |
| Platform operations | Exercise migrations, backup restoration, rollback, and incident alerting on an isolated environment | A recorded restore and rollback with recovery time and data-loss measurements |
| Integration delivery | Configure approved outbound HTTPS origins, monitor delivery attempts, and exercise retries | Demonstrate retries and tenant isolation during recipient outages |

See [the scaling plan](../SCALING_PLAN_25K_STUDENTS.md) and the load drivers in [load-tests](../load-tests).

## Readiness drills

### Recurring plans

Use Razorpay test-mode keys and a separately configured webhook secret on staging. Set `RAZORPAY_RECURRING_PLANS` to a JSON object keyed by local plan slug, with each value containing the provider plan `id` and number of billing `cycles`. Compare the displayed plan terms with the provider plan. Enable subscription lifecycle events on the same signed payments webhook. Checkout reserves a local intent and paid access follows captured charges for the mapped plan. If a checkout create request ends ambiguously, reconcile the provider subscription using its `ng_lms_checkout` note before clearing the intent.

### Outbound webhooks

Set `WEBHOOK_ALLOWED_ORIGINS` to a comma-separated list of exact HTTPS origins that the platform operator approves. Configure network egress to the same destinations. Existing destinations require approval to deliver. Recipients can deduplicate retries using `X-NGLMS-Delivery`. A retryable delivery makes up to six attempts, including its first attempt. The integration screen shows pending retries and final outcomes.

### Backup restore

The rehearsal script uses the disposable PostgreSQL fixture on loopback port 55489. Keep the fixture idle during the drill. The script makes a custom-format archive, restores it into a fresh database, compares public table row counts, and removes the temporary restored database. Record archive size and elapsed time. For a managed staging restore, use a fresh target instance, verify application sign-in and exam submission against it, and record the restore point and application-level checks.

### Distributed exam and availability zone test

Use a dedicated staging stack and separate synthetic fixture per scenario. Distribute the existing k6 live-exam driver across generators with one shared start barrier, one shared submit barrier, and 30,000 distinct enrolled users. Record client dispatch and server arrival counts, HTTP outcomes, and PostgreSQL reconciliation of attempts and grades. During a separate run, introduce an availability zone interruption against staging resources and measure recovery while the remaining candidates save and submit. Record the baseline and outage results separately.

### Local evidence

| Check | Result |
| --- | --- |
| Restore rehearsal | Restored 22 public tables into a fresh loopback database and matched all row counts. The archive was 11,393,921 bytes and the drill took 39.61 seconds. |
| Exam start | Released 30,000 synthetic candidates. 28,381 received HTTP 200 and 1,619 received no HTTP response. The start phase took 57.72 seconds, with 259 measured arrivals in the first second. |
| Exam submit | 28,381 candidates submitted successfully. The submit phase took 70.29 seconds, with 519 measured arrivals in the first second. PostgreSQL reconciled 28,381 starts, saves, submissions, and grade rows. |
| Billing and webhooks | The local regression suite passed. Razorpay and outbound webhook receivers used test doubles. |

The load generator and API shared one host and the generator allowed 256 concurrent connections. The run missed the simultaneous 30,000-candidate target. Managed staging restore, Razorpay test-mode end-to-end checkout, and distributed AWS and availability zone tests still require their respective staging environments.

### Start failure investigation

The first run recorded 1,619 requests without an HTTP response and retained no socket error details. The start-only diagnostic used the original connection behavior with error capture added. It completed 30,000 starts and did not reproduce a failure. The subsequent full rerun captured 19 Windows socket refusals (10061) during start. The evidence identifies the transport failure seen in the rerun. The exact socket error behind each failure in the original run remains unknown.

The local runner now feeds its 256 connections from a bounded worker pool and retries a start once if the HTTP transport returns an error. Start is idempotent for a candidate and schedule. A test drops the first response, verifies the retry, and checks that it returns the original attempt. Retry counts and error codes remain visible in the report. The first full rerun artifact's `writtenRequestFailures` field included writes from successful retries. The runner now captures that field before retrying.

See [staging account and IAM requirements](AWS_STAGING_ACCESS.md).

### Full local rerun

| Phase | Successful candidates | Measured arrivals in the first second | Phase duration |
| --- | ---: | ---: | ---: |
| Start | 30,000 | 436 | 58.84 s |
| Open | 30,000 | 596 | 74.30 s |
| Save | 30,000 | 575 | 74.35 s |
| Submit | 30,000 | 451 | 88.34 s |

All 19 refused starts recovered on the first retry. Database reconciliation matched 30,000 distinct candidates and 30,000 grade rows, with zero deadline fallbacks. The local runner passed functional completion and missed the simultaneous-arrival goal. The raw artifacts are `.local-exam-staging/start-diagnostic-results.json` and `.local-exam-staging/readiness-rerun-results.json`.

### Instrumented exam baseline

The loopback API measures successful start and submit requests from ingress to response finish. Database instrumentation records pool acquisition and SQL round trips separately. Submit measurements distinguish transaction begin, attempt read and row lock, writes, and commit. The read-and-lock measurement covers the entire query. Timing samples contain durations and counters.

The 30,000-candidate baseline used a 256-connection load generator and a 24-connection PostgreSQL pool. P95 pool acquisition time accumulated to 621 ms per start and 1,498 ms per submit. The submit read-and-lock query had a P95 of 50 ms. Pool acquisition dominated the measured request time.

The start change reuses the tenant check's canonical course ID, looks up the requested schedule directly, and checks live eligibility in the attempt insert. The submit change writes the grade and receipt in one SQL statement under the existing transaction and row lock.

Raw baseline artifact `.local-exam-staging/exam-timing-baseline.json`.

| Measurement | Baseline | After changes |
| --- | ---: | ---: |
| Start DB checkouts per candidate | 6 | 4 |
| Start API median | 609 ms | 492 ms |
| Start API P95 | 706 ms | 716 ms |
| Start phase wall time | 74.20 s | 64.23 s |
| Submit API P95 | 1,670 ms | 861 ms |
| Submit pool wait P95 | 1,498 ms | 769 ms |
| Submit phase wall time | 131.45 s | 94.28 s |

Both runs reconciled 30,000 starts, saves, submissions and grade rows. The optimized run had zero deadline fallbacks. Only 256 starts and 467 submissions reached the API in their respective first seconds. The local comparison does not establish distributed staging capacity.

Raw comparison artifact `.local-exam-staging/exam-timing-optimized.json`.
