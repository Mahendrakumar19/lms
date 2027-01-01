# Security Policy

We take the security of Twelve LMS (NG-LMS) seriously — especially around multi-tenant isolation, authentication, online exams, payments, and code execution.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for sensitive security vulnerabilities such as:
- Cross-organization (tenant) data access or privilege escalation
- Authentication / JWT / RBAC bypass
- Payment or webhook signature bypass
- Remote code execution or sandbox escapes
- Exposed credentials or secrets

Instead, report it privately to the repository maintainer via GitHub Security Advisories (**Security → Report a vulnerability** on https://github.com/Mahendrakumar19/lms) or email the project maintainer listed on the GitHub profile.

Please include:
1. A clear description of the issue and affected endpoint/file.
2. Minimal steps to reproduce.
3. Potential impact (e.g., cross-tenant leak, auth bypass).

## Best Practices for Contributors & Self-Hosters

- Never commit `.env` or `.env.production` files.
- Always configure `RAZORPAY_WEBHOOK_SECRET` in production; webhooks fail closed if missing.
- For multi-language execution in Code Arena, use an isolated external sandbox (**Judge0 CE** or **self-hosted Piston** in Docker) — never run untrusted user code directly on your application server.
