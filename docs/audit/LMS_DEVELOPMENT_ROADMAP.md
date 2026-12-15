# LMS Development Roadmap

## P0 — Critical Blockers & Security
- **P0-1: Multi-Tenant `organizations` Schema & Isolation** (`L`)
  - Add `organizations` table to `backend/schema.prisma` and `organization_id` to `users`, `courses`, `enrollments`, `payments`, `access_plans`.
  - Enforce `req.user.organizationId` in all queries.
- **P0-2: S3 / Cloudflare R2 Media Storage** (`M`)
  - Replace local `backend/uploads/` disk storage (ephemeral on Render) with S3/R2 + signed URLs.
- **P0-3: Strict Instructor Ownership Enforcement** (`S`)
  - Ensure `INSTRUCTOR` / `FACULTY` can only edit/delete courses where `instructor_id === req.user.userId`.

## P1 — Essential LMS Functionality
- **P1-1: Live Razorpay Webhook Verification** (`M`)
  - Verify `POST /api/payments/webhook` end-to-end with Razorpay signature & auto-enrollment.
- **P1-2: Persistent Certificates Table & QR Verification** (`M`)
  - Create `certificates` table and wire `/verify/[id]` to real DB records.
- **P1-3: Production Redis (Upstash)** (`S`)
  - Set `REDIS_URL` on Render for persistent rate-limiting, Socket.IO pub/sub, and sessions.

## P2 — Advanced Functionality
- **P2-1: Drag-and-Drop Section/Lesson Reordering** (`M`)
- **P2-2: Drip Content & Prerequisite Rules** (`M`)
- **P2-3: External SRS / Nginx-RTMP Live Server Deployment** (`L`)

## P3 — Enterprise & Competitive Features
- **P3-1: SCORM 1.2 / LTI 1.3 Support** (`XL`)
- **P3-2: AI Study Assistant & Auto-Quiz Generator** (`L`)
- **P3-3: Mobile App (Flutter / React Native)** (`XL`)
