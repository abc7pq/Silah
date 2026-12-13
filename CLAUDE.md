# Silah (صِلة): handbook for every new session

Claude Code reads this file automatically in every session opened in this folder, and cloud threads read it when they
clone the repo. It is the starting point. **The full picture** (infrastructure, history, open findings and their fix
plan, decisions made and pending) **is in [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md)**: read it before any
non-trivial work. Details live in the linked docs: read them before changing that area.
**Keep this file current:** when something here stops being true (a deploy, a new credential, an owner decision), update
it in the same change, and rewrite §10 (where we left off) at the end of every session. Last full update: 2026-12-13.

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
| `docs/rounds/CHANGES-ROUND<n>.md` | One report per work round (latest: **round 19**, phone confirmation + optional two-step sign-in, deployed 2026-12-13, SMS once the Twilio key is installed; round 18 = real e-mail through SendGrid, deployed 2026-12-13, sends once the key is installed; round 17C = the owner's decisions from the review: kiosk session, scan code, voided Apple passes, engine removed, scanner amount field, 2026-12-12; round 17B = full review + fixes; round 17 = finish honesty (birthday, promotions, membership wording, no notifications pre-screen); round 16 = removed what only pretended to work; round 15 = small UX items from the QA report; round 14 = QA report fixes; round 13 = manual subscriptions; round 12 = admin area, PRs #1 and #2) |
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

## 5. Current state (2026-12-13)

- PC = GitHub = VPS on `main` (round 19 + docs, 2026-12-13; check `git log -1` on each).
- Latest deployed work: rounds 16 and 17 (honesty: everything that only pretended is removed or says what it really
  does) and the join fix of 2026-12-12. A live test that day found every kept feature working (`CHANGES-ROUND17.md` §5).
- **Google Wallet: live for everyone since 2026-12-07.**
  - Issuer `3388000000023256076`, service account `silah-wallet@silah-wallet.iam.gserviceaccount.com`.
  - **Publishing access granted 2026-12-07** (console: «إذن النشر: تم منح الإذن بالوصول»). Every customer can save
    passes, not just test accounts.
  - New loyalty classes are inserted with `reviewStatus: "UNDER_REVIEW"` and Google approves them. **Updates must send
    `reviewStatus: "UNDER_REVIEW"` too** (Google refuses a PATCH that carries the stored APPROVED; fixed 2026-12-12 after
    class updates had silently failed since the approval). Both classes showed `approved` on 2026-12-07.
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
- **Production data:** one showcase merchant (landing «جرّبها» cards) and 3 customer cards (2026-12-12; no real
  merchants yet). The showcase
  has `trial = false` and `paidUntil = null` (active with no end date): keep it that way, or its join pages stop issuing. Test merchants
  (`@silah.test`) must always be swept after tests.
- **Real vs stub:**
  - Real: push, scheduler, wallets; since 2026-12-13 also account e-mail (SendGrid: confirmation link, password reset,
    staff invite) and SMS codes (Twilio Verify: phone confirmation, two-step sign-in). Nothing is e-mailed or texted to
    customers.
  - Log only (`OutboxLog`): Meta. A duplicate phone at join is told to ask the cashier.
  - No online payments by design (round 13): trial → «اطلب الاشتراك» → the owner activates on `/admin/subscriptions`
    or with a one-time code. 3 grace days after an end, then the account locks (`src/lib/access.ts`).

## 6. Open items (owner-dependent or recorded, not started)

- **Round 18, real e-mail** and **round 19, Twilio phone confirmation + 2FA**: planned and decided
  (`docs/PRODUCT-PLAN-2026-12.md` §11), waiting for the owner's accounts (see §10).
- Low, recorded 2026-12-12: the onboarding location search (OpenStreetMap) can pick the wrong place for a common
  district name (e.g. «حي العليا الرياض» → Al-Muzahmiyah). The merchant can move the pin or paste a Google Maps link;
  Google Maps (below) would fix it.
- Cosmetic: since the 2026-12-12 cloud-init update, `cloud-init status` shows "error" at boot (it looks for `enp1s0`;
  the interface is `eth0`). Networking and every service work.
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
14. **Public pages never name our infrastructure providers** (owner, 2026-12-12): silah.win must not say we use
    Hetzner, Supabase or Telegram. Legal text describes them generically («مزوّدي خدمات استضافة وقواعد بيانات», alerts
    «عبر خدمة رسائل»). Internal docs and `/admin` may name them.

## 8. Verify a change

On the PC (fast, no database):
```
cd app; npx tsc --noEmit; npx eslint .
```
On the server (full; procedure in `app/docs/DEPLOY.md` › "Running the test suites"):
- `npm run test:unit`: engine 58, round6d 27, round8-model 51, round8-scheduler 37, plus admin.
- The desktop e2e suite against a private dev server on :3101:
  - start it with `NEXT_DIST_DIR=.next-review SCHEDULER_DISABLED=1 SCHEDULER_MANUAL_TICKS=1` (since round 17B a disabled
    scheduler refuses every tick unless `SCHEDULER_MANUAL_TICKS=1`; never set it on the PC), throw-away wallet keys in `/tmp/wallet-dev.env`,
    and `E2E_CHANNEL=chromium`;
  - last full run: **85 passed / 0 failed / 2 skipped** (2026-12-12, after the join fix);
  - afterwards kill the :3101 pid, delete `.next-review` and `/tmp/wallet-dev.env`, and confirm 0 `@silah.test`
    merchants.
- How rounds 16–17 were tested without touching the live checkout: `cp -a /opt/silah/repo /opt/silah/<name>`, apply
  the PC's `git diff HEAD --binary` there with `sudo -u silah git apply`, then run the unit + e2e script **detached on
  the server** (`nohup bash /tmp/run.sh > /tmp/results.log 2>&1 < /dev/null &`) and read the log; delete the copy after.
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
- A long test run started over ssh and piped through `tail` can hang with no output (2026-12-12). Run it detached on
  the server with a log file (see §8) and poll the log.
- `node -e '...'` inside bash breaks on an apostrophe in the text ("owner's"). Put the edit in a script file.
- The project is not Prettier-formatted: never run `prettier --write` on a file (it reformatted all of
  `WalletPass.tsx` on 2026-12-12; restored with `git restore`).
- Testing a web-card join in the user's real Chrome raises a real notification prompt. Issue the card with a `fetch`
  to `/api/issue/{slug}` instead, or test the join in the local browser pane (it refuses permission by itself).

## 10. Where we left off (rewrite at the end of every session)

Last session: **2026-12-13** (SendGrid + Twilio Verify + hello@silah.win set up, round 18 deployed; see the Next list below). Before that, **2026-12-12**: everything deployed and in sync on round 17B (905b26a + a docs commit), nothing uncommitted
(except the local `qa-2026-12-07/` screenshots folder, never committed on purpose). Production: 1 merchant (the
showcase), 3 customer cards, 0 `@silah.test` merchants.

**What happened on 2026-12-12, in order**
1. Full health check (site, services, database, wallets READY, backups). The PC backup copies had missed Dec 9–12 (PC
   off at 10:00); the script was run by hand and copies every missing day on its next run. VPS rebooted with the
   owner's yes (kernel 7.0.0-48). The owner's test café «T» deleted with their yes.
2. Product review → `docs/PRODUCT-PLAN-2026-12.md`. The owner said the app had too many features and some did not work.
3. **Round 16 deployed** (honesty: inbox, campaigns, services, webhooks, integrations, notification and card settings,
   the flow editor and its API removed; honest reset / duplicate phone / staff invite). `deploy.sh` now deletes the
   live build's `.next/types` before building (a round that deletes pages broke the type check otherwise).
4. **Owner direction:** after the fixes, only **real e-mail sign-up, 2FA and SMS codes through Twilio**; no other new
   features (no WhatsApp, Foodics, plans by size or big simplification). The owner took all 5 recommended answers in
   plan §11.4: round 17 yes · **Resend** for e-mail · the dashboard works before the e-mail is confirmed but **cards
   cannot go live until it is** · **2FA optional** for business owners (authenticator app or SMS, with backup codes and
   an owner reset on `/admin`) · SMS only for **phone confirmation + 2FA** (no password-free SMS login, no SMS to
   customers).
5. **Round 17 deployed** (birthday stamps removed, honest birthday / membership wording, promotion form without image /
   custom fields / limits, no «تفعيل الإشعارات؟» step after joining). The membership type was **kept** (it works as one
   timed level; only the "levels" claim was fake); the owner was told and can ask to hide it (one line in
   `src/config/cardTypes.ts`).
6. **Live test of every kept feature on silah.win** (`CHANGES-ROUND17.md` §5): all work. It found one bug: a web-card
   join could stay on «لحظة…» if the customer ignored Chrome's notification bubble. **Fixed and deployed** (e729688:
   the join waits at most 8 s, then opens the card).
