# Deploying Silah on a VPS

How the production server is set up (first done 2026-12-06 on a Hetzner CAX11, Ubuntu 26.04 arm64, 2 vCPU / 4 GB), and
how to update it. Everything here is a plain Ubuntu box: no Docker, no third-party package repositories.

## Layout on the server

| What | Where |
| --- | --- |
| Source checkout (branch `main` of `abc7pq/Silah`) | `/opt/silah/repo` (owner `silah`, a system user with no password) |
| The app | `/opt/silah/repo/app` |
| Deploy script | `/opt/silah/deploy.sh` (root, mode 750): a copy of [`deploy/deploy.sh`](../../deploy/deploy.sh) installed by hand. The deploy never updates it (a repo commit must not gain root by itself) and prints a `NOTE:` when the repository copy differs; see «Update to the latest main» |
| Production env | `/opt/silah/repo/app/.env` (`DATABASE_URL` + `DIRECT_URL`: read by the Prisma CLI, by `deploy.sh` and, as `EnvironmentFile`, by the systemd unit) and `.env.local` (everything else, read by Next). Both owned by `silah`, `chmod 600`, never committed |
| Database | **Supabase Postgres** since round 9 (project `ovjjwhoyvbdaegeutbmc`, Frankfurt / eu-central-1): the app connects through the transaction pooler (port 6543, `pgbouncer=true`), migrations and backups through the session pooler (port 5432). See "Database" below |
| Old SQLite file | `/var/lib/silah/silah.db` (+ `-wal` / `-shm`) and `/var/lib/silah/backups/silah-2026-12-06.db`: kept as the pre-migration backup, no longer read by anything |
| Nightly backups | `/var/lib/silah/backups/silah-YYYY-MM-DD.sql.gz` (14 kept; `pg_dump` through the session pooler, `silah-backup.timer` at 03:00 UTC; [`deploy/backup.sh`](../../deploy/backup.sh)) |
| App service | `systemd` unit `silah.service` ([copy](../../deploy/silah.service)): `next start -H 127.0.0.1 -p 3000` as user `silah`, `TZ=Asia/Riyadh`, `EnvironmentFile=/opt/silah/repo/app/.env`, restarts on failure, starts at boot, `ProtectSystem=strict` with write access only to the checkout and `/var/lib/silah` |
| Reverse proxy and TLS | Caddy (`/etc/caddy/Caddyfile`, copy in `deploy/Caddyfile`): `silah.win` with automatic Let's Encrypt TLS, `encode gzip` and (round 40) `request_body { max_size 4MB }` (zstd tried in round 21 and reverted: larger JS than gzip on Caddy 2.6), `www` → apex, the bare IP on http; `TRUSTED_PROXY_HOPS=1` so the app reads the client address and `https` from Caddy's forwarded headers |
| Firewall and SSH | `ufw`: OpenSSH, 80, 443 only. `fail2ban` (sshd jail: 5 failures in 10 min → 1 h ban; 4,447 password attempts were logged on 2026-12-06 alone). SSH is **key-only** (`/etc/ssh/sshd_config.d/10-silah-hardening.conf`: `PasswordAuthentication no`, `PermitRootLogin prohibit-password`); the owner's key is in `/root/.ssh/authorized_keys`, the Hetzner web console is the password fallback |

Secrets are generated on the server (`AUTH_SECRET`, `SCHEDULER_TICK_SECRET`, the VAPID key pair with `web-push`).

**Wallet credentials (2026-12-06).** Installed with `npm run wallet:install` ([WALLETS.md](WALLETS.md)); the files live
in `app/certs/` (git-ignored, mode 600, owner `silah`) and `.env.local` points at them.

