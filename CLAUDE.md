# Silah (صِلة): handbook for every new session

Claude Code reads this file automatically in every session opened in this folder, and cloud threads read it when they
clone the repo. It is the starting point. **The full picture** (infrastructure, history, open findings and their fix
plan, decisions made and pending) **is in [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md)**: read it before any
non-trivial work. Details live in the linked docs: read them before changing that area.
**Keep this file current:** when something here stops being true (a deploy, a new credential, an owner decision), update
it in the same change, and rewrite §10 (where we left off) at the end of every session. Last full update: 2026-12-19 (round 31 deployed; §10 has the full picture of where we stopped).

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
| `docs/rounds/CHANGES-ROUND<n>.md` | One report per work round (latest: **round 32**, review 2's «first café week» group (M2+L5, M1, M6, M21/L39/L41/L24, L1+L29, L4, L6, L7, L11, L22 + M18 text), built and server-tested, not deployed yet; round 31 = review 2's urgent group (M8 + L42 past fixed expiry, M7 builder errors, M16 /p/ removed, L8, M20, L27) + `showcase:check`, deployed 2026-12-19; round 30 = the larger group of the flow review (L5, L2, L8, M2, L7, M6, M7), deployed 2026-12-19; round 29 = the small items of the flow review (L1, L9, L11, L12, L14, L16), deployed 2026-12-19; round 28 = a suspended merchant sends nothing to customers (review M5), deployed 2026-12-19; round 27 = quick fixes from the 2026-12-19 flow review, deployed 2026-12-19; round 26 = round 11 leftovers: confirmed e-mail for wallet admins, limit lock, card-write slots, deployed 2026-12-19; round 25 = server watchdog + PC backup catch-up, deployed 2026-12-18; round 24 = Prisma 6 → 7.10.1, deployed 2026-12-14; round 23 = a lighter home page (live JS 238 → 212.5 KB gzipped), deployed 2026-12-14; round 22 = sign-up / dashboard / the owner's design rules, deployed 2026-12-14; round 21 = a shorter landing page, deployed 2026-12-14; round 20 = one plan with every feature (69.99 / 499.99), no «قريبًا», account deletion request, deployed 2026-12-13; round 19 = phone confirmation + optional two-step sign-in, deployed 2026-12-13, SMS live; round 18 = real e-mail through SendGrid, deployed 2026-12-13, live; round 17C = the owner's decisions from the review: kiosk session, scan code, voided Apple passes, engine removed, scanner amount field, 2026-12-12; round 17B = full review + fixes; round 17 = finish honesty (birthday, promotions, membership wording, no notifications pre-screen); round 16 = removed what only pretended to work; round 15 = small UX items from the QA report; round 14 = QA report fixes; round 13 = manual subscriptions; round 12 = admin area, PRs #1 and #2) |
| `deploy/` | Copies of the server scripts (`deploy.sh`, `silah.service`, backup, `pull-backups.ps1`) |
| `compare/` | Before/after screenshots |
| `restart-dev.cmd` | Restarts the local dev server (frees :3000, `prisma generate`, `npm run dev`) |

## 3. Stack

- Next.js **16.5**, App Router. `src/proxy.ts` is the middleware. **Read `app/AGENTS.md`**: this Next version differs
  from older ones, so check `node_modules/next/dist/docs/` before writing Next code.
- React 19 and Tailwind.
- Prisma **7.10** (generated client in `src/generated/prisma`, pg driver adapter `src/lib/prisma.ts`, CLI config
  `prisma.config.ts`) on **Supabase Postgres 17**:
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
  - `silah-backup.timer` (pg_dump at 03:00 UTC to `/var/lib/silah/backups/`);
  - `silah-watch.timer` (round 25, every 2 min): Telegram alert when the site, `/api/health` (database, scheduler), disk,
    nightly dump, certificate or the PC copy fails, and a «🟢» when fixed (DEPLOY.md › Watchdog).
- **Deploy:** push to GitHub `main`, then `ssh silah /opt/silah/deploy.sh`. The script runs: pull → `npm ci` → build into
  `.next.new` → `prisma migrate deploy` → swap → restart, and prints `local http 200`.
- **Backups:**
  - The PC pulls them via the Windows task "Silah backup copy" (5 min after log on and every 3 hours from 10:00),
    running `C:\Users\Agent\Silah-backups\pull-backups.ps1` (same file as `deploy/pull-backups.ps1`; keep both identical).
  - Each copy is SHA-256 checked and 30 days are kept.
  - Each good run touches `.pc-copy` on the server; the watchdog alerts if the PC has not copied for 3 days.
- **Health check:**
  - `curl https://silah.win` gives 200;
  - `systemctl is-active silah caddy silah-backup.timer`;
  - `journalctl -u silah --since -1h | grep -ci warn`;
  - `curl https://silah.win/api/health` gives `{"ok":true,…}`; `systemctl is-active silah-watch.timer`.

## 5. Current state (2026-12-14)

- PC = GitHub = VPS on `main` (80ae3c6 after round 31, deployed 2026-12-19; later docs-only commits need no deploy). Check `git log -1` on each.
- Public contact: `support@silah.win` is the only address that receives mail (Cloudflare Email Routing → the Silah
  Gmail; catch-all off). Shown on the landing «تواصل معنا» and the legal pages; Reply-To of every account e-mail.
- Latest deployed work (2026-12-14): round 24 (Prisma 7.10.1), round 23 (lighter home page), round 22 (sign-up,
  dashboard, design rules), round 21 (shorter landing). Before that round 20 (one plan with every feature, 69.99 / 499.99), and rounds 18–19 (real account e-mail,
  SMS codes, optional two-step sign-in), all 2026-12-13, with both keys installed the same day. Before that, rounds 16–17C (honesty and the full review), 2026-12-12; a live test
  then found every kept feature working (`CHANGES-ROUND17.md` §5).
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
- **E-mail and SMS (live since 2026-12-13):**
  - E-mail: **Resend since 2026-12-18** (domain silah.win verified, region Ireland eu-west-1, owner's Resend account
    signed in with GitHub; key «silah-server» = Sending access, silah.win only, `RESEND_API_KEY` in `app/.env.local` on
    the VPS; install or rotate: `ssh -t silah bash /opt/silah/repo/deploy/set-resend-key.sh`, which test-sends before
    saving). Resend DNS in Cloudflare, all DNS only: TXT `resend._domainkey`, CNAME `send` and `rsend`; receiving off,
    tracking off. SendGrid below stays as the fallback (used only when `RESEND_API_KEY` is absent).
  - E-mail (fallback, round 18): Twilio SendGrid, sender `noreply@silah.win` «صِلة», `src/lib/email.ts` + `emailTemplates.ts`. Sends the
    sign-up confirmation link (`/verify-email`; replies go to `support@silah.win`; a merchant's first card goes live only after confirming), password reset
    links and staff invites. Key `SENDGRID_API_KEY` in `app/.env.local` on the VPS (restricted «silah-server», Mail Send
    only). Install or rotate: `ssh -t silah bash /opt/silah/repo/deploy/set-sendgrid-key.sh` (checks the key, restarts,
    sends a test). Without the key (the PC, the :3101 test server) it is log-only and nothing waits for confirmation.
  - SMS: Twilio Verify service «صلة» (SID starts `VAea3f8f`) in "My first Twilio account", `src/lib/sms.ts`. Only for
    the owner's phone confirmation and two-step sign-in; Saudi mobiles only (`+9665…`); nothing to customers. Four
    `TWILIO_*` values in `app/.env.local` (restricted key «silah-server», Verify only). Install or rotate:
    `ssh -t silah bash /opt/silah/repo/deploy/set-twilio-keys.sh`. Without them the SMS options are hidden; the
    authenticator app works either way.
  - Naming rule (owner): Arabic first. Codes go with `locale: "ar"` («رمز تعريفك الخاص ب صلة هو …»); "Silah" only in
    an English message; never both names in one message. The sender is Twilio's shared sender (a «Silah» sender name is
    impossible through Twilio for a Saudi brand).
  - To turn either off: delete its lines from `.env.local` and `systemctl restart silah`.
  - Two-step sign-in: optional per business owner (authenticator or SMS), 10 backup codes, «تذكّر هذا الجهاز 30 يومًا»,
    reset from `/admin/merchants/{id}`. Staff scanner logins are unchanged; an owner with 2FA cannot use the scanner
    login with a password alone.
- **Real vs stub:**
  - **Plan:** one plan since round 20, «الباقة الكاملة», every feature, 69.99 SAR a month or 499.99 a year, final price
    (`src/config/plans.ts`). Nothing on the site mentions tax (owner).
  - Real: push, scheduler, wallets; since 2026-12-13 also account e-mail (Resend since 2026-12-18, SendGrid before: confirmation link, password reset,
    staff invite) and SMS codes (Twilio Verify: phone confirmation, two-step sign-in). Nothing is e-mailed or texted to
    customers.
  - Log only (`OutboxLog`): Meta. A duplicate phone at join is told to ask the cashier.
  - No online payments by design (round 13): trial → «اطلب الاشتراك» → the owner activates on `/admin/subscriptions`
    or with a one-time code. 3 grace days after an end, then the account locks (`src/lib/access.ts`).

## 6. Open items (owner-dependent or recorded, not started)

- SendGrid free trial ends 2027-02-11: no longer urgent, e-mail moved to Resend on 2026-12-18 (free up to 3,000 a month,
  100 a day). After the trial, delete `SENDGRID_API_KEY` from the server (otherwise it is only an unused fallback).
- Low, recorded 2026-12-12: the onboarding location search (OpenStreetMap) can pick the wrong place for a common
  district name (e.g. «حي العليا الرياض» → Al-Muzahmiyah). The merchant can move the pin or paste a Google Maps link;
  Google Maps (below) would fix it.
- Cosmetic: since the 2026-12-12 cloud-init update, `cloud-init status` shows "error" at boot (it looks for `enp1s0`;
  the interface is `eth0`). Networking and every service work.
- A separate **development database**. The PC points at production today, hence the guards in §7.
- Alerting: the server watchdog exists since round 25 (§4). Not covered: the whole VPS down (an outside check, owner's
  call; `CHANGES-ROUND25.md` §3). Owner alerts for leads, subscribe
  requests and redeemed codes are **live on Telegram since 2026-12-08** (bot @silah_alerts_bot; DEPLOY.md › Owner alerts).
- From round 11 (`CHANGES-ROUND11.md` §4): all closed or decided. Round 26 (2026-12-19) fixed the limit race, the
  global card-write lock and `WALLET_ADMIN_EMAILS`; the automation re-run risk went with the engine (17C); sign-up
  e-mail enumeration stays by decision; stateless logout is covered by «تسجيل الخروج من كل الأجهزة الأخرى».
- **Flow review 2026-12-19: `docs/REVIEW-2026-12-19-FLOWS.md`** (Arabic, for the owner): 1 high, 9 medium, 16 low
  findings from the server logs and three code reviews (customer, merchant, scanner + scheduler), with a suggested
  fix order. **All fixed:** rounds 27 (quick group), 28 (M5, owner: stop a suspended merchant's sends), 29 (small
  items) and 30 (larger group), all deployed 2026-12-19.
- **Flow review 2, 2026-12-19 evening: `docs/REVIEW-2026-12-19B-FLOWS.md`** (Arabic, for the owner): 18 review agents
  (8 finders by flow, a verifier per finder, a completeness critic) over 136 files + clean server logs. 64 findings after
  dedup: 1 high (RFM segment rules re-fire every visit), 21 medium, 42 low. **Nothing fixed yet.** Time-bound: the
  landing demo coupon `demo-coupon` has a fixed expiry 2026-12-31 in production (M8): from 1 Jan the «جرّبها» coupon
  issues expired cards. **Fix plan v2 after a critique panel:**
  `docs/PLAN-2026-12-REVIEW2-FIXES.md` (Arabic): rounds 31–38 by theme (31 = before 1 Jan + showcase protection), nine
  decisions with defaults, tests per round, owner steps, a showcase-invariants check, a calendar. Approved («اعتمد»). **Round 31 built** (report `docs/rounds/CHANGES-ROUND31.md`): the production
  `demo-coupon` row was changed to a 365-day duration on 2026-12-19 through /admin impersonation (owner signed in, Claude
  in Chrome edited it); `npm run showcase:check` (new, read-only) prints the showcase invariants. **Deployed 2026-12-19** (80ae3c6).
  **Round 32 built** (owner: «ابدأ»; report `docs/rounds/CHANGES-ROUND32.md`): one initial state for every issue path
  (welcome stamps that fill the card keep the reward; a points link replaces), M1 refusal for merchant-made profiles (a
  join-made profile with no card left is a fresh self-join), M6 refuse a stamp-count decrease, visit counting without
  referral/undo rows, day-based validity to the end of the Riyadh day, join limits 40/100, iPhone web-card push bar,
  honest scanner hints, paused-card labels. Waiting for «ارفع وانشر».
- Fixed and **deployed 2026-12-19** (498133f): `loadPass` / `findPass` treat a half-deleted row
  as not found (`app/src/components/customer/server.ts`), so `/app/[serial]` answers 404 instead of 500 while a card
  or account is being deleted. Server: unit 11/11, the customer e2e specs 39 passed / 2 skipped.
- Google Maps for the location picker: waiting on Google Cloud billing through CNTXT (Saudi accounts can't add a card
  directly; request sent 2026-12-07). Details in `docs/PROJECT-STATE.md` §7.
- Public contact e-mail is `support@silah.win` (2026-12-13, owner); no WhatsApp or phone yet. The landing «تواصل معنا»
  shows the e-mail and the call-back form.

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
15. **Product and pricing (owner, 2026-12-13):** ONE plan with every feature (`src/config/plans.ts`, 69.99 SAR a month /
    499.99 a year). The price is final: never mention tax / VAT anywhere on the site. Never show «قريبًا» / "coming
    soon" or any promise of something not built: build it or leave it out. Subscriptions stay manual (customer asks →
    we call → code from `/admin`); no online payments. Keep the landing "2x" / "30%" stats. No plan tiers, upgrade
    prompts or visible limits.
    **Landing (owner, 2026-12-14):** never name a city anywhere on the site (write «فريق سعودي»); no WhatsApp button
    until the owner asks; no legal-identity details on the site unless the owner raises it; contact stays the call-back
    form (Telegram alert) + `support@silah.win`. Layout: `docs/LANDING-SPEC.md` v3.
