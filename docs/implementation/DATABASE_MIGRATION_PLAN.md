# Database Migration Plan

## 1. Existing Schema Summary
- **Prisma (`backend/schema.prisma`)**: `users`, `sessions`, `otps`, `courses`, `sections`, `lessons`, `enrollments`, `course_progress`, `quizzes`, `questions`, `assignments`, `assignment_submissions`, `payments`, `faculty`.
- **SQL Migrations (`backend/migrations/*.sql`)**: `audit_logs`, `system_settings`, `error_logs`, `online_exam_sessions`, `test_centers`, `invigilator_assignments`.
- **Runtime Tables (`backend/routes/plans.ts`)**: `access_plans`, `user_plan_access`.

## 2. Migration Strategy (Zero-Downtime, Backward-Compatible)
1. **Phase 1 (Additive)**:
   - Create `organizations` table (`id`, `name`, `slug`, `is_active`, `created_at`).
   - Add nullable `organization_id VARCHAR(64)` to `users`, `courses`, `enrollments`, `payments`, `access_plans`.
   - Add `certificates` table (`id`, `user_id`, `course_id`, `organization_id`, `issued_at`, `revoked_at`).
2. **Phase 2 (Backfill)**:
   - Insert default organization (`id = 'default-org'`, `slug = 'default'`).
   - `UPDATE <table> SET organization_id = 'default-org' WHERE organization_id IS NULL`.
3. **Phase 3 (Indexes)**:
   - Add composite indexes: `(organization_id, email)` on `users`, `(organization_id, type)` on `courses`, `(organization_id, user_id)` on `enrollments`.

## 3. Risks & Rollback
- **Risk**: Existing queries without `organization_id` would break if `NOT NULL` is enforced prematurely.
  - **Mitigation**: Keep `organization_id` nullable during Phase 1–2; enforce in application middleware first.
- **Rollback**: `ALTER TABLE <table> DROP COLUMN IF EXISTS organization_id;` (non-destructive to existing data).
