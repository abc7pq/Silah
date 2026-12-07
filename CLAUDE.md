# CLAUDE.md: read this first in every Silah session

Silah (صِلة) is an Arabic-first (RTL) loyalty-card SaaS for Saudi businesses, live at **https://silah.win**.
The owner is Abdulrahman (GitHub `abc7pq`). This file is loaded automatically by Claude Code; the full picture
(infrastructure, history, open findings, decisions) is in **[docs/PROJECT-STATE.md](docs/PROJECT-STATE.md)**. Read it
before any non-trivial work, and update it when something durable changes.

## Hard rules

1. **This repository is PUBLIC.** Never commit passwords, password hashes, TOTP secrets, API keys, private keys,
   database URLs, `.env*` files, `certs/`, or the owner's e-mail address. Refer to *where* a secret lives instead
   (e.g. "`ADMIN_TOTP_SECRET` in `app/.env.local` on the VPS").
2. **There is only one database: production** (Supabase project `silah-eu`). The PC, the tests and the seed all hit it.
   - `npm run seed` **wipes the database**: never run it now that production has real data.
   - Label any test data clearly and delete it afterwards. Deleting production rows needs the owner's own written yes.
   - The PC's `app/.env.local` has `SCHEDULER_DISABLED=1` on purpose: the PC must never run the scheduler against
     production. Never remove it.
3. **Claude cannot merge pull requests.** Open a PR from a `claude/...` branch; the owner merges it on GitHub.
4. **Deploying to the VPS needs the owner's explicit words** in that conversation (e.g. "deploy it"). Deploys run from
   the owner's PC (Remote Control / PC Claude Code with the `silah` SSH alias) as `ssh silah sudo /opt/silah/deploy.sh`.
   The cloud container cannot reach the VPS or the database.
5. **Never type the admin password into production or ask for it in chat.** Never paste secrets into a chat or log;
   if one leaks, rotate it.
6. `app/AGENTS.md`: this Next.js (16) has breaking changes from what you know; read `node_modules/next/dist/docs/`
   before writing Next code.
7. **Build-time env gotcha:** `NEXT_PUBLIC_*` values are inlined at build time, and any page that Next prerenders
   statically freezes whatever env it saw at build. `/admin` returned 404 after its env lines were added because it
   had been prerendered as 404; it is now `force-dynamic` (PR #2), so `ADMIN_*` changes need only
   `systemctl restart silah`. Any other env-dependent page needs `deploy.sh`, not a restart.
8. Timestamps in source are absolute instants (`Z` or `+03:00`); the server is UTC, users are in Riyadh.
9. Tailwind arbitrary values must not contain spaces (`rgba(14,59,67,.2)`, not `rgba(14, 59, 67, .2)`); ESLint fails on it.

## Where things are

| What | Where |
| --- | --- |
| App (Next.js 16, React 19, Prisma 6, Postgres) | [`app/`](app/), start with [`app/README.md`](app/README.md) |
| Server setup, deploy, DB, backups, wallets, `/admin` env | [`app/docs/DEPLOY.md`](app/docs/DEPLOY.md), [`app/docs/WALLETS.md`](app/docs/WALLETS.md) |
| History of every work round | [`docs/rounds/`](docs/rounds/) (latest: `CHANGES-ROUND11.md`; round 12 = `/admin`, PRs #1 and #2) |
| Product docs | [`docs/`](docs/) (SPEC, FEATURES, SCREENS, BRAND, GAPS, GLOSSARY-AR) |
| Owner's PC checkout | `C:\Users\Agent\Desktop\Silah` (Windows, device "msi"), started with `restart-dev.cmd` (port 3000) |
| Production | Hetzner VPS, `/opt/silah/repo`, systemd `silah.service`, Caddy TLS |

## Working style the owner expects

- Plain, short answers; lead with the result. The owner reviews reports before fixes ("reflect before improving").
- Each work round gets a report in `docs/rounds/CHANGES-ROUNDn.md`.
- Checks before a PR: `cd app && npx tsc --noEmit && npx eslint .`; unit tests `npm run test:unit`; e2e suites run on
  the server (see DEPLOY.md, "Running the test suites"). For local DB testing in a cloud container, start the
  container's own Postgres (`service postgresql start`) and use a throwaway database, never production.