16. **Design rules (owner, 2026-12-14; «I don't want the site to look vibe coded»):** every grey on the brand hue (use
    `slate`, re-tinted; never `gray`/`zinc`/`neutral`/`stone` or hand-written hex), shadows tinted (`--shadow-color`),
    eased gradients (`easeGradient()`, `TEAL_PANEL`), a visible focus ring everywhere, button text never wraps, `svh`/`dvh`
    never `vh`, nothing scrolls sideways, no weight under 400 below 16px, urgency in words (not red alone), slashed zero
    on numbers people copy (`.zero`), overlapping things fade as one group, motion ≥ 24 fps, link previews per page.
    Details `docs/BRAND.md` §5.1b; enforced by `tests/e2e/design-rules.spec.ts` and ESLint; `app/scripts/fps-check.mjs`.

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
- Twilio's console moved to `1console.twilio.com` (2026-12-13): old deep links such as the API-keys page open "not
  found". Go to the account home → «API keys & auth tokens». The Verify list still opens at
  `console.twilio.com/us1/develop/verify/services`. SendGrid now calls restricted keys "Custom Access".
- A new API secret is shown once. Create it in the browser, leave that page open, and let the owner paste it into the
  key script; never read it into chat. Both providers' sign-ins expire; the owner signs in, Claude never types passwords.
