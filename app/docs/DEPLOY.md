# Deploying Silah on a VPS

How the production server is set up (first done 2026-12-06 on a Hetzner CAX11, Ubuntu 26.04 arm64, 2 vCPU / 4 GB), and
how to update it. Everything here is a plain Ubuntu box: no Docker, no third-party package repositories.

## Layout on the server

| What | Where |
| --- | --- |
| Source checkout (branch `main` of `abc7pq/Silah`) | `/opt/silah/repo` (owner `silah`, a system user with no password) |
| The app | `/opt/silah/repo/app` |
| Production env | `/opt/silah/repo/app/.env` (only `DATABASE_URL`, read by the Prisma CLI) and `.env.local` (everything else, read by Next). Both `chmod 600`, never committed |
| SQLite database | `/var/lib/silah/silah.db` (+ `-wal` / `-shm`, WAL mode) |
| Nightly backups | `/var/lib/silah/backups/silah-YYYY-MM-DD.db` (14 kept; `sqlite3 .backup`, consistent while the app runs) |
| App service | `systemd` unit `silah.service`: `next start -H 127.0.0.1 -p 3000` as user `silah`, `TZ=Asia/Riyadh`, restarts on failure, starts at boot, `ProtectSystem=strict` with write access only to the checkout and `/var/lib/silah` |
| Reverse proxy and TLS | Caddy (`/etc/caddy/Caddyfile`): `silah.win` with automatic Let's Encrypt TLS, `www` → apex, the bare IP on http; `TRUSTED_PROXY_HOPS=1` so the app reads the client address and `https` from Caddy's forwarded headers |
| Firewall | `ufw`: OpenSSH, 80, 443 only |

Secrets are generated on the server (`AUTH_SECRET`, `SCHEDULER_TICK_SECRET`, the VAPID key pair with `web-push`). Wallet
credentials (Apple certificate, Google service account) are not installed: install them with `npm run wallet:install`
as described in [WALLETS.md](WALLETS.md) once the server has an https domain, then restart the service.

The seed ran once so the landing page's «جرّبها» showcase cards exist (merchant `showcase@silah.local`, random password).
The demo merchant from the README (`demo@silah.sa`, a published password) was deleted right after seeding; the first real
merchant signs up at `/signup`.

## Update to the latest `main`

```bash
sudo /opt/silah/deploy.sh
```

The script (also kept in this repository as [`deploy/deploy.sh`](../../deploy/deploy.sh)) does, as user `silah`:
`git pull --ff-only` → `npm ci` → `prisma migrate deploy` → `next build` → `systemctl restart silah`, and prints the
build id and the service status. A failed build leaves the running service untouched.

## Useful commands

```bash
systemctl status silah            # service state, recent log lines
journalctl -u silah -f            # live application log (scheduler ticks, requests)
systemctl reload caddy            # after editing /etc/caddy/Caddyfile
sqlite3 /var/lib/silah/silah.db ".tables"
```

## Domain and https

Since 2026-12-06 evening the site is served at **https://silah.win** (A records for the apex and `www` point at the
server; no AAAA record). `/etc/caddy/Caddyfile` has three sites: `silah.win` (Caddy obtained the Let's Encrypt
certificate itself and renews it), `www.silah.win` (permanent redirect to the apex, so cookies, passes and push have one
origin), and `http://167.235.253.163` (the bare IP stays on plain http; no certificate is possible for an IP). Plain
`http://silah.win` is redirected to https by Caddy. `NEXT_PUBLIC_APP_URL="https://silah.win"` is set in `.env.local`
(inlined at build time, so a change needs `sudo /opt/silah/deploy.sh`), and the app sends HSTS because Caddy forwards
`X-Forwarded-Proto: https`.

To move to another hostname: update DNS, replace the hostname in the Caddyfile, set `NEXT_PUBLIC_APP_URL`, then
`sudo /opt/silah/deploy.sh` and `systemctl reload caddy`.

## Database: why SQLite here, and when to move

SQLite in WAL mode on the same disk is the right fit for one server: no network round trip per query (the dashboard home
runs about thirty small queries), the app's raw statistics queries are written for it, and round 7 measured 5,000
customers / 100,000 transactions answering in well under a second. What it lacks is off-site durability, which the nightly
backup covers locally; copy `/var/lib/silah/backups/` to a Storage Box or object storage for an off-site copy (or run
Litestream for continuous replication).

Move to Postgres (Supabase or a managed instance) when there is more than one app server, when point-in-time recovery
must be managed for you, or when a team needs to browse the data in a hosted UI. That is a round of its own: a new
migration baseline, the six raw SQLite queries in `src/components/dashboard/stats.ts` rewritten, and the full
verification set re-run.

## Lessons from the first deployment (2026-12-06)

- **Zone-less ISO strings are a hydration bug waiting for a UTC server.** `new Date("2026-12-31T23:59:59")` is parsed in
  the machine's zone: the server (UTC) printed «01/01/2027» where a Riyadh browser printed «31/12/2026», and React threw
  error #418 on every page that shows the landing samples. Sample dates now carry `+03:00`; the service also runs with
  `TZ=Asia/Riyadh`, but the rule stands: timestamps in source are absolute instants (`Z` or `+03:00`).
- **`prisma migrate deploy` cannot write while the app holds the SQLite file** («database is locked»). The update script
  builds first, then stops the service only when `prisma migrate status` reports a pending migration.
- **Prisma Client does not read `.env`** (the CLI does): every `node` invocation outside Next gets `DATABASE_URL` from
  the environment, and the systemd unit sets it explicitly.
- The browser pane's console buffer is cumulative across navigations: judge a page in a fresh tab.
