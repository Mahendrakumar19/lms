# Exam capacity for 30,000 concurrent candidates

See [Live exam runtime and rehearsal](LIVE_EXAM_REHEARSAL.md) for the new live implementation and simultaneous-start harness. The remaining legacy admission and continuous proctoring prerequisites below still apply where those workflows are selected.

**Release decision: keep the 25,000+ candidate exam gated.** The current repository has no 25,000-user rehearsal that demonstrates successful entry, answer recovery, final submission, and proctor reconnects. The older scaling plan's example stops at 2,500 virtual users. Capacity cannot be established from that run configuration.

## Starting AWS configuration for staging

Use a regional deployment in Mumbai if the exam's data residency and candidate locations permit it. Check service quotas, supported instance classes, and zone availability in the chosen AWS account before sizing the rehearsal. Reserve capacity before the exam and pre-scale before candidates arrive.

| Layer | Initial configuration to benchmark |
| --- | --- |
| Edge and frontend | CloudFront and WAF in front of the website. Cache versioned Next.js assets, and keep authenticated exam and answer-key responses out of shared caches. Start with 3 Next.js service tasks at 2 vCPU and 4 GiB each. |
| API | Public HTTPS Application Load Balancer to a private ECS Fargate service across 3 availability zones. Pre-scale to 12 x86_64 tasks at 4 vCPU and 8 GiB per task. Allow up to 30 for rehearsals. Count DB connections at the maximum task count. |
| PostgreSQL | Aurora PostgreSQL with one `db.r7g.4xlarge` writer and one equally sized failover reader in a different zone. Each has 16 vCPU and 128 GiB. Send writes and read-after-write traffic to the writer. Use RDS Proxy or PgBouncer and benchmark actual connection reuse. Start with `DB_POOL_MIN=0` and `DB_POOL_MAX=12` per API task. 30 tasks would allow 360 app-side pool connections before workers and deploy overlap. |
| Redis | Managed ElastiCache with primary and replica in separate zones, automatic failover and TLS. Start with `cache.r7g.2xlarge`. Use it for distributed session/rate-limit state and Socket.IO fan-out after those flows are verified across replicas. |
| Proctoring and jobs | Run on separate compute from the submission API. Use a durable queue for work that can be retried, idempotent workers, and private S3 for any retained evidence. Benchmark inference or video separately before selecting the worker count. Require measured drain time and a retention policy. |
| Recovery and monitoring | PostgreSQL automated backups and point-in-time recovery, tested restore, encrypted private objects, and alarms for API error rate, 429s, pool wait, DB write latency, deadlocks, Redis latency, reconnects and queue age. |

