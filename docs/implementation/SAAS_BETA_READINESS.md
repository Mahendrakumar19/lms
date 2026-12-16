# SaaS beta readiness

The workspace has local verification for core tenant flows. Keep the beta launch gated until staging billing, private storage, recovery, and deployment checks pass.

## Local verification

Run these commands from the repository root. The integration suite uses a disposable schema in a local PostgreSQL database with the application's base tables. It uses actual HTTP routes and SQL with a mocked payment provider and rate limiter. It does not charge or refund money.

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix frontend run build
Push-Location backend
node --require ts-node/register/transpile-only scripts/test-tenant-commerce-exams.cjs
Pop-Location
```

The suite covers server-side pricing and payment capture, duplicate signed webhooks, tampered signatures, refund authorization and enrollment cancellation, question import validation, attempt isolation, certificate issuance and revocation, curriculum order, and tenant provisioning. It also checks that paid plans cannot activate through the old simulated checkout.

## Confirmed roadmap scope

| Roadmap | Status |
| --- | --- |
| P0-1 Tenant schema and isolation | Core payment, enrollment, exam, and provisioning checks run with two organizations. Full API and Socket.IO coverage is pending. |
| P0-2 S3 or Cloudflare R2 | Uploads still use local disk. Private delivery, existing file migration, and restart verification are pending. |
| P0-3 Instructor course ownership | Course mutations and curriculum reordering use ownership checks. Run the full instructor matrix before release. |
| P1-1 Razorpay webhooks | Local HMAC, replay, capture, enrollment, and refund tests pass with provider mocks. Validate Razorpay Test Mode delivery and capture against staging. Admission order creation still needs a real provider order and an end-to-end test against the admission schema. |
| P1-2 Certificates and QR verification | Persistent, revocable certificates with public verification, printable QR codes, and a learner page. Issuance and revocation use the organization-admin API. |
| P1-3 Production Redis | The API uses `REDIS_URL`, and `/api/ready` requires a Redis connection in production. Verify shared rate limits, sessions, queues, and pub/sub on multiple instances. |
| P2-1 Section and lesson reordering | Implemented in the course builder with drag handles and keyboard-accessible move buttons. The API verifies the submitted order against the tenant's curriculum before saving. |
| P2-2 Drip content and prerequisites | Pending. |
| P2-3 External SRS or Nginx-RTMP | Pending deployment and live ingest/playback verification. |
| P3-1 SCORM 1.2 and LTI 1.3 | Pending. |
| P3-2 AI study assistant and quiz generation | Pending. |
| P3-3 Flutter or React Native app | Pending. |

Source [LMS Development Roadmap](../audit/LMS_DEVELOPMENT_ROADMAP.md).

## Platform launch gates

| Area | Evidence still required |
| --- | --- |
| Organization onboarding and branding | Platform admins can create an organization and its first administrator through `POST /api/admin/organizations`. Organization admins can read and rename their own profile through `/api/admin/organization`. Verify invitation and recovery, tenant URLs, and branding across both student and staff surfaces. |
| SaaS billing | Configure provider plans and implement subscription activation, renewal, cancellation, reconciliation, and tenant entitlements. Paid self-service plans currently fail closed. |
| File security | Provision private object storage and confirm that another organization cannot fetch learner or exam files, including migrated assets. |
| Email and notifications | Verify SMTP with TLS, onboarding and password reset delivery, retry behavior, and notification visibility for each organization. |
| Redis, jobs, and sessions | Configure a managed `REDIS_URL` and test restart, reconnect, job retries, duplicate jobs, and multi-instance logout. |
| Backup and disaster recovery | Restore a production-like PostgreSQL backup and associated files into an isolated environment. Record recovery time and the point restored, and verify row counts and tenant isolation. |
| Observability | Connect request metrics, logs, and error reporting to the intended monitoring service. Verify paging and review access to logs and metrics. |
| Performance and security | Run the [30,000-candidate capacity rehearsal](EXAM_CAPACITY_30000.md) against staging. Verify browser checkout, proctored exams, answer visibility, and the full multi-role API isolation matrix. Review and resolve applicable dependency advisories before release. |
| Deployment and rollback | Define the staging and production services, secret references, deploy revisions, and migration procedure. Exercise a staging deploy and rollback before production. |

## Staging release checks

1. Build backend and frontend from the same revision. Validate the Prisma schema. Apply additive migrations on a staging database and verify their effects before directing traffic to the new release.
2. Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PLATFORM_ADMIN_STRICT=true`, the PostgreSQL `DB_*` settings, `REDIS_URL`, staging `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ZOHO_EMAIL`, and `ZOHO_PASSWORD` using environment secrets. Set backend `FRONTEND_URL` to the staging frontend and frontend `NEXT_PUBLIC_BACKEND_URL` to the staging API before building it.
3. Confirm `/api/ready` reports PostgreSQL and Redis connected. Exercise course purchase and refund in Razorpay Test Mode with signed `payment.captured`, `order.paid`, `payment.failed`, and `refund.processed` events. Verify exactly one enrollment, consistent transaction history, and cancellation on full refund. [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test) and [normal refunds](https://razorpay.com/docs/api/refunds/create-normal).
4. Verify account provisioning across two organizations and run the security and browser regression plans on staging. Confirm the certificate verification QR opens the same staging certificate and a revoked certificate is rejected.
5. Restore a backup in isolation. Roll both applications back to the previous staging revision, then recheck authentication, tenant isolation, and payment reconciliation with the retained database. Keep additive schema changes and recorded transactions during app rollback.
