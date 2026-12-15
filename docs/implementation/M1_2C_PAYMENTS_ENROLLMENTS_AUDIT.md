# M1-2C: Payments & Enrollments Audit

## Scope Inspected
- `backend/routes/payments.ts`
- `backend/routes/lms.ts` (`enrollments`)
- `backend/schema.prisma` (`enrollments`, `payments`)

## Findings
1. `payments` and `enrollments` have `organization_id` columns (`DEFAULT 'default-org'`) and FKs to `organizations(id)`.
2. `POST /api/payments/webhook` signature verification depends on `RAZORPAY_WEBHOOK_SECRET` (not configured in local `.env`).
3. Enrollment and payment queries need explicit `organization_id` scoping so Org A cannot view Org B's payments or enroll Org A students into Org B's private courses.
