# Contributing to Twelve LMS (NG-LMS)

Thank you for helping improve Twelve LMS! Bug reports, UX feedback, docs, tests, and pull requests are all welcome.

## How to Contribute

1. **Fork** the repository on GitHub and clone your fork locally.
2. **Create a branch** for your change:
   ```bash
   git checkout -b feat/your-feature-name
   ```
   Use prefixes like `feat/`, `fix/`, `docs/`, `test/`, or `refactor/`.
3. **Keep changes focused** and avoid modifying unrelated modules.
4. **Never commit secrets** (`.env`, `.env.production`, API keys, tokens, or credentials).
5. **Verify both builds pass** before opening a PR:
   ```bash
   npm --prefix backend run build
   npm --prefix frontend run build
   ```
6. **Commit & push** using clear conventional messages (`feat: ...`, `fix: ...`, `docs: ...`).
7. **Open a Pull Request** describing *what* changed, *why*, and *how* you tested it (attach screenshots for UI changes).

## Security & Multi-Tenancy Guidelines

When touching backend routes or SQL queries:
- Always derive `organization_id` from authenticated server-side context (`orgOf(req)`), never from client request bodies or query strings.
- Keep organization-admin privileges strictly separated from global super-admin privileges.
- Do not weaken authentication, RBAC, payment signature verification, or webhook verification.
- Never execute untrusted user code directly on the host machine via `child_process`.

## Testing Code Arena Beta

The unlisted Code Arena lives at:
- `/coding` — DSA problem sheet, filters, bookmarks, progress tracking
- `/coding/[slug]` — Split-screen IDE, editorial, personal notes, feedback modal
- `/admin/coding` — Problem & contest management

You can submit bugs or test-case issues directly from the **Feedback** button inside the IDE or via [GitHub Issues](https://github.com/Mahendrakumar19/lms/issues).

## Need Help?

Open a GitHub Issue with the **Feature Request** or **Bug Report** template and we will respond as soon as possible.