| Wallet | State | Details |
| --- | --- | --- |
| Google | **Connected** — `wallet:preflight -- --live` → `google: READY` on the server and on the owner's PC | Issuer `3388000000023256076` in the Pay & Wallet Console business "Silah"; Cloud project `silah-wallet`, service account `silah-wallet@silah-wallet.iam.gserviceaccount.com` (no IAM roles, *Developer* in the console), key `certs/google-service-account.json`. **Publishing access granted 2026-12-07** (requested 2026-12-06): every customer can save passes. Nothing changed on the server: classes are inserted with `reviewStatus: "UNDER_REVIEW"` and Google approves them; both production classes read `approved` on 2026-12-07 |
| Apple | **Connected (2026-12-07)** — `wallet:preflight -- --live` → `apple: READY`, APNs accepts the certificate | Pass Type ID `pass.win.silah.loyalty` ("Silah Loyalty Card"), team `2AZD7872J5`; certificate "Silah Pass" **expires 2028-01-06** (renew before then: new certificate on the same Pass Type ID from a new CSR, then the same install command). The private key and CSR were generated on the server (`certs/pass-key.pem`, `certs/pass.csr`; the key never leaves it); installed with `sudo -u silah npm run wallet:install -- --apple-cert certs/pass.cer --apple-key certs/pass-key.pem --fetch-wwdr` (env sourced, as in Testing), then `systemctl restart silah`. A live `.pkpass` from `/api/pass/{serial}/apple` verifies (CMS) against WWDR G4 with the Pass Type ID certificate. The owner's PC keeps the self-signed dev set for Apple (`app/certs/pass.cer` is only a copy of the public certificate) |

Customers see the merchant's own brand as the issuer name on each pass (`issuerName` = card brand), not the console's
business or issuer name.

The seed ran once so the landing page's «جرّبها» showcase cards exist (merchant `showcase@silah.local`, random password).
The demo merchant from the README (`demo@silah.sa`, a published password) was deleted right after seeding; the first real
merchant signs up at `/signup`.

## Update to the latest `main`

```bash
sudo /opt/silah/deploy.sh
```

The script (also kept in this repository as [`deploy/deploy.sh`](../../deploy/deploy.sh)) runs every step as user
`silah` through `as_silah` (a `silah` shell that sources `app/.env` itself, so the two database URLs never appear on a
command line; until round 40 they were passed as `env DATABASE_URL=…` arguments and landed in the journal and auth.log):
`git pull --ff-only` → `npm ci` **only when `package-lock.json` changed** (its sha256 is kept in
`node_modules/.silah-lock-sha256`; since round 40 the install runs in the sibling `/opt/silah/repo/.node_modules.new`
with `--ignore-scripts` and is swapped in with one rename, the previous tree becoming `.node_modules.old` for the
rollback: outside `app/`, because tsconfig's `**/*.ts` type-checks any copy inside it and the build ran out of memory
in the first drill) → `prisma generate` (always) → `next build` into
`.next.new` (the live `.next` keeps serving; building into it in place made requests fail mid-build on 2026-12-06),
printing the build id → `prisma migrate deploy` → swap `.next.new` into `.next`, keeping the previous build as
`.next.old` → `systemctl restart silah` → **poll `/api/health` for up to 45 s** (round 38, plan M17; one probe waits
10 s, the route itself waits up to 8 s for the database). Only when it answers `{"ok":true}` are `.next.old` and
`.node_modules.old` deleted; it then prints the service status and `local http 200`. One deploy runs at a time
(`flock` on `/run/lock/silah-deploy.lock`); root never sources `app/.env` (the file is writable by `silah`): only the
`silah` shells do.

What happens when a step fails (exit 1 in every case):

| Failure | Result |
| --- | --- |
| `npm ci`, `prisma generate`, the build or `migrate deploy` | The running service is not restarted; the half-built `.next.new` is removed and, if `npm ci` had run, the previous `node_modules` is put back (the service kept serving from the modules already loaded in memory; the message says so) |
| the new build does not answer `/api/health` ok within 45 s | **Rollback:** the failed build is moved to `.next.failed` (kept for a look; delete it afterwards), `.next.old` becomes `.next` again, the previous `node_modules` is restored if `npm ci` had run, the service is restarted and the health check runs again. The checkout stays on the new commit (`git log` shows it) while the restored build is the old one, and the script prints both revisions: fix forward, or `sudo -u silah git -C /opt/silah/repo reset --hard <old> && systemctl restart silah` if `next.config.ts`, `public/` or this run's migrations from the new commit trouble the old build |
| Ctrl-C or a dropped ssh during `npm ci` | A trap puts the previous `node_modules` back; a leftover `.node_modules.old` without a lock stamp is reused as the rollback copy by the next run |