These are rehearsal sizes. Increase or reduce them using measured bottlenecks. RDS Proxy can pin PostgreSQL sessions. The current pool sets time zone on new connections, so exercise pinning and failover before depending on multiplexing. If Socket.IO polling stays enabled, configure load-balancer affinity in addition to cross-node state and the adapter. [Aurora instance classes](https://aws.amazon.com/rds/aurora/instance-types/), [AWS RDS Proxy guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/amazon-rds-proxy/best-practices.html), [ALB target groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html), [Socket.IO multiple nodes](https://socket.io/docs/v4/using-multiple-nodes/).

## Workload model

| At 30,000 candidates | Planned workload |
| --- | --- |
| Opening an exam over 60 seconds | 500 starts/s. Conduct and quiz open together add roughly 1,000 requests/s before login, metadata and reconnects. |
| Opening within 5 seconds | 6,000 starts/s. Treat a one-second release as a separate 30,000-start/s burst test if the operating requirement calls for it. |
| Autosave every 10 seconds | 3,000 requests/s on average. Jitter client timers and send changes only. Test retries, refresh/rejoin and the maximum saved answer size. |
| Heartbeat every 30 seconds | 1,000 messages/s on average, plus reconnects. |
| Final submit over 30 seconds | 1,000 submissions/s before retries. Verify exactly one durable submission per candidate and reconcile the database independently of HTTP status. |
| Camera frame every 2 seconds at 100 KB | 15,000 frames/s and about 12 Gbps inbound payload before base64, protocol overhead, and invigilator viewing. This requires a separate media and analysis design and rehearsal. |

## Current blockers found in code

- The public conduct screen still uses sample exam and identity-verification data. The separate token-based live exam client calls `/api/student/exam/...` while its Express handlers are mounted under `/api/lms/student/exam/...`. Its native WebSocket client and server Socket.IO protocol also differ. Rehearse the exact candidate flow after aligning the UI, API and real-time protocol.
- Scheduled HTTP quiz submission now deduplicates final attempts in PostgreSQL by candidate, quiz, and schedule. The separate token-based examination path still needs that guarantee. Its autosave acknowledges an `UPDATE` without checking whether an attempt was updated, and its final submission performs several writes outside one transaction. Require row-checked saves, idempotent submission, ownership verification, and recovery after an API restart before a live exam.
- Proctor state currently lives in a process-local `Map`. Socket.IO uses its default room adapter. Redis event pub/sub alone does not preserve that state or broadcast every room event across tasks. Verify reconnect and session recovery after killing a task.
- Shared-IP general and authentication limits can throttle an entire test centre. The general counter now runs once per request on these routes and uses one atomic Redis command. Test multiple real NAT profiles and rate-limit authenticated operations per candidate while preserving unauthenticated abuse controls.
- Admission/proctoring migrations and external storage still need staging verification. Plan capacity for the actual selected exam mode and the actual media policy.

## Staging rehearsal

The [quiz-flow load harness](../../load-tests/exam-quiz.mjs) uses the existing scheduled conduct, quiz read, and quiz submission endpoints. It keeps one virtual user and one distinct access token per disposable candidate. Prepare an organization, a published exam, one published quiz with questions, a schedule that spans the entire test, and enrolled student accounts with unused attempts. Generate a local JSON array of staging access tokens outside the repo. Use fresh fixtures on each run.

```powershell
$env:EXAM_LOAD_TEST = 'staging'
$env:EXAM_STAGING_HOST = 'exam-staging.example.com'
$env:EXAM_API_URL = 'https://exam-staging.example.com/api'
$env:EXAM_COURSE_ID = '<staging course ID>'
$env:EXAM_QUIZ_ID = '<staging quiz ID>'
$env:EXAM_SESSION_ID = '<staging schedule ID>'
$env:EXAM_TOKEN_FILE = '<absolute path to staging JSON token array>'
$env:EXAM_STUDENTS = '100'
k6 run load-tests/exam-quiz.mjs
```

Scale fresh runs to 100, 1,000, 5,000, 15,000, 25,000 and then 30,000 students. For the full rehearsal distribute the load drivers across agents with a common release time, a shared fixture file, and disjoint execution segments. For independently evaluated k6 segments, set `EXAM_EXPECTED_ITERATIONS` to the segment's assigned candidate count and reconcile the total across agents. Measure actual first-request arrival times. Test a 60-second entry window and the required synchronized burst, then finish with a full exam-duration soak and a 30-second submission burst. Configure `EXAM_HOLD_SECONDS`, `EXAM_START_WINDOW_SECONDS`, `EXAM_SUBMIT_WINDOW_SECONDS`, and, for a coordinated distributed launch, `EXAM_RELEASE_AT_EPOCH_MS`. [k6 executor documentation](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/).

The harness covers HTTP quiz conduct only. Add browser/SEB pre-check, answer resume, durable autosave, the chosen proctor mode, centre NAT traffic, hardware failover and rollback to the release rehearsal. Require all 30,000 attempts to reconcile with no lost acknowledged answers and no duplicate final submissions. Initial p95 gates are 1.5 seconds for conduct and question loading and 2 seconds for submission acknowledgement. Run a recovery drill that loses one API task during entry and verifies DB/Redis failover, login, reconnect, and submission recovery before confirming the exam date.
