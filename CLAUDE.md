# Silah (صِلة): handbook for every new session

Claude Code reads this file automatically in every session opened in this folder, and cloud threads read it when they
clone the repo. It is the starting point. **The full picture** (infrastructure, history, open findings and their fix
plan, decisions made and pending) **is in [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md)**: read it before any
non-trivial work. Details live in the linked docs: read them before changing that area.
**Keep this file current:** when something here stops being true (a deploy, a new credential, an owner decision), update
it in the same change, and rewrite §10 (where we left off) at the end of every session. Last full update: 2026-12-08.

> The GitHub repo is **public**. Nothing private goes in this file or any committed file: no passwords, keys, tokens, the
> owner's personal e-mail or phone, or the names of the owner's other projects. Private notes go in `CLAUDE.local.md`
> (git-ignored, this PC only).

## 1. What Silah is

An Arabic-first (RTL) SaaS for digital loyalty cards, aimed at Saudi merchants such as cafés, salons and shops.
- **Merchants** design cards (stamps, points, cashback, membership, gift, discount and others), share a join link and
  stamp or redeem with a phone scanner.
- **Customers** add the card to Apple Wallet, Google Wallet or a web card.
- **Automations** send pushes: birthday, win-back and similar.
- **Plans and pricing** live in `app/src/config/plans.ts`. Payments are still a stub.

- Live site: **https://silah.win**
- Code: https://github.com/abc7pq/Silah (branch `main`)
- Local folder: `C:\Users\Agent\Desktop\Silah`

## 2. Where things are