Postgres applies migrations while the app keeps serving; only a migration that drops or renames a column the running
build still reads needs `systemctl stop silah` first (and a rollback after such a migration would run the old code
against the new schema: say so in the round report and avoid deploying that kind of change late at night).

**The root-owned `/opt/silah/deploy.sh` does not update itself** (a repo commit must not gain root by itself). When the
repository copy differs, the script prints a `NOTE:` with the `diff` and `install` commands on two lines; the owner
reads the diff first and installs the new copy by hand:

```bash
diff /opt/silah/deploy.sh /opt/silah/repo/deploy/deploy.sh
```

```bash
install -o root -g root -m 750 /opt/silah/repo/deploy/deploy.sh /opt/silah/deploy.sh
```

The first run of a new script version re-runs `npm ci` once (no lock stamp yet) and writes the stamp; the next run says
«package-lock.json unchanged: npm ci skipped». Since round 40 the install happens in `/opt/silah/repo/.node_modules.new`
(package.json + lock copied, scripts off, `prisma generate` runs in the app afterwards) and the finished tree is swapped
in with one rename, so the live service never runs on a half-installed `node_modules`; and the two database URLs are
read inside each step's `silah` shell (`as_silah`), never put on a command line (they used to land in the journal and
auth.log through `sudo … env DATABASE_URL=…`).