7. **Round 17B, full review** (security, core logic, leftovers/honesty, UX/Arabic, operations): no high-severity issue;
   about 30 fixes (see `docs/rounds/CHANGES-ROUND17B.md`), **deployed 2026-12-12 (905b26a; e2e 85/0/2, 0 warnings)**;
   7 owner decisions listed in its §3 (privacy-policy text, kiosk sessions, barcode scan code, Apple void tombstones,
   delete the automation engine, scanner amount field, membership type).
8. **Owner: "Yes and do all the fixes".** A first privacy text naming the providers went live (8e29677); the owner then
   said **"don't mention we use Telegram, Hetzner and Supabase"**: the text was made generic (rule 14) and goes out with
   round 17C. **Round 17C** implements decisions 2–7 and the open items (`docs/rounds/CHANGES-ROUND17C.md`): server-side
   kiosk session, `CustomerCard.scanCode` in barcodes (the serial is the bearer key), `VoidedPass` for deleted Apple
   passes (30 days), the automation engine deleted, an optional purchase amount under «أضف ختمًا», plus smaller fixes.
9. **Round 17C deployed 2026-12-12 (3adcaf9; e2e green after a test fix; passes re-synced).** Follow-up **deployed** (f93bc87):
   Google class updates had been refused since 2026-12-07; the PATCH now sends `reviewStatus: "UNDER_REVIEW"`
   (`lib/wallet/google.ts`), Google answers 200 and the class stays `approved` (`CHANGES-ROUND17C.md` §4). Older notes of that evening:
10. **State before the deploy (kept for reference), round 17C:**
   - The owner said **"Yes"** to: apply the migration, run the full server tests, deploy if they pass.
   - **Migration `20261212170000_scan_code_voided_pass` is ALREADY APPLIED to production** (3 cards got scan codes;
     `VoidedPass` exists with RLS; advisors: only the usual INFO notes). The live site (old code) runs fine on it.
   - Code is **uncommitted on the PC** (`git status`: ~45 files incl. new `app/src/app/api/scanner/kiosk/route.ts`,
     `app/src/lib/policyVersion.ts`, the migration folder, `docs/rounds/CHANGES-ROUND17C.md`). tsc, eslint and unit
     tests (8/8 files) pass.
   - First e2e run aborted (two specs imported `POLICY_VERSION` from server-only `lib/consent.ts`; fixed by
     `lib/policyVersion.ts`). **A second full run was started** in `/opt/silah/c17` (copy + patch), log
     `/tmp/c17-results.log` on the VPS (script `/tmp/run-c17.sh`).
   - **If a new session starts here:** read `/tmp/c17-results.log` on the VPS. If e2e passed: `git fetch`, commit
     everything except `qa-2026-12-07/`, push, `ssh silah /opt/silah/deploy.sh`, the after-deploy checks (§8), then
     resync wallet passes so they show the scan code (a tmp script calling `syncWallets` for cards with
     `installedVia` apple/google), remove `/opt/silah/c17` and the /tmp files, fill RESULTS_PLACEHOLDER in
     CHANGES-ROUND17C.md, add the PROJECT-STATE history row, and confirm 0 `@silah.test` merchants. If it failed: fix,
     rerun, and tell the owner before deploying.

