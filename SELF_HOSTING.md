# Self-Hosting Twelve LMS (NG-LMS) on Your VPS

Twelve LMS is **100% free & MIT-licensed** for self-hosting on your own VPS, university server, or private cloud.

## Minimum VPS Requirements
- **OS:** Ubuntu 22.04 / 24.04 LTS (or any Linux with Docker)
- **CPU / RAM:** `2 vCPU`, `2 GB RAM` minimum (`4 GB RAM` recommended for exams)
- **Disk:** `20 GB SSD`
- **Software:** Docker Engine + Docker Compose v2

## Quick Start (5 Minutes)

### 1. Clone the Repository
```bash
git clone https://github.com/Mahendrakumar19/lms.git
cd lms
```

### 2. Create Your Environment File
```bash
cp .env.example .env
```
Edit `.env` and set strong random values for:
- `POSTGRES_PASSWORD`
- `JWT_SECRET` (generate with `openssl rand -hex 32`)
- `JWT_REFRESH_SECRET` (generate with `openssl rand -hex 32`)
- `FRONTEND_URL` (e.g. `https://lms.yourdomain.com`)
- `NEXT_PUBLIC_BACKEND_URL` (e.g. `https://api.yourdomain.com/api`)

### 3. Launch Everything with Docker Compose
```bash
docker compose up -d --build
```
This automatically starts:
- **PostgreSQL 16** (with persistent volume `pgdata`)
- **Redis 7** (with persistent volume `redisdata`)
- **Backend API + Socket.IO** on port `5000` (auto-runs `prisma db push`)
- **Next.js 16 Frontend** on port `3000`

### 4. Add Free HTTPS (Caddy Reverse Proxy Example)
```caddyfile
lms.yourdomain.com {
    reverse_proxy localhost:3000
}

api.yourdomain.com {
    reverse_proxy localhost:5000
}
```
Reload Caddy and you get automatic Let's Encrypt SSL certificates.

## Optional: Enable All 12 Code Arena Languages
JavaScript works out-of-the-box in the isolated local sandbox. To enable Python, C++, C, Java, Go, Rust, C#, Kotlin, TypeScript, PHP, and Ruby, set **one** of these in `.env` and run `docker compose up -d`:
- **Judge0 CE** (`JUDGE0_API_URL`, optional `JUDGE0_API_KEY`, `JUDGE0_API_HOST`)
- **Self-hosted Piston** (`CODE_RUNNER_URL=https://runner.yourdomain.com/api/v2/execute`)

> **Security Tip:** Always run untrusted multi-language compilers on a separate isolated Docker host/container — never directly on your LMS database server.

## Updating to Latest Version
```bash
git pull origin main
docker compose up -d --build
```

## Database Backup
```bash
docker compose exec postgres pg_dump -U nglms ng_lms > backup-$(date +%F).sql
```

## Need Help or Found a Bug?
Open an issue on [GitHub Issues](https://github.com/Mahendrakumar19/lms/issues).