**Caddy body limit (round 40, once, by hand):** copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile` (or add the
`request_body { max_size 4MB }` block to the `silah.win` site), then `caddy validate --config /etc/caddy/Caddyfile` and
`systemctl reload caddy`. Installed 2026-12-21. A body with a declared `Content-Length` above ~4.2 MB answers 413 at
once (the `@toobig` matcher); a larger body without a declared length is cut by `max_size` while Caddy streams it to the
app, which Caddy 2.6 reports as a 502 plus one «Error: aborted» line in the app journal: either way nothing above 4 MB
reaches the app whole. The app itself reads at most 1.5 MB of JSON (`MAX_JSON_BYTES`). After a deploy expect no `== ROLLBACK` line and none of `app/.next.old`,
`app/.next.failed`, `/opt/silah/repo/.node_modules.old` left behind.

**Drill (round 38 did this on 2026-12-21, `docs/rounds/CHANGES-ROUND38.md` §3; repeat after any change to the
script):** `cp -a` the checkout to a side folder, start a throw-away copy of `silah.service` on another port with
`Environment=SCHEDULER_DISABLED=1` added (never a second live scheduler), and run the script with the overrides
`REPO=/opt/silah/r38 SERVICE=silah-drill PORT=3102 SKIP_PULL=1 HEALTH_WAIT=20`: plain first (the copy gets the current
code and the stamp), then `DEPLOY_FAIL=health` with the stamp removed (expect `== ROLLBACK`, the previous build id back,
«previous node_modules restored», «service back on the previous build: local health ok», exit 1), `DEPLOY_FAIL=build`
(expect the unit's pid unchanged, modules restored, exit 1), then plain twice (expect a new build id and the stamp, then
«npm ci skipped»). `DEPLOY_FAIL` is refused with `SERVICE=silah` and for any value other than `build` / `health`. Stop and
delete the unit and the copy afterwards (`ss -ltnp 'sport = :3102'` empty). Never `bash -x` the deploy or the watchdog
script on the server: a trace prints the database URLs and the Telegram token.

## Useful commands

```bash
systemctl status silah            # service state, recent log lines
journalctl -u silah -f            # live application log (scheduler ticks, requests)
systemctl reload caddy            # after editing /etc/caddy/Caddyfile
(set -a; . /opt/silah/repo/app/.env; psql "$DIRECT_URL" -c '\dt')   # open the database (postgresql-client is installed)
sudo -u silah /opt/silah/backup.sh && ls -la /var/lib/silah/backups  # take a backup now
```

## One-off scripts on the server

For a read or a one-time fix against production (e.g. `npm run wallet:google-status`, or a script that is not in the
repo), work in `/opt/silah/repo/app` as user `silah` with both env files loaded and the scheduler off:

```bash
cd /opt/silah/repo/app
sudo -u silah -H bash -c 'set -a; . ./.env; . ./.env.local; set +a; export SCHEDULER_DISABLED=1; npm run wallet:google-status'
```

A script that is not in the repo: copy it to the server (`scp x.ts silah:/tmp/`), then
`install -o silah -g silah -m 600 /tmp/x.ts scripts/tmp-x.ts`, run it with
`timeout 120 npx tsx --conditions=react-server scripts/tmp-x.ts` in the same `sudo -u silah` line, and delete both
copies afterwards. Take a backup first (`systemctl start silah-backup.service`) before anything that deletes rows.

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

## Database: Supabase Postgres (since round 9, 2026-12-06)

The launch ran on SQLite in WAL mode on the server's disk; the owner chose Supabase, and round 9
([`docs/rounds/CHANGES-ROUND9.md`](../../docs/rounds/CHANGES-ROUND9.md)) moved the schema, the six raw statistics queries
and the server to it. Two connection strings, both from the Supabase dashboard («Connect» → ORMs → Prisma), live in
`/opt/silah/repo/app/.env`:

| Variable | What | Used by |
| --- | --- | --- |
| `DATABASE_URL` | transaction pooler, port 6543, `?pgbouncer=true&connection_limit=5` | the app (Prisma Client through the pg driver adapter since Prisma 7, `src/lib/prisma.ts`): `connection_limit` becomes the pool size; `pgbouncer=true` is removed from the URL before pg sees it (pg keeps no prepared statements across pooled connections) |
| `DIRECT_URL` | session pooler, port 5432 | `prisma migrate deploy` (`datasource.url` in `prisma.config.ts` since Prisma 7), `pg_dump` in the nightly backup, `psql` by hand |

Pooler hosts answer over IPv4 (the direct host `db.<ref>.supabase.co` is IPv6-only on the free plan; the server has
IPv6, but the pooler is the documented route for Prisma). `connection_limit=5` keeps one app process at five pooled
connections: the free plan's pooler allows 200 clients, and the dashboard home fans out about thirty queries per view,
so five is a deliberate ceiling, not a guess at the maximum.

**What to watch**

- **Pausing.** A free-plan project is paused after seven days without activity. The scheduler ticks every minute while
  the service runs, so an idle site still counts as active; after a long outage of the server, open the Supabase
  dashboard and «Restore» the project before starting the service.
- **Connection limits.** Prisma errors `P2024` (pool timeout) or Postgres "too many clients" in `journalctl -u silah`
  mean the pooled connections are exhausted: raise `connection_limit` in `DATABASE_URL` (then `systemctl restart silah`)
  or move the project to a larger compute size.
- **Backups.** The free plan keeps no backups of its own: `/var/lib/silah/backups/silah-YYYY-MM-DD.sql.gz` (14 days,
  mode 600; `backup.sh` writes `.partial`, checks gzip + pg_dump's "dump complete" trailer, then renames).
  **Off-server copy (since 2026-12-06):** the owner's PC pulls them daily with the Windows scheduled task
  **"Silah backup copy"** (5 min after log on and every 3 hours from 10:00 Riyadh, since round 25: the 10:00-only
  trigger missed Dec 15–18 2026 while the PC was off) running
  [`deploy/pull-backups.ps1`](../../deploy/pull-backups.ps1) from `C:\Users\Agent\Silah-backups\` into that folder
  (ACL: the owner's account + SYSTEM only; 30 days kept; one line per run in `pull-backups.log`). After each good run
  it touches `/var/lib/silah/backups/.pc-copy` on the server; the watchdog alerts when that is 3 days old.
  Every file is compared with the server's `sha256sum`; a missing or differing copy is fetched to `.partial`, checked
  again and renamed. "FAILED: …" (exit 1) on errors; "STALE: …" (exit 2) when the server's newest dump is more than 2
  days old, i.e. the nightly timer stopped. A cloud copy (Storage Box, object storage) would also
  survive the loss of this PC. Restore into an empty database with `gunzip -c <file> | psql "$DIRECT_URL"`. Paid plans
  add daily backups and point-in-time recovery in the dashboard.
- **Latency.** Every query is now a network round trip to the Supabase region instead of a file read; the dashboard
  home batches its queries in `Promise.all`, so a view costs a few round trips, not thirty in a row.
- **Secrets.** The database password is only in `app/.env` on the server (and in the owner's local `app/.env`). Rotate
  it in the Supabase dashboard (Settings → Database) and update both files if it ever reaches a chat or a log.

**Local development** needs the same two variables in `app/.env` (the Prisma CLI reads `.env`, not `.env.local`).
There is no local Postgres: the development database is the Supabase project itself, so `npm run seed` and the test
suites write to the live project (the seed wipes it: run it only when the production data is still the seed data).

### Row Level Security and the Supabase API

Every table has RLS enabled with no policies (migration `20261206230000_rls_all_tables`, also applied through the
Supabase MCP as `enable_rls_all_tables`), and the API roles `anon` / `authenticated` hold no grants on the schema. The
application is the only client: it connects as the table owner (`postgres`, `BYPASSRLS`), so Prisma is unaffected,
while Supabase's REST / Realtime API answers nothing even with the publishable key (the Data API is switched off in
the project settings as well). Supabase's security advisor reports no issues; keep it that way after every migration
(`get_issues` in the MCP, or the dashboard's Advisors page).

## Platform-owner admin area (`/admin`, round 12)

Only one account, set in `app/.env.local` on the server (never in the database). Until all three lines are there,
every `/admin` page answers 404.

```bash
cd /opt/silah/repo/app
sudo -u silah -H npm run -s admin:setup -- --email <owner e-mail>   # prints 3 lines, a one-time password and a QR code
sudo -u silah -H nano .env.local                                     # paste the 3 ADMIN_ lines
sudo systemctl restart silah
```

Scan the QR code with an authenticator app, save the password, then sign in at `https://silah.win/admin/login`
(e-mail + password + 6-digit code). Sessions last 8 hours; re-running the script (new password or secret) signs out any
open admin session. `--keep-totp <secret>` changes only the password. Every sign-in (and failed attempt) and every change
is written to `AdminAudit` and shown on «سجل الإدارة».

