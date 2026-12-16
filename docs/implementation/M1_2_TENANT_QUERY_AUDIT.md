# M1-2 Tenant Query Audit

| Module / File | Query / Operation | Classification | Notes |
| --- | --- | --- | --- |
| `backend/routes/auth.ts` | Login, Register, OTP, `/me` | Tenant-scoped | Must embed & resolve `organization_id` from `users` |
| `backend/middleware/auth.ts` | `authenticate` | Tenant-scoped | Must attach trusted `organizationId` from DB |
| `backend/routes/lms.ts` | `GET/POST/PUT/DELETE /courses`, sections, lessons | Tenant-scoped | Scope by `organization_id` & `verifyCourseOwnership` |
| `backend/routes/lms.ts` | `enrollments`, `progress`, `analytics` | Tenant-scoped | Scope by `user_id` + `organization_id` |
| `backend/routes/admin.ts` | `users`, `courses`, `enrollments`, `audit` | Tenant-scoped / Platform-level | Super-admin vs Org-admin scoping |
| `backend/routes/payments.ts` | `payments`, Razorpay orders/webhooks | Tenant-scoped | Scope by `organization_id` |
| `backend/routes/exams.ts` | `exams`, `sessions`, `extract-questions` | Tenant-scoped | Scope by `organization_id` |
| `backend/routes/plans.ts` | `access_plans`, `user_plan_access` | Global/Platform-level + Tenant-scoped | Plans are platform-level; `user_plan_access` is user-scoped |
| `backend/socket/index.ts` | `/proctor`, `/admin`, `/chat` | Requires further investigation | Room joins must validate `organizationId` |

## Update 2026-12-16: roadmap completion

The rows above describe the code before the change. Current state: [FINAL_TENANT_SECURITY_AUDIT.md](FINAL_TENANT_SECURITY_AUDIT.md).
