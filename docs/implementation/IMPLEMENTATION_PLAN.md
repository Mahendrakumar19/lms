# NG-LMS Post-Audit Implementation Plan

## Goal
Incrementally upgrade NG-LMS from **Functional MVP (54.5%)** to a **Production-Ready, Multi-Tenant SaaS LMS** without breaking existing single-tenant workflows.

---

## Milestone 1: Critical Foundation (Multi-Tenancy, Security & Storage)

### Task M1-1: Organization & Tenant Schema
- **Current Implementation**: `backend/schema.prisma` has 14 models (`users`, `courses`, `enrollments`, `payments`, etc.) with no `organizations` table. `courses` has nullable `owner_id`, `university_id`, `instructor_id` columns.
- **Required Changes**: Add `organizations` model (`id`, `name`, `slug`, `domain`, `plan_id`, `is_active`, `created_at`) and nullable `organization_id` foreign keys on `users`, `courses`, `enrollments`, `payments`, `access_plans`. Backfill existing rows to a default organization (`default-org`).
- **Affected Files**: `backend/schema.prisma`, `backend/dbPostgres.ts`
- **Database Impact**: New `organizations` table + `organization_id` columns & indexes.
- **API / Frontend Impact**: None breaking (nullable during backfill).
- **Dependencies**: None.
- **Acceptance Criteria**: `npx prisma db push` succeeds; all existing records belong to `default-org`.
- **Testing**: Verify row counts before/after migration.
- **Rollback**: Drop `organization_id` columns / revert Prisma schema.
- **Complexity**: `L`

### Task M1-2: Tenant-Aware Auth Context & Cross-Tenant Protection
- **Current Implementation**: `backend/middleware/auth.ts` (`authenticate`) decodes `TokenPayload` (`userId`, `email`, `role`) without `organizationId`.
- **Required Changes**: Include `organizationId` in JWT payload (`services/jwt.ts`, `routes/auth.ts`) and `AuthRequest.user`. Add `requireTenant` middleware to scope queries by `req.user.organizationId` (allowing `ADMIN` super-admin override only when explicitly permitted).
- **Affected Files**: `backend/services/jwt.ts`, `backend/routes/auth.ts`, `backend/middleware/auth.ts`, `backend/routes/lms.ts`, `backend/routes/admin.ts`
- **Database / API / Frontend Impact**: JWT payload gains `organizationId`; cross-tenant ID access returns `403`.
- **Dependencies**: M1-1.
- **Acceptance Criteria**: Org A user cannot read/modify Org B courses, enrollments, or users.
- **Testing**: Cross-tenant isolation tests in `SECURITY_TEST_PLAN.md`.
- **Rollback**: Revert middleware & JWT payload changes.
- **Complexity**: `L`

### Task M1-3: Instructor Ownership Enforcement
- **Current Implementation**: `backend/routes/lms.ts` allows `ADMIN` on `POST /courses` and has unguarded `PUT/DELETE /courses/:id`, `POST /courses/:courseId/sections`, `POST /sections/:sectionId/lessons`.
- **Required Changes**: Protect course/section/lesson mutation routes with `authenticate` + `requireAdminOrInstructor`, verifying `course.instructor_id === req.user.userId` for non-admin instructors.
- **Affected Files**: `backend/routes/lms.ts`, `backend/middleware/role.ts`
- **Dependencies**: M1-2.
- **Acceptance Criteria**: Instructor A cannot edit/delete Instructor B's courses; Admin retains full access.
- **Rollback**: Revert route middleware.
- **Complexity**: `S`

### Task M1-4: Secure Object Storage Integration (S3 / Cloudflare R2)
- **Current Implementation**: `backend/routes/uploads.ts` stores files on local disk (`backend/uploads/`), which is ephemeral on Render.
- **Required Changes**: Add S3/R2 storage adapter (`@aws-sdk/client-s3`) when `S3_BUCKET` is configured, returning signed or CDN URLs, with local disk fallback for dev.
- **Affected Files**: `backend/routes/uploads.ts`, `backend/.env.example`
- **Dependencies**: None.
- **Acceptance Criteria**: Uploaded avatars, PDFs, and thumbnails persist across Render restarts.
- **Rollback**: Fall back to local `uploads/` storage.
- **Complexity**: `M`

---

## Milestone 2: Business Reliability (Payments, Certificates & Redis)

### Task M2-1: Razorpay Webhook Signature Verification & Idempotent Auto-Enrollment
- **Current Implementation**: `backend/routes/payments.ts` and `POST /api/plans/checkout` in `backend/routes/plans.ts`.
- **Required Changes**: Verify `x-razorpay-signature` using `crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)`, record `payment_id` idempotently, and auto-activate `enrollments` / `user_plan_access`.
- **Affected Files**: `backend/routes/payments.ts`, `backend/routes/plans.ts`
- **Dependencies**: M1-1.
- **Acceptance Criteria**: Duplicate webhook deliveries do not create duplicate enrollments; invalid signatures return `400`.
- **Rollback**: Disable webhook route / revert handler.
- **Complexity**: `M`

### Task M2-2: Persistent Certificate Records & QR Verification
- **Current Implementation**: `frontend/src/app/verify/[id]/page.tsx` renders static verification UI for any `[id]`.
- **Required Changes**: Add `certificates` table (`id`, `user_id`, `course_id`, `organization_id`, `issued_at`, `revoked_at`), `GET /api/lms/certificates/verify/:id`, and wire `/verify/[id]` to live DB lookup.
- **Affected Files**: `backend/schema.prisma`, `backend/routes/lms.ts`, `frontend/src/app/verify/[id]/page.tsx`
- **Dependencies**: M1-1.
- **Acceptance Criteria**: Valid certificate IDs show learner & course details; unknown/revoked IDs show invalid state.
- **Rollback**: Revert `/verify/[id]` to static fallback.
- **Complexity**: `M`

### Task M2-3: Production Redis (Upstash)
- **Current Implementation**: `backend/config/redis.ts` falls back to in-memory `Map` when `REDIS_URL` is absent.
- **Required Changes**: Provision Upstash Redis, set `REDIS_URL` on Render, and verify Socket.IO pub/sub + rate limiting.
- **Affected Files**: Render Environment Variables, `backend/config/redis.ts`
- **Dependencies**: None.
- **Acceptance Criteria**: `[DB] Redis connected` logged on Render without fallback warnings.
- **Rollback**: Unset `REDIS_URL` to use in-memory fallback.
- **Complexity**: `S`

---

## Milestone 3: Learning Infrastructure (SRS Streaming, Drip & Reordering)
- **M3-1**: Deploy external SRS / Nginx-RTMP server and configure `LIVE_RTMP_SERVER_URL` & `LIVE_HLS_PLAYBACK_URL` (`L`).
- **M3-2**: Add `order_index` drag-and-drop reordering endpoint (`PUT /api/lms/courses/:id/reorder`) and UI in `/admin/courses/[id]` (`M`).
- **M3-3**: Add `unlock_at` / `drip_days` on `sections` and `lessons` (`M`).

---

## Recommended Execution Sequence
1. **First Task**: **M1-3 (Instructor Ownership Enforcement)** + **M1-1 (Organization & Tenant Schema)** — low risk, immediate security win, and establishes the tenant foundation.
2. **M1-2**: Tenant-aware Auth & Query Scoping.
3. **M1-4**: S3/R2 Object Storage.
4. **M2-1 → M2-3**: Razorpay Webhooks, Certificates DB, Production Redis.
5. **M3-1 → M3-3**: External SRS, Reordering, Drip Content.