Suspending a merchant blocks their dashboard and scanner (owner and staff, sessions end at once), stops every message to
their customers (round 28) and closes their join links to new cards (round 37, decision 6: the join page and
`/api/issue` answer with the same sentence as a locked account); their customers' existing cards and wallet passes keep
working. «تعديل البيانات» on the merchant page stores the phone in international form, drops the confirmation of a
changed phone or e-mail (confirm the e-mail again with «تأكيده يدويًا» after checking it) and refuses a phone change while
the merchant's two-step sign-in is by SMS (use «إيقافه (إعادة ضبط)» first, after checking who is asking). The admin
sign-out also ends a «فتح لوحة التاجر كأنك هو» session open in the same browser. «حذف الحساب» leaves an audit row with the
merchant id, a masked e-mail and the counts only (round 37).

**Subscriptions (round 13).** «الاشتراكات» lists the merchants' subscribe requests. Call back, take payment outside
Silah, then press «دفع — فعّل الآن» or make a code (shown once, with a WhatsApp message to copy). The merchant page has
the same controls plus «تغيير الباقة» (keeps the end date) and «إنهاء الاشتراك الآن». A trial or subscription that
ends gets 3 grace days, then the account locks until it is activated again (`src/lib/access.ts`).

## Owner alerts (Telegram)

New leads, subscribe requests and redeemed codes are sent to the owner on Telegram when two values are set; without
them nothing is sent and `/admin/subscriptions` says so.

