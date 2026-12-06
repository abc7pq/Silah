# Production health check — 6 December 2026, 22:00–22:30 Riyadh

Run on the live server (https://silah.win, Hetzner CAX11) right after round 9 moved the database to Supabase Postgres,
on the owner's instruction to "make sure everything is perfect and running, fix everything". Method: read-only audit
first (server, Supabase project, live site, repository), fixes applied while the round 9 session finished its e2e run
in the same folder, then the whole site re-verified.

## Summary

**Everything runs. Five things were wrong and are fixed; one needs the owner's attention (SSH access from other
devices).**

| Area | Result |
| --- | --- |
| Site (https://silah.win) | 20 public routes swept: landing, login, sign-up, password reset, legal pages, four showcase join pages, scanner → 200; `/dashboard` → 307 to login; unknown slug → 404 page; `www` → 301 apex; `http` → 308 https. HSTS, CSP, nosniff, DENY framing present. Let's Encrypt certificate valid to 2027-03-06. HTML served gzip (375 KB → 46 KB). First byte ≈ 0.4 s from Riyadh, of which ≈ 0.26 s is the TLS handshake. Browser console clean on landing, join and sign-up at phone and desktop width |
| App service | `silah.service` active, bound to 127.0.0.1:3000, `TZ=Asia/Riyadh`; scheduler ticking every 60 s (0.5–1.5 s per tick on Postgres, 0 failed jobs); 0 errors in the journal after the fixes |
| Database (Supabase, Frankfurt) | Postgres 17.12; 3 Prisma migrations applied, `migrate status` clean; 26 tables, all with RLS; API roles hold no grants and the Data API is off; 11 of 60 connections in use; ≈ 42 ms per query from the server; 15 MB. Content: the showcase merchant with its 8 landing cards and **one real visitor card** (joined from the live site at 21:50 Riyadh) — the README demo merchant and every `*.silah.test` merchant are gone |
| Backups | `silah-backup.timer` nightly 03:00 UTC → `pg_dump` through the session pooler; run by hand now: 26 tables, 73 KB gzip; the pre-migration SQLite file is kept beside them |
| Server | load 1.3 (e2e run in progress at the time), 27 % disk, 0 pending apt updates, `unattended-upgrades` active, NTP synced, `ufw` 22/80/443 |
| Repository | `main` clean and pushed; `git grep` finds no connection string or Supabase secret outside `.env.example` |

## What was wrong, and the fix

1. **Row Level Security was off on all 26 tables (Supabase: critical).** The app's role (`postgres`, table owner,
   `BYPASSRLS`) is the only client and the API roles already had no grants, so nothing was readable in practice — but
   one accidental `GRANT` would have exposed every row through the REST API. Fixed: RLS enabled everywhere with no
   policies, grants and default privileges revoked from `anon` / `authenticated` (applied live through the Supabase MCP
   and committed as Prisma migration `20261206230000_rls_all_tables` by the round 9 session). Security advisor: 0 issues.
2. **The update script built into the live `.next` while `next start` served from it.** The journal showed `Invariant:
   client reference manifest for route "/dashboard" does not exist` and `MissingStaticPage /500` during the 17:36 build:
   requests arriving mid-build failed. Fixed: `deploy/deploy.sh` builds into `.next.new`, applies migrations, then swaps
   the folder in with two renames right before the restart; `next.config.ts` keeps type-checking for that folder
   (only `.next-*` side builds skip it). Verified: the next deploy produced 0 app errors and 0 Caddy 5xx.
3. **Root password login over SSH was open, with 4,447 failed attempts logged in one day.** Fixed: `fail2ban` (sshd
   jail, 5 failures in 10 minutes → 1 hour ban; it banned its first address within a minute) and key-only SSH
   (`PasswordAuthentication no`, `PermitRootLogin prohibit-password`, `MaxAuthTries 4`). Verified: key login works,
   password login answers `Permission denied (publickey)`.
4. **`Manager.locationId` had no covering index** (Supabase performance lint). Fixed: `@@index([locationId])` +
   migration `20261206233000_manager_location_idx`, applied by the deploy.
5. **The deploy notes still named the deleted Singapore project.** Fixed in `app/docs/DEPLOY.md`, which now also
   documents the swap, the hardening and the RLS posture.

Also checked and fine: Postgres logs (no errors; only DDL statements logged), Caddy errors (all `connection refused`
during the six restarts of the day plus a few client aborts — none since the swap-based deploy), no manifest referenced
by the landing page (the root `/manifest.webmanifest` 404 is harmless; manifests are per card), `/500` and `/404`
static pages present in the build.

## Owner's attention

- **SSH from another device.** Only this PC's key is in `/root/.ssh/authorized_keys`. From anywhere else, use the
  Hetzner web console (password still works there) or add another public key to that file.
- The Supabase advisor's remaining notes are informational: "RLS enabled, no policy" on every table is the intended
  posture (no API client exists), and four "unused" indexes are simply new.
- ~~Apple / Google Wallet still need the real credentials~~ — **update, same night:** Google Wallet is connected
  (publishing under review); Apple waits for the owner's certificate. See `CHANGES-ROUND10.md`.