- **Blank secrets with `VAR=` (empty), never `unset`,** on the :3101 test server: Next loads `.env.local` at start and
  fills in every undefined variable, so an unset key comes back. On 2026-12-13 a round 20 test run with `unset` used
  the real SendGrid key (sign-up e-mails to `@silah.test`, which cannot be delivered) and the owner's Telegram bot.
- Testing a web-card join in the user's real Chrome raises a real notification prompt. Issue the card with a `fetch`
  to `/api/issue/{slug}` instead, or test the join in the local browser pane (it refuses permission by itself).
- In the owner's Chrome an extension (probably AdGuard) hides the `/admin/login` 6-digit code box (`display:none`,
  not from our CSS), so sign-in fails with «البيانات غير صحيحة». Sign in from an incognito window, or pause the
  extension on silah.win (2026-12-14).

## 10. Where we left off (rewrite at the end of every session)

Last session: **2026-12-19**. PC = GitHub = VPS on 80ae3c6 (rounds 27–31, deployed; plus a docs commit). Every finding of the first 2026-12-19 flow review is fixed and live; of review 2, round 31 (the urgent group) is live and rounds 32–38 are planned in `docs/PLAN-2026-12-REVIEW2-FIXES.md`. Nothing uncommitted except the local `qa-2026-12-07/` folder
(never committed on purpose). Production: 1 merchant (the showcase), 3 customer cards, 0 `@silah.test` merchants.
The 2026-12-12 story (rounds 16, 17, 17B, 17C, the join fix, the Google class PATCH fix) is in `docs/PROJECT-STATE.md`
§4 and the round reports.