| Path | What |
| --- | --- |
| `docs/PROJECT-STATE.md` | **Full current state**: server, database, backups, wallets, deploys, history, open findings, decisions |
| `app/` | The Next.js app (everything that runs) |
| `app/README.md` | **What is real and what is a local stub**, env vars, scripts |
| `app/docs/DEPLOY.md` | **Production**: server layout, deploy, database, backups, wallet credentials, admin area, running tests on the server |
| `app/docs/WALLETS.md` | Apple / Google Wallet setup and renewal |
| `docs/SPEC.md`, `FEATURES.md`, `SCREENS.md`, `HOW-THEY-WORK.md`, `GAPS.md` | Product spec, feature list, screens, how each piece works, what is still open |
| `docs/BRAND.md`, `LANDING-SPEC.md`, `GLOSSARY-AR.md` | Brand v2 (teal `#0E3B43`, gold `#D9A441`, Readex Pro), landing page, Arabic wording rules |
| `docs/rounds/CHANGES-ROUND<n>.md` | One report per work round (latest: **round 17**, finish honesty: birthday, promotions, membership wording, no notifications pre-screen, 2026-12-12; round 16 = removed what only pretended to work; round 15 = small UX items from the QA report; round 14 = QA report fixes; round 13 = manual subscriptions; round 12 = admin area, PRs #1 and #2) |
| `deploy/` | Copies of the server scripts (`deploy.sh`, `silah.service`, backup, `pull-backups.ps1`) |
| `compare/` | Before/after screenshots |
| `restart-dev.cmd` | Restarts the local dev server (frees :3000, `prisma generate`, `npm run dev`) |

## 3. Stack

- Next.js **16.5**, App Router. `src/proxy.ts` is the middleware. **Read `app/AGENTS.md`**: this Next version differs
  from older ones, so check `node_modules/next/dist/docs/` before writing Next code.
- React 19 and Tailwind.
- Prisma **6.19** on **Supabase Postgres 17**:
  - project ref `ovjjwhoyvbdaegeutbmc`, Frankfurt, free plan, Data API off, RLS on with no policies (intentional);
  - the app connects through the transaction pooler (`connection_limit=5`);
  - the CLI and backups use the session pooler (:5432).
- Web Push (VAPID); Apple Wallet (`.pkpass` + APNs); Google Wallet API.
- An in-process scheduler (`src/instrumentation.ts`, every 60 s) runs automations and wallet syncs.
- Key libraries:
  - `src/lib/cardModel.ts`: card rules;
  - `src/lib/scanner.ts`: stamping and redeeming, with version-guarded writes;
  - `src/lib/automations.ts`;
  - `src/lib/wallet/*`;
  - `src/lib/rateLimit.ts`, `src/lib/serialGuard.ts`;
  - `src/lib/admin.ts`;
  - `src/lib/access.ts` (trial / paid / grace / locked) and `src/lib/subscriptions.ts` (requests, codes, `activate()`).

## 4. Production

- **Server:** Hetzner CAX11 (arm64, Ubuntu), `167.235.253.163`.
  - SSH: **`ssh silah`** (alias in `~/.ssh/config`, key `~/.ssh/silah_vps_ed25519`). Key-only, no passwords.
  - Plain `ssh root@IP` fails because it doesn't use that key.
- **Checkout** `/opt/silah/repo`, owned by user `silah`. Run git there as `sudo -u silah git …`; as root it fails with
  "dubious ownership".
- **Env files:**
  - `app/.env`: `DATABASE_URL`, `DIRECT_URL`. Read by Prisma, by `deploy.sh` and by systemd.
  - `app/.env.local`: everything else.
  - Both are mode 600. **Never print them.**
- **Services:**
  - `silah.service` (`next start` on 127.0.0.1:3000, `TZ=Asia/Riyadh`);
  - Caddy (TLS, `www` → apex);
  - fail2ban, ufw;
  - `silah-backup.timer` (pg_dump at 03:00 UTC to `/var/lib/silah/backups/`).
- **Deploy:** push to GitHub `main`, then `ssh silah /opt/silah/deploy.sh`. The script runs: pull → `npm ci` → build into
  `.next.new` → `prisma migrate deploy` → swap → restart, and prints `local http 200`.
- **Backups:**
  - The PC pulls them daily at 10:00 via the Windows task "Silah backup copy", running
    `C:\Users\Agent\Silah-backups\pull-backups.ps1`.
  - Each copy is SHA-256 checked and 30 days are kept.
  - There is no alerting; the owner chose to skip it for now.
- **Health check:**
  - `curl https://silah.win` gives 200;
  - `systemctl is-active silah caddy silah-backup.timer`;
  - `journalctl -u silah --since -1h | grep -ci warn`.

## 5. Current state (2026-12-07)

- PC = GitHub = VPS on `main` (PR #3 merged; check `git log -1` on each).
- **Google Wallet: live for everyone since 2026-12-07.**
  - Issuer `3388000000023256076`, service account `silah-wallet@silah-wallet.iam.gserviceaccount.com`.
  - **Publishing access granted 2026-12-07** (console: «إذن النشر: تم منح الإذن بالوصول»). Every customer can save
    passes, not just test accounts.
  - New loyalty classes are inserted with `reviewStatus: "UNDER_REVIEW"` and Google approves them. Updates never send
    `reviewStatus`, so an approved class stays approved. Both classes in production showed `approved` on 2026-12-07.
- **Apple Wallet: live since 2026-12-07.**
  - Pass Type ID `pass.win.silah.loyalty`, team `2AZD7872J5`.
  - Certificate "Silah Pass" **expires 2028-01-06**. To renew: new CSR on the server, new certificate on the same Pass
    Type ID, then `wallet:install` (see DEPLOY.md).
  - The private key exists **only on the server**.
  - `npm run wallet:preflight -- --live` shows apple READY and google READY.
- **Admin area `/admin`** (round 12, PRs #1 and #2):
  - One platform-owner account (`ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH_B64` + `ADMIN_TOTP_SECRET` in the server's
    `.env.local`), with 2FA.
  - Features: merchants, sign-ups, leads, sends, audit log, all customers, suspend, set passwords, edit details, staff,
    "open dashboard as merchant", sign out everywhere.
  - Set up with `npm run admin:setup`. Pages are dynamic, so an env change needs only a restart.
- **Production data:** one showcase merchant (landing «جرّبها» cards) and very few real customer cards (3, on
  2026-12-08, after the QA test data was deleted). The showcase
  has `trial = false` and `paidUntil = null` (active with no end date): keep it that way, or its join pages stop issuing. Test merchants
  (`@silah.test`) must always be swept after tests.
- **Real vs stub:**
  - Real: push, scheduler, wallets.
  - Log only (`OutboxLog`): e-mail, SMS, HTTP, Meta.
  - No online payments by design (round 13): trial → «اطلب الاشتراك» → the owner activates on `/admin/subscriptions`
    or with a one-time code. 3 grace days after an end, then the account locks (`src/lib/access.ts`).

## 6. Open items (owner-dependent or recorded, not started)

- A separate **development database**. The PC points at production today, hence the guards in §7.
- Prisma 7 upgrade, which also clears the CLI's `npm audit` highs.
- Alerting (owner said skip for now; don't re-ask unless something changes). Owner alerts for leads, subscribe
  requests and redeemed codes are **live on Telegram since 2026-12-08** (bot @silah_alerts_bot; DEPLOY.md › Owner alerts).
- From round 11 (`CHANGES-ROUND11.md` §4):
  - automation idempotency on job re-runs;
  - plan limits can be exceeded by one under a race;
  - the global in-process card-write lock;
  - low-severity security items: sign-up e-mail enumeration, stateless logout, `WALLET_ADMIN_EMAILS`.
- Google Maps for the location picker: waiting on Google Cloud billing through CNTXT (Saudi accounts can't add a card
  directly; request sent 2026-12-07). Details in `docs/PROJECT-STATE.md` §7.
- No Silah-specific contact e-mail or phone yet. The contact config stays empty; the landing page shows the call-back
  form.

## 7. Rules (owner decisions; follow them)

1. **Commit, push, merge and deploy only when the owner asks**, in that conversation (e.g. "deploy it"). Before pushing,
   `git fetch` first: other sessions and cloud threads (Claude Project "Silah") also push and merge PRs.
   - **Cloud threads** cannot merge PRs and cannot reach the VPS or the database. They open a PR from a `claude/...`
     branch, and the owner merges it on GitHub or asks the PC session to.
   - **Deploys run from the owner's PC** (this folder, or Remote Control to it) with `ssh silah /opt/silah/deploy.sh`.
2. **There is only one database: production** (Supabase project `silah-eu`). The PC, the tests and the seed all hit it.
   - **`npm run seed` wipes the database.** Never run it now that production has real data.
   - Label any test data clearly (test merchants end in `@silah.test`) and delete it afterwards. Deleting any other
     production rows needs the owner's own written yes.
   - `app/.env.local` on the PC keeps `SCHEDULER_DISABLED=1`. Never remove it: otherwise the PC runs a second
     scheduler on production with different VAPID keys.
   - Run unit tests and e2e **on the server**, not from the PC (~570 ms per query from here). For local database tests
     in a cloud container, use the container's own Postgres (`service postgresql start`) and a throw-away database,
     never production.
3. **Never use a real database as `--shadow-database-url`.** Migrations are hand-written SQL plus `migrate deploy`.
   Run the Supabase advisors after every migration.
4. **Secrets:**
   - Never print `.env*` or `certs/*`, and never paste them into chat.
   - The Apple private key never leaves the server.
   - Credentials go in via `npm run wallet:install` / `admin:setup` on the server.
   - **Never type the admin password into production or ask for it in chat.** If a secret leaks, rotate it.
   - In docs, name *where* a secret lives (e.g. "`ADMIN_TOTP_SECRET` in `app/.env.local` on the VPS"), never its value.
5. **Privacy:** the owner's personal e-mail and phone never go on silah.win or into the repo. Refer to the owner as
   they/them.
6. **Every write to `CustomerCard.extra`** goes through `patchCardExtra()`, or bumps `version` under a version check.
   Card writes use `withCardRetry` and `requestId` for idempotency.
7. **Dates on the server:** never `getDate()` / `getHours()`; use the Riyadh helpers (`riyadhClock`, `endOfRiyadhDay`).
   Timestamps in source are absolute instants (`Z` or `+03:00`): the server runs in UTC, users are in Riyadh.
   **Build-time env:** `NEXT_PUBLIC_*` values are inlined at build, and a page Next prerenders freezes the env it saw
   at build. `/admin` is `force-dynamic`, so `ADMIN_*` changes need only `systemctl restart silah`; any other
   env-dependent page needs `deploy.sh`, not a restart.
8. **No spaces inside Tailwind arbitrary values** (`rgba(14,59,67,.2)`, not `rgba(14, 59, 67, .2)`). An ESLint rule
   enforces it.
9. **Analytics:** only GA4, Meta Pixel and TikTok, behind the consent banner. GTM was removed on purpose (it can run
   arbitrary JS on our origin). Never inject `analyticsScript`.
10. **Each work round** writes `docs/rounds/CHANGES-ROUND<n>.md` (evaluation, findings with severity, what was done, not
    done, verification) and keeps `app/README.md`, `docs/SPEC.md` and `docs/GAPS.md` in sync.
11. **Arabic copy** follows `docs/GLOSSARY-AR.md`. Bold Arabic text needs line-height ≥ 1.6, or the dots under «ي» clip.
12. Edit files with exact-string tools or Node scripts, never shell regex substitutions. Other sessions may be editing
    the same folder: check `git status` and recent changes before editing.
13. **Working style:** plain, short answers that lead with the result. The owner reviews reports before fixes
    ("reflect before improving"). When something durable changes, update this file and `docs/PROJECT-STATE.md`.

## 8. Verify a change

On the PC (fast, no database):
```
cd app; npx tsc --noEmit; npx eslint .
```
On the server (full; procedure in `app/docs/DEPLOY.md` › "Running the test suites"):
- `npm run test:unit`: engine 58, round6d 27, round8-model 51, round8-scheduler 37, plus admin.
- The desktop e2e suite against a private dev server on :3101:
  - start it with `NEXT_DIST_DIR=.next-review SCHEDULER_DISABLED=1`, throw-away wallet keys in `/tmp/wallet-dev.env`,
    and `E2E_CHANNEL=chromium`;
  - last full run: **85 passed / 0 failed / 2 skipped** (2026-12-12, round 16);
  - afterwards kill the :3101 pid, delete `.next-review` and `/tmp/wallet-dev.env`, and confirm 0 `@silah.test`
    merchants.
- Wallets: `npm run wallet:selftest` (46 checks) and `npm run wallet:preflight -- --live`.
- Google Wallet saves (read-only): `npm run wallet:google-status` on the server shows, per card, Google's `hasUsers`,
  the save callbacks received and each class's review status.

After a deploy, check:
- `/`, `/login`, `/admin/login` and `/join/demo-stamp` return 200;
- `/dashboard` redirects to `/login`;
- a cross-site POST to `/api/*` returns 403;
- 0 warnings in the journal.

## 9. Known pitfalls

- `pkill -f "next dev -p 3101"` over ssh kills the ssh shell itself. Kill the pid from `ss -ltnp "sport = :3101"`.
- Windows `ssh.exe` under Task Scheduler needs `-n` or it hangs.
- PowerShell here-strings piped to `ssh … bash -s` carry a BOM and CRLF. Use the Bash tool's heredoc instead.
- Sign-up lower-cases e-mails. Test tags must be lower case, or lookups and cleanup miss the row.
- A side build (`NEXT_DIST_DIR=…`) rewrites `app/next-env.d.ts`. Restore it afterwards and delete the side folder.
- In-process singletons live on `globalThis.__silah*`. After a shape change, an empty 500 in dev means a stale global:
  restart.
- The browser pane plus the app's service worker breaks hydration on localhost. Unregister the worker first.

## 10. Where we left off (rewrite at the end of every session)

Last session: **2026-12-08**. Round 15 was deployed (e2e 85/0/2), then the owner worked through the "still waiting"
list in order:

1. Telegram owner alerts: **done** (@silah_alerts_bot, see §6).
2. QA test data in production: **deleted** with the owner's yes (backup taken first).
3. «واجهة API»: **marked «قريبًا»** on the Business plan and deployed (commit c344a87).
4. **Real Google Wallet save from an Android phone: waiting for the owner.** They have no Android phone right now and
   will test later. State on 2026-12-08: Google has one pass object (the demo-stamp card of 2026-12-06) with
   `hasUsers=false`; no `callback:save` has ever been logged; class demo-stamp is approved and points at
   `/api/wallet/google/callback`. When the owner says they saved a card:
   - run `npm run wallet:google-status` on the server (procedure in `app/docs/DEPLOY.md` › One-off scripts);
   - expect `hasUsers=true`, a `callback:save` line and `installedVia=google` for that card (the 6 Dec card already
     shows `installedVia=google` from before round 14, when opening the link set it: only `hasUsers` and
     `callback:save` prove a save);
   - then add one stamp and ask the owner to confirm the pass on the phone updated;
   - the test card belongs to the showcase merchant: offer to delete it afterwards (needs the owner's yes).
5. HSTS `preload`: **the owner's call, not started.** It takes months to undo, so ask before adding it.

**Full health check 2026-12-12** (PC = GitHub = VPS on d9b5717; site, services, database, wallets READY, nightly
backups all fine):
- The PC backup copies had missed Dec 9–12 (the PC was off at 10:00; the task only runs while the owner is logged in).
  The script was run by hand and copied all missing days. It copies every missing day whenever it next runs.
- The VPS was rebooted with the owner's yes for a kernel and libc update (kernel 7.0.0-48). Since this morning's
  cloud-init update, `cloud-init status` shows "error" at boot (it looks for an interface `enp1s0`; the server's is
  `eth0`). Networking (IPv4 and IPv6) and every service work, so this is cosmetic; `systemctl --failed` lists
  `cloud-final` and `cloud-init-main` for this reason.
- A new merchant signed up on 2026-12-09: café «T», on a throwaway e-mail domain, trial until 2026-12-23, 1 customer
  card in Apple Wallet. It was the owner's test: **deleted 2026-12-12 with their yes** (backup first, the Apple pass
  voided through `voidWalletPasses`, 0 orphans). Production is back to the showcase merchant only: 3 customer cards,
  8 cards. The on-demand backup replaced the server's `silah-2026-12-12.sql.gz`; the PC keeps the 03:00 copy.
- Bots sometimes send junk server-action requests ("Server Reference ID did not match"): harmless log errors.

**Product review 2026-12-12 (waiting for the owner's decisions):** the owner said the app has too many features and
some don't work. Full test + code inventory + market research → **`docs/PRODUCT-PLAN-2026-12.md`**: keep the core,
remove what is fake (inbox, campaigns, services, webhooks, integrations, notification settings, flow editor…), simplify
the builder, merge 5 push screens into 2, and replace the «تفعيل الإشعارات؟» pre-screen (owner wants notifications on
without asking; browsers forbid it, wallets do it automatically). Test merchant `review-2026-12-12@silah.test` was
deleted (0 left).

**Round 16 (honesty) deployed 2026-12-12 (4c09233; deploy fix 5ad3fe3):** fake screens removed (inbox,
campaigns, services, webhooks, integrations, notification settings, card settings, flow editor and its API; old
addresses redirect), honest texts for password reset (Telegram alert to the owner, who sends a reset link from
`/admin`), duplicate phone and staff invite (copy / WhatsApp). Server: unit 9/9 files, e2e 85/0/2. Details:
`docs/rounds/CHANGES-ROUND16.md`. The first deploy stopped at the type check (stale `.next/types` of the live build
named deleted pages; the live site kept serving): `deploy.sh` now deletes `.next/types` before building. After deploy:
pages 200, old addresses redirect, cross-site POST 403, `/api/automations` 404, 0 warnings.

**Owner direction 2026-12-12 (after round 16):** only real e-mail sign-up, 2FA and SMS codes via Twilio; no other new
features. Critique and revised rounds 17–19 are in `docs/PRODUCT-PLAN-2026-12.md` §11; the owner took **all 5
recommended answers** (§11.4): round 17 yes, Resend, cards go live only after e-mail confirmation, optional 2FA,
SMS for phone confirmation + 2FA only.

**Round 17 (finish honesty) deployed 2026-12-12 (951000b; after deploy: pages 200, `/app/x/push` → card, cross-site POST
403, 0 warnings):** birthday stamps field removed
(never granted), honest birthday / membership wording (membership type kept: it works as one timed level; the plan
said hide it, flagged to the owner), promotion form without image / custom fields / limits, no «تفعيل الإشعارات؟»
step after joining. Server unit 9/9, e2e 85/0/2. `docs/rounds/CHANGES-ROUND17.md`. Live test of every kept feature on silah.win
the same day: all work (`CHANGES-ROUND17.md` §5); one fix found (a web-card join could stay on «لحظة…» if the customer
ignored Chrome's notification bubble; now waits at most 8 s), **deployed 2026-12-12 (e729688; e2e 85/0/2, 0 warnings after deploy)**. **Next: rounds 18–19 wait for the owner's
accounts** (Resend + DNS access for silah.win; Twilio upgraded, a Verify service, a registered Saudi sender name).

**Next topic the owner raised:** learning from some TikTok tutorial videos. They were asked to send the transcripts, a
screenshot or one-line description of what each video shows, and why they picked it. When they arrive: compare with
Silah's landing page, cards and pricing, propose a short list, and change nothing until the owner picks.
