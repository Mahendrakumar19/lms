# Final Deployment Readiness

**Date:** 2026-12-16
**Verdict: not ready for a SaaS beta yet.** Tenant isolation is ready. The blockers below are configuration, database and payment items.

## 1. Blockers
| # | Blocker | Done when |
|---|---|---|
| 1 | The master key is the published default | A new key is set, or the variable is removed, in every environment |
| 2 | Demo accounts with published passwords in existing environments | Passwords changed or accounts deleted |
| 3 | Working Razorpay keys and `RAZORPAY_WEBHOOK_SECRET` | One real test payment, webhook and refund succeed |
| 4 | Closed 2026-12-17: missing tables | Migrations fixed and applied locally |
| 5 | Certificate verification in staging | Print or open a QR code, verify the matching certificate, and repeat after revocation |
| 6 | M1-2E and M1-2F have no definition | Their scope is written down, or they are dropped |

## 2. Before going live
- Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL` and the database and Redis settings.
- Create a `super_admin` user, then set `PLATFORM_ADMIN_STRICT=true`.
- New database: run `npm run db:bootstrap`, then start the server; it applies the SQL files. `prisma db push` reports data loss when the database holds tables that Prisma does not know. Do not accept that on a database with data.
- Existing database: take a backup. Start once and read the log for `[DB] Migration ... note:` lines, because startup continues after a failed migration.
- Set `SEED_ADMIN_PASSWORD` for the first start only, then change that password.
- Keep the API behind the proxy.

## 3. Checked
| Check | Result |
|---|---|
| Backend and frontend builds | PASS |
| Production-mode start without `SEED_ADMIN_PASSWORD` | PASS: no account created |
| Production-mode start with it | PASS: admin only; password not in the log |
| Migration 007 run twice | PASS |
| `.env` is not in git | PASS |
| Real payment, email, SMS, load, backup and restore | NOT RUN |

## 4. Open risks
See section 4 of [FINAL_TENANT_SECURITY_AUDIT.md](FINAL_TENANT_SECURITY_AUDIT.md).

## 5. Update 2026-12-17
The missing tables are no longer a blocker: the migrations were fixed and applied to the local database. The admission exam for students and the live-class addresses now work (risks 12 and 15 closed).

Before a real admission exam:
- The paper is the first quiz with questions in the exam's course. Check that it is the right one.
- Shift times are read as Indian time; set `EXAM_TIME_ZONE` for another zone.
- `exam.result.immediate` is on by default, so students see a provisional score right after submitting. Turn it off to hold scores until results are published.
- The exam page reports tab switches, copy and paste, developer tools and whether the camera is on. It does not detect faces or record video.
- Test once on an exam computer with a camera.