**Resume here (a new session starts with this block)**
- Plan v2 approved («اعتمد», all nine defaults). Round 31 deployed 2026-12-19 (80ae3c6). **Round 32 built, reviewed (3
  adversarial reviewers + verifier) and server-tested; waiting for «ارفع وانشر».** Next: round 33 (rules fire once). The `demo-coupon` data change is already done
  in production. Next rounds: 32 (first café week) … 38 (deploy script), per `docs/PLAN-2026-12-REVIEW2-FIXES.md`. Every round up to 31 is deployed; round 32 is built and tested, waiting for «ارفع وانشر»; next is round 33 of plan v2; the
  working tree is clean except `qa-2026-12-07/` (never committed).
- 2026-12-14 at a glance: rounds 21, 22 (+ phone, location, walkthrough follow-ups), 23 and 24 deployed; the
  walkthrough test merchant deleted through `/admin`; the showcase merchant's e-mail confirmed by hand; round 11 leftovers
  re-checked (most gone); the owner's `/admin` sign-in problem traced to a browser extension (§9); the «1» badge on
  الاشتراكات was a stale count (0 requests in the database; a reload clears it).
- The owner's way of working: one item at a time, easiest first («وحدة وحدة… في الاسهل»), each as a plan file in
  `docs/` → approval → build → server tests → «ارفع» (commit + push) / «انشر» (deploy). Reports in `docs/rounds/`.
