<div align="center">

# Twelve LMS (NG-LMS)

**Open-Source Multi-Tenant LMS, High-Stakes Online Exam Engine & Competitive Coding Arena**

Built to combine the best of **Coursera** (structured courses & certificates), **TCS iON** (proctored exams, shifts & test centers), and **LeetCode** (unlisted DSA Code Arena beta) inside one white-label SaaS platform.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-twelvelms.vercel.app-0F172A?style=for-the-badge&logo=vercel)](https://twelvelms.vercel.app)
[![Backend](https://img.shields.io/badge/API-lms--lk4g.onrender.com-2563EB?style=for-the-badge&logo=render)](https://lms-lk4g.onrender.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge)](LICENSE)
[![Self-Host Free](https://img.shields.io/badge/Self--Host-Docker%20Compose-2496ED?style=for-the-badge&logo=docker)](SELF_HOSTING.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-6366F1?style=for-the-badge)](CONTRIBUTING.md)

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-Node.js-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Upstash-DC382D?logo=redis&logoColor=white)

</div>

---

## Why Twelve LMS?

Most open-source LMS repos stop at basic video playlists and single-tenant quizzes. **Twelve LMS** is built from day one for real organizations, coaching institutes, universities, and enterprises:

- **True Multi-Tenancy** — Separate organization portals (`/org/[slug]`), custom slugs, join codes, live dashboard themes (`Midnight`, `Aurora`, `Sunset`), custom branding/logo, tenant CMS, and persistent 2-layer footer.
- **High-Stakes Exam Operations** — Dynamic Exam Builder, Question Bank with CSV import & images, shift/session scheduling, test center management, invigilator workflows, real-time Socket.IO proctoring, and strict result evaluation.
- **Courses, Access Codes & Certificates** — Structured lessons, drip rules, live classes, Razorpay payments + verified webhooks, course access codes, and verifiable certificates (`/verify/[id]`).
- **BYOK Integrations Vault & Public API** — Encrypted per-tenant secrets (`Razorpay`, `Brevo`, `S3/Backblaze B2`, `Gemini`), `/api/v1` REST API, and HMAC-signed outbound webhooks.
- **Code Arena *(Unlisted Open Beta)*** — LeetCode × takeUforward–style DSA practice sheet, **Monaco Editor** (VS Code engine) split-screen IDE, hidden test cases, editorial notes, bookmarks, personal revision notes, feedback modal, and **12-language runner architecture** (`JavaScript` live sandbox out-of-the-box; `TypeScript`, `Python`, `C++`, `C`, `Java`, `Go`, `Rust`, `C#`, `Kotlin`, `PHP`, `Ruby` ready via Judge0 CE or self-hosted Piston).

---

## Live Links

| Module | URL | Status |
| --- | --- | --- |
| Main Platform | https://twelvelms.vercel.app | Live |
| Courses Catalog | https://twelvelms.vercel.app/courses | Live |
| Exam Portal | https://twelvelms.vercel.app/exams | Live |
| Code Arena (Unlisted Beta) | https://twelvelms.vercel.app/coding | Open Testing |
| Code Arena Admin | https://twelvelms.vercel.app/admin/coding | Admin |

---

## Architecture

```mermaid
flowchart LR
    U[Students / Admins / Invigilators] --> FE[Next.js 16 Frontend<br/>Vercel]
    FE -->|REST + JWT| BE[Express + TypeScript API<br/>Render]
    FE -->|Socket.IO| WS[Real-Time Namespaces<br/>/proctor /admin /chat /live-exam]
    BE --> PG[(PostgreSQL<br/>Prisma + SQL)]
    BE --> RD[(Redis / Upstash<br/>Rate Limit & Cache)]
    BE --> S3[(Backblaze B2 / S3<br/>Media & Logos)]
    BE --> EM[Brevo Email API<br/>OTP & Alerts]
    BE --> RZ[Razorpay<br/>Payments & Webhooks]
    BE -.->|Optional Runner| J0[Judge0 CE / Piston<br/>11+ Extra Languages]
```

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React, TypeScript, Tailwind CSS, Lucide Icons, `Plus Jakarta Sans`
- **Backend:** Node.js, Express, TypeScript, Socket.IO, Zod, Prisma ORM
- **Data & Infra:** PostgreSQL, Redis (Upstash TLS supported), Backblaze B2 (S3-compatible private storage), Brevo REST API
- **Code Execution:** Local isolated Node `vm` sandbox for JavaScript; pluggable Judge0 CE / Piston support for multi-language evaluation

---

## Free Forever Self-Hosting (1-Command VPS Deploy)

Run your own private, unlimited Twelve LMS on any VPS (`2 vCPU / 2–4 GB RAM`) for free under the MIT License:

```bash
git clone https://github.com/Mahendrakumar19/lms.git
cd lms
cp .env.example .env   # set POSTGRES_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET
docker compose up -d --build
```

See the complete guide in [SELF_HOSTING.md](SELF_HOSTING.md) (HTTPS with Caddy, backups, updates, and optional multi-language code runner setup).

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+
- PostgreSQL database
- Redis (optional — backend continues cleanly if unavailable)

### 1. Clone & Install

```bash
git clone https://github.com/Mahendrakumar19/lms.git
cd lms

npm --prefix backend install
npm --prefix frontend install
```

### 2. Configure Environment

Create `backend/.env` with your local credentials (never commit `.env` files):

```env
PORT=5000
DATABASE_URL=postgresql://user:password@localhost:5432/ng_lms
JWT_SECRET=replace-with-a-strong-random-secret
JWT_REFRESH_SECRET=replace-with-another-strong-secret
FRONTEND_URL=http://localhost:3000

# Optional integrations
REDIS_URL=redis://localhost:6379
RAZORPAY_WEBHOOK_SECRET=your-webhook-secret
BREVO_API_KEY=your-brevo-api-key

# Optional: Enable Python, C++, C, Java, Go, Rust, C#, Kotlin, TS, PHP, Ruby in Code Arena
# Option A: Judge0 CE (RapidAPI or self-hosted)
# JUDGE0_API_URL=https://judge0-ce.p.rapidapi.com
# JUDGE0_API_KEY=your-rapidapi-key
# JUDGE0_API_HOST=judge0-ce.p.rapidapi.com
# Option B: Self-hosted Piston
# CODE_RUNNER_URL=https://your-piston-host/api/v2/execute
```

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_BACKEND_URL=http://localhost:5000/api
```

### 3. Build & Run

```bash
# Backend
npm --prefix backend run build
npm --prefix backend run start

# Frontend (in another terminal)
npm --prefix frontend run dev
```

Open `http://localhost:3000` (and `http://localhost:3000/coding` for the Code Arena beta).

---

## Repository Structure

```text
.
├── backend/
│   ├── config/          # Database, Redis, S3 storage setup
│   ├── middleware/      # Auth, RBAC, rate limiter, exam intake
│   ├── routes/          # Admin, LMS, exams, coding, integrations, payments, uploads, v1 API
│   ├── services/        # Email (Brevo), tenant helpers, webhooks
│   └── server.ts        # Express + Socket.IO entrypoint
├── frontend/
│   └── src/
│       ├── app/         # App Router pages (/, /org/[slug], /admin, /student, /coding, /exams)
│       ├── components/  # Layout, UI & shared components
│       └── services/    # Typed API client (api.ts)
└── load-tests/          # Exam burst & concurrency testing scripts
```

---

## Help Wanted — Good First Contributions

We welcome bug reports, security reviews, performance improvements, and PRs! Great places to start:

- **Code Arena IDE Enhancements:** Add custom stdin/stdout scratchpad, Vim keybindings toggle, and saved code drafts per language.
- **Multi-Language Test Harnesses:** Add typed JSON input/output harnesses for C++, Java, Go, and Rust problems.
- **Accessibility & Mobile UX:** Audit responsive layouts across `/coding`, `/exams`, and `/student/dashboard`.
- **Automated Tests:** Expand unit/integration tests for tenant isolation, RBAC, and exam submissions.
- **Documentation:** Add Docker Compose one-command local setup (PostgreSQL + Redis + Judge0 CE).

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.

---

## Security

Please report security issues (especially auth, tenant isolation, payment/webhook verification, or code execution sandbox bugs) responsibly — see [SECURITY.md](SECURITY.md).

---

## Support the Project

If Twelve LMS helps you learn, build, or ship faster:

1. **Star this repository** to help other developers discover it.
2. **Fork it** and experiment with your own features or custom runner setup.
3. **Open an issue** when you spot bugs, UX friction, or missing capabilities.

## License

Released under the [MIT License](LICENSE).