**Next (waiting for the owner, who said "we will do it later")**
- **Round 18, real e-mail: DEPLOYED 2026-12-13 (2783ea1)** (`docs/rounds/CHANGES-ROUND18.md`; the owner said "keep
  fixing and improving", then "Yes, deploy"). **E-mail is live since 2026-12-13:** restricted key «silah-server» (Mail Send only) installed with the script; its test e-mail to hello@silah.win was accepted (202). Sender `lib/email.ts` (SendGrid, log-only without `SENDGRID_API_KEY`),
  branded Arabic templates, confirmation link at sign-up (`/verify-email`), first card activation waits for it (only
  while the key is set), reset and staff invite by e-mail, `/admin` «تأكيده يدويًا», key script
  `deploy/set-sendgrid-key.sh`. Server tests passed (e2e 86/0/2, unit 9/9). To rotate: new key in SendGrid, rerun `ssh -t silah bash /opt/silah/repo/deploy/set-sendgrid-key.sh`, delete the old key;
  (the privacy-policy line was approved and added 2026-12-13); sign-up enumeration stays (decision 3 makes it unavoidable, report §2).
  Background: the owner now wants **Twilio for both e-mail and SMS** (2026-12-13), so e-mail goes through
  **Twilio SendGrid** instead of Resend (60-day free trial, then from $19.95/month; Resend would be free at our volume,
  same look for the customer). **Done 2026-12-13:** a SendGrid account (signed in with the owner's Twilio login; free
  60-day trial, ends **2027-02-11**, then a paid plan is needed) with **silah.win authenticated** (domain `em6634` and
  link branding `url612` both Verified; 8 records added in Cloudflare, all "DNS only": 6 CNAME + the
  `_cf-custom-hostname` TXT + `_dmarc` TXT `v=DMARC1; p=none;`). Still to do in the round: a restricted SendGrid API key
  (goes in on the server only), our branded Arabic templates, and the Verify "Email Integration" (then turn the
  service's Email channel back on). Sender `noreply@silah.win`. **Receiving:** Cloudflare Email Routing set up
  2026-12-13: `hello@silah.win` forwards to a Silah-only Gmail inbox the owner made (address kept in Cloudflare and
  `CLAUDE.local.md` only; never write it in the repo); Cloudflare added 3 MX, its DKIM `cf2024-1._domainkey` and the root SPF
  `v=spf1 include:_spf.mx.cloudflare.net ~all`; catch-all stays off (other addresses bounce). Whether to show
  `hello@silah.win` on the site is the owner's call (contact config is still empty). Then: confirmation link at sign-up (`Merchant.emailVerifiedAt` already exists,
  shown on `/admin`), a card goes live only after confirming, password reset by e-mail again (replaces the Telegram
  reset alert), staff invite by e-mail too, and sign-up stops revealing registered e-mails. Keep a log-only mode when no
  key is set (PC and the :3101 test server); tests read the code from the database; no test bypass in production code.
- **Round 19, phone + 2FA: DEPLOYED 2026-12-13** (`docs/rounds/CHANGES-ROUND19.md`; migration `20261213120000_two_factor` applied with the owner's yes; e2e green). Authenticator 2FA works now; **SMS is live since 2026-12-13:** restricted Twilio key «silah-server» in My first Twilio account (Verify only: service read, verification create, verification-check create) installed with `deploy/set-twilio-keys.sh`; its test code was sent. The showcase merchant's e-mail is not confirmed, so its dashboard shows the confirm strip and a new card would wait; the owner can press «تأكيده يدويًا» on `/admin/merchants/{id}` (the SMS privacy line was approved and added 2026-12-13, version 2026-12-13b). Background: on 2026-12-13 the owner's existing Twilio account (already upgraded, pay-as-you-go)
  has a Verify service named **«صلة»** (SID starts `VAea3f8f`; SMS on, Email off until the SendGrid integration exists,
  Fraud Guard on). **Naming rule (owner): Arabic first.** Send `locale: "ar"` by default, which gives
  «رمز تعريفك الخاص ب صلة هو 123456»; only an English-language request passes `locale: "en"` with the custom friendly
  name "Silah". Never mix both names in one message. **Sender name:** Twilio cannot register an alphanumeric sender for
  a Saudi-based brand, so codes come from Twilio's shared sender; a sender header reading «Silah» would need a local
  Saudi SMS provider (usually needs a CR). Do not create Twilio subaccounts or new accounts (owner). Then: confirm the merchant's phone by SMS code, optional 2FA (reuse `src/lib/totp.ts`
  from `/admin`; SMS as the alternative), 10 backup codes, «تذكّر هذا الجهاز 30 يومًا», a "reset 2FA" button on
  `/admin`, Saudi numbers only, rate limits; staff scanner logins unchanged. `sessionVersion` already signs a merchant
  out everywhere.
- Before either goes live: the privacy policy must name the e-mail and SMS processors (PDPL); the owner approves the
  text.
- Keys go in on the server only (never pasted in chat; if the owner pastes one, use it and mention rotation once).

**Still open from before**
- **Real Google Wallet save from an Android phone: waiting for the owner** (no Android phone yet). When they say they
  saved a card: run `npm run wallet:google-status` on the server (procedure in `app/docs/DEPLOY.md` › One-off
  scripts); expect `hasUsers=true`, a `callback:save` line and `installedVia=google` for that card (only `hasUsers` and
  `callback:save` prove a save); add one stamp and ask the owner to confirm the pass updated; offer to delete the test
  card afterwards (needs their yes).
- HSTS `preload`: the owner's call, not started (takes months to undo; ask first).
- TikTok tutorial videos: the owner was asked for the transcripts, a screenshot or one-line description of each, and
  why they picked it. When they arrive: compare with Silah's landing page, cards and pricing, propose a short list,
  change nothing until the owner picks.