1. In Telegram, open @BotFather → `/newbot` → pick a name → copy the token it gives.
2. Send any message to the new bot, then open `https://api.telegram.org/bot<token>/getUpdates` in a browser and copy
   `chat.id` from the answer.
3. On the server: add `TELEGRAM_CHAT_ID=…` to `/opt/silah/repo/app/.env.local`, then from the PC run
   `ssh -t silah /opt/silah/set-telegram-token.sh` (copy in `deploy/`): it asks for the token without showing it, checks it
   with Telegram, stores it, restarts Silah and sends a test alert. To rotate the token (BotFather `/revoke`), run it
   again.

Set up 2026-12-08: bot @silah_alerts_bot; token and chat ID are in the server's `.env.local`.

The token is a secret like the others: never in the repo or in chat.

## Watchdog (round 25)

`deploy/silah-watch.sh` runs every 2 minutes from `silah-watch.timer` as user `silah` and sends the owner a Telegram
message (same bot as above) when something breaks, and a «🟢» one when it is fixed: the site not answering 200 (two
runs in a row), `/api/health` not ok (database or scheduler; two runs in a row; since round 38 a scheduler reported
`disabled` counts as a failure too, so `SCHEDULER_DISABLED=1` can never reach the server unnoticed; since round 40 so does
`errors`: three ticks in a row with a failing step, «المهام المجدولة تفشل كل دورة»), the disk ≥ 85 %,
the newest dump ≥ 26 h old, the HTTPS certificate < 14 days, **the Apple Wallet pass certificate < 60 days** (round 38,
plan L33: read from the file `APPLE_PASS_CERT` points at in `.env.local`, or from the inline PEM; once a day, with the
renewal steps in WALLETS.md), the PC copy marker `.pc-copy` ≥ 3 days old. State: `/var/lib/silah/watch`.
It runs from the checkout, so `deploy.sh` updates it. Blind spot: if the whole server is down, so is the watchdog.

Install (once, after the deploy that added `/api/health`):

```
ssh -n silah 'install -d -o silah -g silah /var/lib/silah/watch && touch /var/lib/silah/backups/.pc-copy \
  && cp /opt/silah/repo/deploy/silah-watch.service /opt/silah/repo/deploy/silah-watch.timer /etc/systemd/system/ \
  && systemctl daemon-reload && systemctl enable --now silah-watch.timer'
```

- Status: `systemctl list-timers silah-watch.timer`; what it did: `journalctl -u silah-watch --since -1h` (each alert is a
  `[watch]` line).
