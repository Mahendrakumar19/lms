# LMS Feature Status Matrix

| Module | Feature | Status | Evidence (Files / Endpoints) | Remaining Work |
| --- | --- | --- | --- | --- |
| Auth | Registration & Login | IMPLEMENTED | `backend/routes/auth.ts`, `frontend/src/app/auth/login/page.tsx` | Add refresh token rotation |
| Auth | Password Reset & OTP | IMPLEMENTED | `backend/routes/auth.ts`, `frontend/src/app/auth/forgot-password/page.tsx` | Verify live Zoho SMTP keys in prod |
| Auth | Role & Plan RBAC | IMPLEMENTED | `backend/routes/plans.ts`, `frontend/src/app/admin/plans/page.tsx` | Enforce feature gates on all student routes |
| Multi-Tenant | Organizations & Tenant Isolation | NOT IMPLEMENTED | `backend/schema.prisma` (no `organizations` table) | Add `organizations` table & `organization_id` scoping |
| Courses | Course CRUD & Builder | IMPLEMENTED | `backend/routes/lms.ts`, `frontend/src/app/admin/courses/[id]/page.tsx` | Add course duplication & drag-drop ordering |
| Courses | Faculty Portal | IMPLEMENTED | `frontend/src/app/faculty/dashboard/page.tsx` | Scope `lms.ts` queries strictly by `instructor_id` |
| Content | Video, PDF, Quiz, Assignment | IMPLEMENTED | `frontend/src/app/admin/courses/[id]/page.tsx`, `backend/dbPostgres.ts` | Add drip scheduling & audio/SCORM |
| Media | File Upload & Storage | PARTIALLY IMPLEMENTED | `backend/routes/uploads.ts`, `frontend/src/components/ui/FileUploadInput.tsx` | Move from local `uploads/` to S3/R2 + signed URLs |
| Streaming | RTMP Credentials & Webhooks | PARTIALLY IMPLEMENTED | `backend/routes/lms.ts` (`/live-stream-credentials`, `/streaming/*`) | Connect external SRS/Nginx-RTMP server |
| Exams | Isolated Exam Conduct | IMPLEMENTED | `frontend/src/app/admin/exams/page.tsx`, `backend/routes/exams.ts` | — |
| Exams | Multi-Format Question Extractor | IMPLEMENTED | `backend/routes/exams.ts` (`/extract-questions`, `/import-set`) | Add OCR for scanned image PDFs |
| Exams | Test Centers & Auto-Allotment | IMPLEMENTED | `frontend/src/app/admin/test-centers/page.tsx` | — |
| Exams | Exam Security (SEB, Encryption) | IMPLEMENTED | `frontend/src/app/admin/exam-security/page.tsx`, `backend/dbPostgres.ts` | — |
| Certificates | Verification Page | PARTIALLY IMPLEMENTED | `frontend/src/app/verify/[id]/page.tsx` | Connect to `certificates` DB table & QR generator |
| Payments | Plan Checkout | PARTIALLY IMPLEMENTED | `backend/routes/plans.ts` (`/checkout`), `backend/routes/payments.ts` | Verify live Razorpay webhook signature in prod |
| CMS | Website CMS & Blogs | IMPLEMENTED | `frontend/src/app/admin/website/page.tsx`, `frontend/src/components/RichTextEditor.tsx` | — |
| Mobile / AI | Mobile App & AI Assistant | NOT IMPLEMENTED | — | Future phase |
