# Live exam runtime and 30,000-candidate rehearsal

## Local implementation

- Exam Operations creates a live schedule and freezes the selected published quiz papers in migration `010` tables. Students open the real session from My Exams and enter the published quiz with their authenticated account and tenant enrollment.
- PostgreSQL owns the attempt, deadline, answer revision, proctor presence and final receipt. Separate API tasks can resume the same attempt. Answer saves acknowledge a committed revision. A stale revision cannot overwrite newer answers. Concurrent final submissions return the original receipt. At expiry the server grades the last acknowledged answers.
- Socket.IO uses a dedicated authenticated WebSocket namespace for live candidate presence. The browser retries connections, can send presence over HTTP while the socket is unavailable, and replays queued event IDs without duplicating them. The camera feature in this path is local preview and camera-status reporting. Continuous camera capture, identity verification, and invigilator video/control are outside the verified path. The legacy admission-token exam still uses its separate admission tables and needs deployment and browser verification.

## Staging status

The [isolated 30,000-candidate rehearsal](LOCAL_30000_REHEARSAL.md) now has measured results. It reconciled all 30,000 submissions on a disposable loopback stage and missed the one-second arrival objective. The report includes the AWS qualification configuration and release gates.

The workspace has local API settings and a Render API URL in the frontend production configuration. No authorized staging endpoint, AWS access or synthetic candidate token source was found. No traffic was sent to the configured production URL. The [provisional AWS starting configuration](EXAM_CAPACITY_30000.md) remains a sizing hypothesis. A final configuration requires staging metrics and a recovery drill.

The local HTTP regression started, saved and submitted 100 distinct live candidate attempts in concurrent batches on PostgreSQL. It reconciled 100 final rows. A separate candidate resumed on a second Socket.IO instance, replayed the same event and persisted one event record. The HTTP regression uses a mocked edge rate limiter, no public network, and no video workload.

## Run against the deployed live path

Prepare a staging deployment with migration `010`, a published exam and quiz, a live session window that includes both barriers, and 30,000 distinct enrolled synthetic students. Generate the short-lived student access token file outside the repository. Distribute load generators with synchronized clocks and unique k6 execution segments. Begin with a small warm-up on a separate disposable session. Set absolute start and submit barriers far enough in the future that every generator finishes allocation before the start.

```powershell
$env:EXAM_LOAD_TEST = 'staging'
$env:EXAM_STAGING_HOST = '<authorized staging hostname>'
$env:EXAM_API_URL = 'https://<authorized staging hostname>/api'
$env:EXAM_COURSE_ID = '<staging course ID>'
$env:EXAM_SESSION_ID = '<staging live schedule ID>'
$env:EXAM_QUIZ_ID = '<staging live quiz ID>'
$env:EXAM_TOKEN_FILE = '<path to staging synthetic-student token JSON>'
$env:EXAM_STUDENTS = '30000'
$env:EXAM_RELEASE_AT_EPOCH_MS = '<shared start timestamp in epoch milliseconds>'
$env:EXAM_SUBMIT_AT_EPOCH_MS = '<shared submit timestamp in epoch milliseconds>'
k6 run load-tests/live-exam.mjs
```

For independently evaluated execution segments, set `EXAM_EXPECTED_ITERATIONS` to that segment's candidate count. Compare dispatch delays across generators to confirm the expected number of start and submit requests left within one second of each barrier. The test drives HTTP start, open, save and submit. Run an additional persistent WebSocket soak and restart drill before committing a proctored event date. [k6 per-VU iterations](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/per-vu-iterations/) and [Socket.IO client reconnection](https://socket.io/docs/v4/client-options/).

Collect generator dispatch lag, endpoint p95 and p99, all response counts, ECS CPU/memory and event-loop lag, DB writes/connection waits, Redis latency, the number of live socket reconnects, and DB failover behavior. Reconcile against the submitted candidate roster and compare saved revisions to receipts. The release target is 30,000 distinct started candidates and 30,000 distinct committed receipts, with zero lost acknowledged drafts and zero duplicate final records. Repeat with one API task drained and verify Redis and PostgreSQL failover recovery. Size the final cluster using the measured peaks and task/AZ loss headroom.
