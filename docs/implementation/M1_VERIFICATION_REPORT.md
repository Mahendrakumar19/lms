# M1-1 and M1-3 Verification Report

**Audit Mode**: Verification only (no code, schema, or config modified).

---

## 1. M1-1: Organization Schema (`backend/dbPostgres.ts` L42–L54)

### Verified Findings
- **Idempotency**: `CREATE TABLE IF NOT EXISTS organizations`, `INSERT INTO organizations ... ON CONFLICT (id) DO NOTHING`, and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS organization_id VARCHAR(64) DEFAULT 'default-org'` are idempotent and safe to re-run.
- **Columns Present**: `organization_id` is added to `users`, `courses`, `enrollments`, and `payments` with `DEFAULT 'default-org'`, safely backfilling existing records.

### Missing Constraints / Risks
1. **No Foreign Key Constraint**: `organization_id` does not yet have `REFERENCES organizations(id)`.
2. **No Indexes**: `CREATE INDEX` on `organization_id` for `users`, `courses`, `enrollments`, and `payments` is not yet added.
3. **Prisma Sync**: `backend/schema.prisma` does not yet define `model organizations` or `organization_id` fields.

**M1-1 Status**: **PARTIALLY COMPLETE** (schema & backfill idempotent; FK constraints, indexes, and Prisma model sync remain).

---

## 2. M1-3: Instructor Ownership Enforcement (`backend/routes/lms.ts` L221–L254, `backend/routes/admin.ts` L489–L585)

### Verified Findings
- **Authentication**: `PUT /api/lms/courses/:id` (L222) and `DELETE /api/lms/courses/:id` (L240) require `authenticate` (401 when unauthenticated).
- **Admin Access**: `role === 'ADMIN'` bypasses ownership check as intended.
- **Identity Source**: Uses `req.user?.userId` from verified JWT, never `req.body.instructorId`.
- **Admin Routes**: `backend/routes/admin.ts` (`PUT /lms/courses/:id` L489, `DELETE /lms/courses/:id` L519) is protected by `requireAdmin` at the router level.

### Missing Checks / Security Gaps
1. **404 vs 403 on Non-Existent Course**: When `!existing`, non-admin receives `403` instead of `404`.
2. **Legacy Null `instructorId`**: `(existing.instructorId && existing.instructorId !== req.user?.userId)` evaluates to falsy when `instructorId` is `null`, allowing any authenticated non-admin to edit/delete unassigned courses.
3. **Section/Lesson Routes**: `POST /courses/:courseId/sections` (L244) and `PUT/DELETE /sections/:sectionId`, `POST/PUT/DELETE /lessons/:lessonId` in `lms.ts` do not yet enforce `authenticate` + course ownership.

**M1-3 Status**: **PARTIALLY COMPLETE** (course `PUT`/`DELETE` protected; `404` handling, `null` `instructorId` guard, and section/lesson ownership remain).

---

## 3. Security Test Cases

| ID | Scenario | Expected | Current Behavior | Status |
| --- | --- | --- | --- | --- |
| ST-01 | Admin updates another instructor's course | `200 OK` | `200 OK` | PASS |
| ST-02 | Instructor A updates Instructor B's course | `403 Forbidden` | `403 Forbidden` | PASS |
| ST-03 | Instructor A deletes Instructor B's course | `403 Forbidden` | `403 Forbidden` | PASS |
| ST-04 | Unauthenticated `PUT/DELETE /api/lms/courses/:id` | `401 Unauthorized` | `401 Unauthorized` | PASS |
| ST-05 | Instructor submits forged `instructorId` in body | Ignored; uses `req.user.userId` | Uses `req.user.userId` | PASS |
| ST-06 | Non-admin updates non-existent course | `404 Not Found` | `403 Forbidden` | FAIL |
| ST-07 | Non-admin updates course with `instructorId = null` | `403 Forbidden` | Allowed | FAIL |
| ST-08 | Course belonging to another organization | `403 Forbidden` | Not enforced yet (M1-2) | PENDING M1-2 |
