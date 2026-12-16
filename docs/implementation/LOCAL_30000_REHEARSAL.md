# Isolated 30,000-candidate exam rehearsal

## Measured result

**30,000 candidates completed the exam flow with one final grade row each. The one-second simultaneous-arrival objective failed.** All four phases returned 30,000 successful responses, with zero deadline fallbacks. The results below measure API arrival separately from the driver's simultaneous release. [Raw aggregate results](LOCAL_30000_REHEARSAL_RESULTS.json)

| Phase | API arrivals in first second | p95 response after network dispatch | p95 completion from barrier | Entire phase |
| --- | ---: | ---: | ---: | ---: |
| Start | 171 | 1.484 s | 123.677 s | 129.439 s |
| Open paper | 336 | 1.411 s | 128.944 s | 135.514 s |
| Save answers | 257 | 1.307 s | 129.026 s | 135.407 s |
| Final submit | 326 | 1.579 s | 154.324 s | 161.684 s |

The API averaged about 1.07 CPU cores over the run, with 99.3% event-loop utilization, 74.5 ms p99 event-loop delay and 346 MiB peak sampled RSS. The connection pool reached 233 waiting clients in sampled readings. This was one API process and a connection-capped load driver, so the two timings cannot separate host, database, API and generator bottlenecks under a full network burst. The slower measured phase was final submit at roughly 186 sustained completions per second.

## Environment and test design

- One Windows host with 12 logical CPUs and 15.3 GiB of installed RAM. The API, database, cache and load driver shared that host.
- Separate PostgreSQL 18 cluster on `127.0.0.1:55489`, database `exam_stage`, with 64 allowed connections and 128 MiB shared buffers. The API pool was capped at 24 connections. A separate Redis 3.0.504 process listened on `127.0.0.1:56389`. Earlier invalid runs left synthetic fixtures in separate tenants in the same disposable database. No data or requests went to production.
- The API process used the application's Express exam routes, production-mode JWT verification, per-candidate Redis rate limiter and real PostgreSQL writes. The stage applied the Prisma schema and live-exam migrations. It used a dedicated signing key and synthetic users only.
- The fixture included 30,000 distinct users and enrollments, one live schedule, a 100-question paper and one full 100-answer draft per candidate. Each of the start, open, save and submit phases released all eligible candidate goroutines at one barrier. The Go HTTP transport allowed up to 256 concurrent connections. API ingress timestamps measured which requests reached the application within one second. Client dispatch and response timings were recorded separately.
- The test excluded public networking, TLS termination, browser rendering, simultaneous start/open overlap, video proctoring and multi-replica failover. Loopback results cannot establish AWS capacity or identify every cloud bottleneck. Invalid setup runs are excluded from the benchmark.

## Reproduce the local run

Use a separate local PostgreSQL cluster and Redis process. Bind both to loopback and initialize only `exam_stage`. The stage script hard-codes the disposable database and Redis ports. It refuses a database whose address, port or name differs from the expected values.

```powershell
New-Item -ItemType Directory -Path .local-exam-staging -Force
initdb -D .local-exam-staging/pgdata -U exam_stage -A trust --no-locale --encoding=UTF8
```

Start PostgreSQL with `-D .local-exam-staging/pgdata -h 127.0.0.1 -p 55489 -c max_connections=64 -c shared_buffers=128MB -c timezone=UTC`. Start the separate Redis process with a local configuration binding `127.0.0.1`, port `56389`, `save ""` and `appendonly no`. Create `exam_stage` using `psql -X -h 127.0.0.1 -p 55489 -U exam_stage -d postgres -c 'CREATE DATABASE exam_stage'`. Run `prisma db push --skip-generate` in `backend` with `DATABASE_URL=postgresql://exam_stage@127.0.0.1:55489/exam_stage` set for that process.

From the repository root, compile the driver before seeding so the fresh fixture remains valid. Start the stage in a separate terminal and launch the burst immediately after the stage reports readiness.

```powershell
$env:GOCACHE = Join-Path (Get-Location) '.local-exam-staging/go-cache'
go build -o .local-exam-staging/local-burst.exe load-tests/local-burst.go
$env:TS_NODE_PROJECT = (Resolve-Path backend/tsconfig.json).Path
node --require ./backend/node_modules/ts-node/register/transpile-only load-tests/local-stage.cjs 30000
```

```powershell
$env:GOMAXPROCS = '4'
& ./.local-exam-staging/local-burst.exe .local-exam-staging/fixture.json .local-exam-staging/results.json
```

The driver only accepts an HTTP loopback target and rejects fixtures older than five minutes. A finished run reconciles PostgreSQL counts against the phase results. The fixture contains temporary synthetic JWTs and belongs in the ignored staging directory. The results file contains aggregate counts and latency metrics only.

## AWS qualification configuration

Start the AWS rehearsal in an isolated account or VPC with these settings. The final task count depends on the AWS measurements rather than a direct extrapolation from the loopback run.

| Layer | Configuration to qualify |
| --- | --- |
| Edge | CloudFront for versioned frontend assets and an Application Load Balancer for HTTPS and WebSockets. Pre-warm candidate connections. Set the ALB capacity reservation using measured `PeakLCUs` and confirm quotas in the isolated account. [AWS ALB capacity reservations](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/capacity-unit-reservation.html) |
| API | Budget quota for up to 300 pre-warmed Linux x86 Fargate tasks at 2 vCPU and 4 GiB each, with one API process per task and an even split across three Availability Zones. Qualify in steps at 96, 192 and up to 300 tasks. At the upper tier, 200 tasks survive loss of one zone and each must sustain at least 150 requests/s in the limiting phase while meeting the latency gate. Choose the actual count from the AWS run. [AWS Fargate task sizes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/create-task-definition.html) |
| Database | Aurora PostgreSQL `db.r7g.4xlarge` writer plus an equally sized cross-AZ failover reader. Treat this as the first test size. Start with a pool cap of four client connections per API task. At 300 tasks this is a 1,200-client budget, so use a proxy or transaction pool with a separate bounded writer connection budget. Verify multiplexing, write latency and failover before choosing the service limit. [Aurora instance types](https://aws.amazon.com/rds/aurora/instance-types/) |
| Cache | ElastiCache `cache.r7g.2xlarge` primary and cross-AZ replica, TLS and automatic failover. The service uses a single primary endpoint for rate limits. Test a cache failover during the arrival burst. [ElastiCache Multi-AZ](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/AutoFailover.html) |
| Load drivers | Distributed generators on separate compute, synchronized to a shared barrier. Run the [live exam k6 harness](../../load-tests/live-exam.mjs) with fresh identities. Qualify generator scheduling, socket capacity and TLS first. |

For orientation, 30,000 requests/s divided by the measured local submit rate implies roughly 162 healthy local-process equivalents, or 243 with one-zone loss across three equal zones, before extra headroom. This ratio sets a qualification budget. Shared Aurora write throughput, actual per-task Linux throughput, ALB and TLS capacity, and realistic start/open overlap are still unknown. Use `ceil(1.5 × target requests/second ÷ measured sustainable requests/second per cloud task)` on the slower phase, then add headroom. Sign off only when all 30,000 distinct candidates arrive in the required start and submit windows, all acknowledged saves reconcile, and every candidate has exactly one committed receipt. The prior timing goals were p95 below 1.5 seconds for start and below 2 seconds for final submit.