- What is left, all small or waiting on the owner (details further down in this section):
  1. Done 2026-12-18: account e-mail moved to Resend (test e-mail delivered to support@). Still to see: a real sign-up
     confirmation through Resend (item 2 covers it).
  2. A live e-mail confirmation test: the owner signs up at silah.win/signup with support@silah.win; Claude checks
     and deletes it on their yes.
  3. A real Google Wallet save from an Android phone (owner has none yet), then `npm run wallet:google-status`.
  4. Launch gaps the owner decides on: legal identity, WhatsApp number, bank/invoice process (the uptime alert is round
     25; an outside check for a whole-server outage is still the owner's call).
  5. Google Maps for the location picker (waiting on Google Cloud billing via CNTXT).
  6. Engineering, not started: a separate development database (the PC and tests use production today). The small
     round 11 items are done: round 26, deployed 2026-12-19 (41a2171, «اعتمد» → «ارفع و انشر»), report
     `docs/rounds/CHANGES-ROUND26.md`. Then (owner: «صلحها ودور على تفاصيل في الوورك فلو عندنا اخطاء»): the
     `/app/[serial]` 500 fixed and deployed (498133f) and a full flow review written to
     `docs/REVIEW-2026-12-19-FLOWS.md` (H1 = a scheduled one-customer push is sent twice). Next: the owner picks
     which findings to fix (suggested order at the end of that file). The owner said «ابدأ الجولة السريعة»: **round 27**
     built, server-tested (unit 12/12, e2e 110 + fixes) and **deployed 2026-12-19** (9950ba2, «ارفع وانشر»), with the
     new Caddyfile on the server (raw IP → 301 to https://silah.win). Report `docs/rounds/CHANGES-ROUND27.md`. Then M5 (owner:
     «ايه اكيد» = stop a suspended merchant's sends): **round 28** built, server-tested (e2e 112/0/2) and **deployed
     2026-12-19** (6393bbc, «ارفع وانشر»), report `docs/rounds/CHANGES-ROUND28.md`. Then (owner: «نبدا بالصغيرة»): **round 29** = L1, L9, L11, L12, L14, L16, built, server-tested and
     **deployed 2026-12-19** (a0de61d, «ارفع وانشر»), report `docs/rounds/CHANGES-ROUND29.md`. Then (owner: «ابدأ» → plan `docs/PLAN-2026-12-REVIEW-LARGER.md` → «اعتمد»): **round 30** = the larger group (L5, L2, L8, M2, L7,
     M6, M7), built, server-tested (e2e 124/0/2) and **deployed 2026-12-19** (0d894e2, «ارفع وانشر»), report
     `docs/rounds/CHANGES-ROUND30.md`. With it, every finding of the 2026-12-19 review is fixed. Then (owner: «دور على
     تفاصيل في الوورك فلو عندنا اخطاء فيها عشان نصلحها بعد», ultracode): **a second review**,
     `docs/REVIEW-2026-12-19B-FLOWS.md`, 64 findings (1 high, 21 medium, 42 low), nothing fixed yet; **M8 is
     time-bound (demo coupon expires 2026-12-31)**; the owner asked «evaluate and critique the plan… improve» → 4 critics + a verifier (116
     claims, 91 held, 2 refuted) → **plan v2 `docs/PLAN-2026-12-REVIEW2-FIXES.md`**, rounds 31–38, **waiting for «اعتمد»**.
  7. Owner-only choices: HSTS preload; TikTok tutorial ideas (waiting for their notes).
- **Round 25 (2026-12-18, owner: «خلنا نسوي 1 و2»): watchdog + PC backup catch-up, deployed** (9e2e9c0, «ارفع وانشر»);
  `silah-watch.timer` installed and quiet; PC task runs at log on + every 3 h. Report
  `docs/rounds/CHANGES-ROUND25.md`. The owner also asked to move account e-mail to Resend (another session).
- Deploy output since round 24 shows a Prisma "update available" box during `migrate deploy`: harmless (7.10.1 is
  pinned on purpose; upgrade only as its own round).

**What happened on 2026-12-13, in order**
1. **Twilio:** Verify service «صلة» created in the owner's main account "My first Twilio account" (Arabic-first naming,
   §5 › E-mail and SMS). By mistake a "Silah" subaccount (closed) and a separate "Silah" account were also created that
   day: never create subaccounts or accounts again (owner).
2. **SendGrid:** account made with the owner's Twilio login (free trial ends **2027-02-11**); silah.win authenticated
   (domain `em6634`, link branding `url612`, `_dmarc` `p=none`; records in Cloudflare, all "DNS only").
3. **Receiving mail:** Cloudflare Email Routing, `hello@silah.win` (later replaced by `support@`, see 10) → a Silah-only Gmail inbox (address only in
   Cloudflare and `CLAUDE.local.md`). Catch-all off.
4. **Round 18, real e-mail, deployed** (2783ea1; e2e 86/0/2). Privacy line for the e-mail provider (generic) deployed
   (60f0b99, policy version 2026-12-13).
5. **Round 19, phone confirmation + optional two-step sign-in, deployed** (358513f) with migration
   `20261213120000_two_factor` (owner's yes; advisors clean). Privacy line for the SMS provider deployed (08bf944,
   policy version 2026-12-13b).
6. **Keys:** the owner asked Claude to create both keys in Chrome, then pasted them into the two scripts themself:
   - SendGrid key «silah-server»: Custom Access with only **Mail Send = Full**. Test e-mail to hello@silah.win: 202.
   - Twilio key «silah-server»: Restricted, **Verify only** (service Read, verification Create, verification-check
     Create). Twilio answered with the service name «صلة»; a test code went to the owner's phone.
   - **E-mail and SMS are live.** Site restarted, pages 200, 0 warnings. Docs commit 7710599.
7. **Readiness check + new direction (owner, in Arabic):** full health check of PC, GitHub, VPS, database, backups and
   every connected service: all working. The owner wants **one plan with every feature, 69.99 SAR/month or 499.99
   SAR/year, final price, no VAT mentioned anywhere**, manual subscriptions as today (customer contacts us → we contact
   them → code from `/admin`), and **no «قريبًا» anywhere**. Plan written: `docs/PLAN-2026-12-ONE-PLAN.md` (Arabic,
   version 2 with the owner's corrections; approved, see 9). The owner said to KEEP the landing "2x" / "30%" stats and
   the referral and gift sentences, and to drop the online-payment and VAT ideas entirely (rule 15).
8. **Referral and gift verified and deployed:** new e2e `tests/e2e/referral-gift.spec.ts` (referral on first visit and
   at issue, paid once to both sides; gift balance, «من» and dedication, top-up, spend, no overdraft). Built the
   «الإحالة» section on the customer page (who brought them, whom they brought, visited or not) so "تتبّع من دعا من" is
   literally true; the landing gift bullets now read «رصيد مدفوع مسبقًا يُهدى لمن تحب» · «تصل إلى الجوال في ثوانٍ مع
   رسالة إهداء» · «يُخصم من الرصيد مع كل شراء». Server tests 7/7. Deployed (614f1c3).
9. **Round 20 approved and DEPLOYED** (owner: "اعتمد الخطة…", then "يالله تم"; d8041f5 + cba1c5a, docs f344838):
   - one plan «الباقة الكاملة», 69.99 / 499.99 SAR, every feature, no limits shown (fair-use ceiling 1000);
   - every «قريبًا» removed; «اطلب حذف حسابي» (Telegram alert) + `/admin` «حذف الحساب» (type the e-mail);
   - terms §5–6 rewritten (policy 2026-12-13c);
   - 5 unused tables and `Merchant.apiKey` dropped (two migrations, two deploys, no downtime);
   - server e2e 92/0/2; live checks passed, 0 warnings.
   - **Incident found while testing:** `unset` did not keep secrets from the :3101 test server (Next reloads
     `.env.local`). The first round 20 run sent sign-up e-mails to `@silah.test` and owner Telegram alerts; runs
     since 2026-12-08 likely alerted Telegram too. The procedure now blanks them (`VAR=`), see §9 and DEPLOY.md.
10. **Public support address, deployed** (owner: "سوها support وانشر"; 0d67822): Cloudflare rule `support@silah.win` →
    the Silah Gmail (Active); the landing «تواصل معنا» and the legal pages show it; every account e-mail has it as
    Reply-To (SendGrid sandbox send with `reply_to`: 200). The `hello@` rule was then deleted (owner): support@ is the only route. Live: pages 200,
    support@ on /, /terms, /privacy, /data-protection; 0 warnings. (`CHANGES-ROUND20.md` §1c.)
11. **hello@ removed, support@ tested end to end** (owner: "خلنا نحذف hello", "جرب ارسل لي رسالة", "تاكد ان كل شي
    محدث"): Cloudflare rule `hello@silah.win` deleted; `deploy/set-sendgrid-key.sh` now tests with support@. A real
    test e-mail from noreply@ to support@ (SendGrid 202) was forwarded to the Silah Gmail, and the owner's reply to it
    went to support@ and was forwarded too (Cloudflare activity log): Reply-To works. Deployed 7958e4b so the server's
    script matches; PC = GitHub = VPS, pages 200, 0 warnings.
12. **Round 21, a shorter landing page, deployed 2026-12-14** (b5ffc70; owner: evaluation → «سوي خطة» → critique and
    improve → «خلاص حسن و عدل» → «ارفع وانشر»). Plan `docs/PLAN-2026-12-LANDING.md` (v2), report
    `docs/rounds/CHANGES-ROUND21.md`, layout `docs/LANDING-SPEC.md` v3.
    - **Phone page 22 → 11.5 screens** (prices from the 15th to the start of the 8th); desktop 16 → 10.
    - Card types swipe on phones (4 columns on desktop); tool text visible (no «+»); steps as five lines.
    - Trust band and the floating phone bar removed; three trust lines under the price («فريق سعودي…»).
    - No city named on the page (owner); menu البطاقات / المزايا / الأسعار / الأسئلة.
    - `Organization` + `FAQPage` JSON-LD.
    - Server e2e: 93/1/2, the failure fixed, re-runs 11/11.
    - zstd in Caddy tried and reverted (larger JS than gzip).
    - JS weight unchanged (243 KB gzipped): it is the shared app bundle.
13. **Round 22, deployed 2026-12-14** (16bcd32; owner: «قيّم صفحة التسجيل ولوحة التحكم» → «سوّ خطة» → «قيّمها وحسّنها» →
    the design checklist merged into one plan → «اعتمدها» → «ارفع» (commit and push) → «انشر»). Plan
    `docs/PLAN-2026-12-ROUND22.md` (v3), report `docs/rounds/CHANGES-ROUND22.md`, design rules rule 16 above.
    - Fixes: «بطاقتك جاهزة» fits a phone; sign-up wording; a join link previews as the shop (`/og/card/[slug]`).
    - Design system site-wide (rule 16). Short home until 10 visits; phone bar with «الماسح» and «المزيد»; welcome
      window without repeats; builder order type → design → info → settings with «إعدادات متقدمة» folded.
    - Server: unit 10/10; e2e 98 passed / 3 failed (fixed) / 2 skipped; re-runs green (16/17 then 4/4).
    - Live after deploy: pages 200, /dashboard 307, cross-site POST 403, 0 warnings; the join link previews as
      «القهوة العاشرة علينا — قهوة الرُّكن» with `/og/card/demo-stamp` (PNG 200); public design-rules 4/4 against
      silah.win; motion on live p95 13.8–13.9 ms (~72 fps).
    - Note: «ارفع» alone = commit and push; «انشر» = deploy (owner's words, 2026-12-14).
    - **Phone follow-up, deployed** (37bb56f; owner's iPhone screenshots «مو مرتب»): device tabs were cut off (my
      nowrap rule) → phone labels «iPhone · أندرويد · بطاقة ويب»; card types blank and demos black on iOS
      (`content-visibility`, CSS mask) → removed / overlay; nothing starts hidden before reveal any more (slide only).
      New check: cut-off button text. Live: public design rules 8/8 in Chrome and WebKit, tabs fit at 320, a full-page
      WebKit capture of silah.win shows every section. Lesson: check new layout in WebKit (`--project=iphone15-webkit`
      locally, read-only public pages) before deploying.
    - **Location window fix, deployed** (b8251e2; owner: «حطيت رابط موقع ماضبط» + a screenshot of «Access blocked» map
      tiles): map tiles now come through `/api/tiles` (cached, OSM was refusing browsers); Apple Maps links, pasted
      coordinates and links without `https://` set the pin; «بحث» on a place just set no longer says «لم نجد نتائج».
      Live: a real `maps.app.goo.gl` link set the pin, every tile 200 from silah.win. `CHANGES-ROUND22.md` §1d.
      Then (96e81bc, deployed): links from the Google Maps app on an iPhone (`?g_st=ic`, name + `ftid` only) get the pin
      from Google's place data; the owner's «بيكو Piko، الربوة، حفر الباطن» link set the pin live (28.41078, 45.95593).
    - **Live walkthrough as merchant + customer, fixes deployed** (59139c1; owner: «جرب التطبيق كامل… كأنك العميل», then
      «صلحها»). A throw-away merchant «مقهى التجربة» (temporary inbox, NOT `@silah.test`; the owner typed its password
      and confirmed its e-mail) went sign-up → card → join → scanner stamps → reward → redeem → customers → messages →
      subscription request: all worked. Fixed: texts follow the stamp count (`retargetCount`), «لأنه لم يوافق», date hints
      «يوم / شهر / سنة», one subscription length choice. `CHANGES-ROUND22.md` §1e. That test merchant and everything it
      owned were deleted on 2026-12-14 (owner: «احذفه»), from `/admin` «حذف الحساب» after the owner signed in; the
      database then had 1 merchant (the showcase), 3 customer cards, 0 `@silah.test`.
    - Open: the live e-mail confirmation test needs the owner to sign up at silah.win/signup with support@silah.win
      (Claude does not type passwords on the live site); then Claude checks and deletes it on the owner's yes.

**Next (the owner's call; nothing in progress)**
- Landing, owner decisions recorded 2026-12-14: never name a city (write «فريق سعودي»); a WhatsApp «تواصل معنا» button
  is for later (not on the site until the owner says so); the terms' jurisdiction line (§16, «مدينة الرياض») stays.
- **Round 23, a lighter home page** (owner: «كلهن بس وحدة وحدة خلنا نبدأ في الاسهل» → plan `docs/PLAN-2026-12-LANDING-JS.md` → «الصفحة الرئيسية فقط»):
  - card-type examples are built on the server (`showcaseItems.ts`);
  - the QR encoder is out of the home page (`QrSlot` / `QrSyncProvider`; the dashboard is unchanged);
  - home JS 246.4 → 217.6 KB gzipped;
  - server unit 10/10, e2e 106/0/2;
  - **deployed 2026-12-14** (5c9b9d1, «ارفع وانشر»); live home JS 238 → 212.5 KB, pages 200, 0 warnings.

  Report `docs/rounds/CHANGES-ROUND23.md`.
- **Round 24, Prisma 6 → 7.10.1** (owner: «ابدأ» → plan `docs/PLAN-2026-12-PRISMA7.md` → «خلاص فكر وسو اللي تقترح»):
  - pg driver adapter `src/lib/prisma.ts` (pool 5, Prisma 6 timeouts), `prisma.config.ts` (CLI on `DIRECT_URL`);
  - generated client in `src/generated/prisma`, git-ignored, made by `postinstall`, `moduleFormat = "cjs"` (Playwright
    cannot load the ESM output);
  - `overrides.effect ^3.22.6` → `npm audit` 0 (Prisma 7.10.1 alone still pins effect 3.20.0);
  - `scripts/shoot-brand-v2.cjs` → `.ts`;
  - from the PC, queries ~140 ms instead of ~650 ms;
  - server unit 10/10, e2e 106/0/2 (the first run caught the ESM problem);
  - **deployed 2026-12-14** (dab194b, «ارفع و انشر»): pages 200, 0 warnings, migrations up to date, wallets READY.

  Report `docs/rounds/CHANGES-ROUND24.md`.
- The showcase merchant's e-mail was confirmed by hand on 2026-12-14 (`/admin` «تأكيده يدويًا», owner's go-ahead);
  it stays `trial = false`, `paidUntil = null`.
- Round 11 open items re-checked 2026-12-14: the automation double-accrual risk is gone (engine removed in 17C, no
  scheduled job writes a balance); merchants have «تسجيل الخروج من كل الأجهزة الأخرى»; a duplicate phone at join is
  sent to the cashier. The three small ones left (plan-limit race, the in-process card-write lock,
  `WALLET_ADMIN_EMAILS` without a confirmed e-mail) are round 26, 2026-12-19.
- The owner can ignore the test Telegram alerts of 2026-12-13 (subscribe requests, a deletion request). The support@
  test e-mail arrived (they replied to it).
- Not yet seen by eye on the live dashboard: the new settings › الاشتراك page, the «الإحالة» section and the delete
  request (the server e2e covers them). Worth a look with the owner's own login.
- **E-mail moved to Resend on 2026-12-18** (owner: «set up Resend»), so the SendGrid trial end (2027-02-11) no longer
  stops e-mail. Resend free plan: 3,000 e-mails a month, 100 a day; if the 100 a day is ever near, a paid plan.
- Twilio is pay-as-you-go (balance $20 on 2026-12-13); each SMS code to Saudi is charged; Fraud Guard is on. No
  alerting, so glance at the balance now and then.
- Launch gaps (owner, from the "can we sell?" review): legal identity (freelance document or CR) on the site and in the
  terms; a WhatsApp business number in `src/config/contact.ts`; bank account and invoice process; a full live
  walkthrough (sign-up → confirm e-mail → card → join → stamp → redeem); an uptime alert. Soft launch with 3–5 known
  merchants is fine before these.
- Optional, recorded in the round 18/19 reports: phone confirmation
  stays in Settings (not at sign-up); close the unused separate Twilio "Silah" account (SID starts `AC8ac99e`); a local
  Saudi SMS provider for a «Silah» sender name (needs a CR); Twilio Verify "Email Integration" (not used by the app);
  sign-up e-mail enumeration stays (decision 3 makes it unavoidable).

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