- Test message: `ssh -n silah 'sudo -u silah bash /opt/silah/repo/deploy/silah-watch.sh --test'`.
- Test the checks without alerting: run it with `WATCH_ENV_FILE` pointing at a file with blank `TELEGRAM_*` values (give
  it `APPLE_PASS_CERT=/opt/silah/repo/app/certs/pass.pem` as an absolute path, or the Apple check is skipped: a relative
  path resolves against that file's folder) and
  a throw-away `WATCH_STATE` (also `WATCH_URL`, `WATCH_BACKUPS`). Never `pkill -f` a test web server over ssh: kill
  its pid.
- Turn it off: `systemctl disable --now silah-watch.timer`.

## E-mail (Resend since 2026-12-18; SendGrid fallback, round 18)

Account e-mails (confirmation link at sign-up, password reset, staff invite) go out from `noreply@silah.win` through
**Resend** when `RESEND_API_KEY` is set in `/opt/silah/repo/app/.env.local`, else through the SendGrid v3 API when
`SENDGRID_API_KEY` is set. The journal line names the provider: `[email:sent resend <id>]` (look the id up in Resend ›
Emails). With neither key nothing is sent and
every screen falls back to what round 16 did (owner alert for resets, copy / WhatsApp for invites, no confirmation
required to activate cards). Code: `src/lib/email.ts`, templates `src/lib/emailTemplates.ts`.

**Resend** (the owner's account, signed in with GitHub): domain `silah.win`, region Ireland (eu-west-1), verified
2026-12-18; receiving and click / open tracking off. DNS in Cloudflare, all DNS only: TXT `resend._domainkey` (DKIM),
CNAME `send` → `send.forge.rmta.net`, CNAME `rsend` → `rsend-euw1.forge.rmta.net`. Key «silah-server»: Sending
access, domain silah.win only.
1. Resend › API keys › Create API key › Permission **Sending access**, Domain **silah.win**. Copy the key (shown once).
2. From the PC: `ssh -t silah bash /opt/silah/repo/deploy/set-resend-key.sh`. It asks for the key without showing it,
   sends a test e-mail through Resend first (default `support@silah.win`) and saves the key and restarts only if Resend
   accepted it. To rotate: new key, rerun, then delete the old key in Resend.
3. To go back to SendGrid: delete the `RESEND_API_KEY` line and `systemctl restart silah`.

**SendGrid** (fallback while its key is set):
1. SendGrid (signed in with the owner's Twilio login) › Settings › API Keys › Create API Key › **Restricted Access**,
   only **Mail Send: Full Access**. Copy the key (SendGrid shows it once).
2. From the PC: `ssh -t silah bash /opt/silah/repo/deploy/set-sendgrid-key.sh`. It asks for the key without showing
   it, checks with SendGrid that it may send mail, stores it, restarts Silah and sends a test e-mail (default
   `support@silah.win`, which Cloudflare forwards to the Silah inbox). A restart is enough: the pages that read it are
   dynamic.
3. To turn e-mail off: delete the `SENDGRID_API_KEY` line and `systemctl restart silah`.

Replies: every send sets `reply_to` to the public contact e-mail (`support@silah.win`, `src/config/contact.ts`).
Receiving: Cloudflare Email Routing forwards `support@silah.win` (shown on the site) to the Silah inbox. It is the only route
(`hello@silah.win` was removed 2026-12-13, owner); catch-all is off, so any other address bounces.

DNS (Cloudflare, all "DNS only"): domain authentication `em6634` with DKIM `s1` / `s2._domainkey`, link branding
`url612`, DMARC `p=none`. Click and open tracking are off in every send (token links must not be rewritten). The
SendGrid free trial ends 2027-02-11; Resend took over on 2026-12-18, so afterwards just delete `SENDGRID_API_KEY`.

## SMS codes (Twilio Verify, round 19)

Phone confirmation and the SMS option of two-step sign-in use the Verify service «صلة» in the owner's main Twilio
account (never the other project's service; no subaccounts). Without the four values below every SMS option is hidden;
two-step sign-in with an authenticator app works either way. Code: `src/lib/sms.ts`, `src/lib/twoFactor.ts`.

1. Twilio console (main account) › Account › API keys & tokens › Create API key (Standard, or Restricted with Verify
   access only). Copy the SID (`SK…`) and the secret (shown once).
2. From the PC: `ssh -t silah bash /opt/silah/repo/deploy/set-twilio-keys.sh`. It asks for the Account SID, the key SID,
   the secret (hidden) and the Verify service SID (`VA…`, on the service's page), checks them with Twilio, stores
   `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_VERIFY_SID`, restarts Silah and can
   text one test code.
3. To turn SMS off: delete the four lines and `systemctl restart silah`. Owners using SMS sign-in then sign in with a
   backup code, or the admin turns their 2FA off on `/admin/merchants/{id}` («إيقافه (إعادة ضبط)»).

Messages are Arabic (`Locale=ar`), Saudi mobiles only, from Twilio's shared sender (a «Silah» sender name is not
possible through Twilio for a Saudi brand).

## Running the test suites against the production database

Every query from a developer PC to Frankfurt costs hundreds of milliseconds (570 ms measured from the owner's PC), which
makes the engine test and the e2e suite time out for latency alone. Run them **on the server**, 10 ms from the database:

```bash
cd /opt/silah/repo/app
# unit + engine tests (the engine test creates and deletes its own merchant)
sudo -u silah -H bash -c 'set -a; . ./.env; . ./.env.local; set +a; npm run -s test:unit'
# a development server on :3101 for Playwright, beside the live service: own build folder, scheduler off, throw-away
# wallet credentials (never written to .env.local), and the test origin as the public URL so links and the offline
# cache match what the tests expect; Telegram blanked so test leads, subscribe requests and
# password resets never alert the owner, Resend, SendGrid and Twilio blanked so tests never e-mail or text anyone. Set them to EMPTY,
# never `unset`: Next reads .env.local itself at start and fills in every variable that is undefined, so an unset key
# comes straight back (2026-12-13: a run with `unset` sent real sign-up e-mails and owner Telegram alerts). SCHEDULER_MANUAL_TICKS=1 lets the tests run ticks by hand (since the
# 2026-12-12 review a scheduler with SCHEDULER_DISABLED=1 refuses every tick otherwise; the PC never sets it)
sudo -u silah -H bash -c 'npx tsx scripts/wallet-dev-keys.ts > /tmp/wallet-dev.env; chmod 600 /tmp/wallet-dev.env'
sudo -u silah -H bash -c 'set -a; . ./.env; . ./.env.local; . /tmp/wallet-dev.env; set +a; export TELEGRAM_BOT_TOKEN= TELEGRAM_CHAT_ID= RESEND_API_KEY= SENDGRID_API_KEY= TWILIO_API_KEY_SECRET= TWILIO_API_KEY_SID= TWILIO_ACCOUNT_SID= TWILIO_VERIFY_SID=; export NEXT_PUBLIC_APP_URL=http://127.0.0.1:3101 APP_URL=http://127.0.0.1:3101 NEXT_DIST_DIR=.next-review SCHEDULER_DISABLED=1 SCHEDULER_MANUAL_TICKS=1; nohup npx next dev -p 3101 -H 127.0.0.1 > /tmp/dev3101.log 2>&1 &'
# the desktop suite on Playwright's own Chromium (Google Chrome has no arm64 Linux build): first time,
# `npx playwright install-deps chromium` as root and `sudo -u silah -H npx playwright install chromium`
sudo -u silah -H bash -c 'set -a; . ./.env; . ./.env.local; . /tmp/wallet-dev.env; set +a; export E2E_BASE_URL=http://127.0.0.1:3101 E2E_CHANNEL=chromium NEXT_PUBLIC_APP_URL=http://127.0.0.1:3101; npx playwright test tests/e2e --project=desktop --trace off'
# afterwards: stop the :3101 server (kill the pid from `ss -ltnp "sport = :3101"`), delete .next-review and /tmp/wallet-dev.env
```

The suites create merchants ending in `@silah.test` and delete them; after a run that was killed, sweep the leftovers
(`db.merchant.deleteMany({ where: { email: { endsWith: "@silah.test" } } })` from a `tsx` script with the env loaded).
Round 9 ran the desktop suite this way: see `docs/rounds/CHANGES-ROUND9.md`.

## Lessons from the first deployment (2026-12-06)

- **Zone-less ISO strings are a hydration bug waiting for a UTC server.** `new Date("2026-12-31T23:59:59")` is parsed in
  the machine's zone: the server (UTC) printed «01/01/2027» where a Riyadh browser printed «31/12/2026», and React threw
  error #418 on every page that shows the landing samples. Sample dates now carry `+03:00`; the service also runs with
  `TZ=Asia/Riyadh`, but the rule stands: timestamps in source are absolute instants (`Z` or `+03:00`).
- ~~`prisma migrate deploy` cannot write while the app holds the SQLite file~~ — gone with SQLite (round 9); the
  update script now builds, migrates and restarts in that order.
- **Prisma Client does not read `.env`** (the CLI does): every `node` invocation outside Next gets `DATABASE_URL` from
  the environment; the systemd unit reads `app/.env` as `EnvironmentFile` and `deploy.sh` sources it.
- The browser pane's console buffer is cumulative across navigations: judge a page in a fresh tab.
- **Never pass a real database as `--shadow-database-url`** to `prisma migrate diff` (round 9): Prisma re-applies the
  migrations there without recording them, and the next `migrate deploy` fails with P3005. If it happens, `prisma migrate
  resolve --applied <migration>` records the baseline; the data is untouched.
