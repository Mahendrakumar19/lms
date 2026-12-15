# Regression Test Plan

## 1. Core Flows That Must Remain Working
- **RT-01 Auth**: `POST /api/auth/login` for `admin@twelveedu.com`, `faculty@twelveedu.com`, `student@twelveedu.com` returns `200` + valid JWT.
- **RT-02 Public Catalog & CMS**: `GET /api/lms/courses`, `GET /api/plans`, `GET /api/admin/website/public` return `200`.
- **RT-03 Course Builder**: Admin/Faculty creates Course → Section → Video/PDF Lesson → RTMP credentials → Delete test section.
- **RT-04 Exam Conduct**: Admin creates Exam in `/admin/exams` → Extracts questions (`POST /api/exams/extract-questions`) → Imports set (`POST /api/exams/import-set`) → Configures Test Center.
- **RT-05 Frontend Build**: `npm --prefix frontend run build` exits with code `0` and zero TypeScript errors.
- **RT-06 Backend Build**: `npm --prefix backend run build` exits with code `0`.
