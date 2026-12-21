# Silah (صِلة): handbook for every new session

Claude Code reads this file automatically in every session opened in this folder, and cloud threads read it when they
clone the repo. It is the starting point. **The full picture** (infrastructure, history, open findings and their fix
plan, decisions made and pending) **is in [docs/PROJECT-STATE.md](docs/PROJECT-STATE.md)**: read it before any
non-trivial work. Details live in the linked docs: read them before changing that area.
**Keep this file current:** when something here stops being true (a deploy, a new credential, an owner decision), update
it in the same change, and rewrite §10 (where we left off) at the end of every session. Last full update: 2026-12-21 (round 41 deployed, 530064c; §10 has the full picture of where we stopped).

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
| `docs/rounds/CHANGES-ROUND<n>.md` | One report per work round (latest: **round 41**, the third defect hunt `docs/REVIEW-2026-12-21C-HUNT.md` (accessibility and RTL, time, performance at growth, authorization, data lifecycle, wallet protocol, unusual input: 42 findings, all fixed by six file-owning agents + 26 review findings), **deployed 2026-12-21 (530064c)**; round 40, the five items the verification had deferred (ONB-3 `/api/geocode`, W1 `extra.webAt`, W2 Google `validTimeInterval: null`, AUT-2 `JOB_CONCURRENCY`, AUT-3 `enabledAt`) + the 41 findings of the second defect hunt `docs/REVIEW-2026-12-21B-HUNT.md` (security ceilings and body caps, data-integrity guards, phone UX, merchant edge cases, operations, honest copy), **deployed 2026-12-21 (9fa4bbb), new root `deploy.sh` and Caddyfile body limit installed**; round 39, fixes from the 2026-12-21 workflow verification (`docs/REVIEW-2026-12-21-WORKFLOWS.md`: full suite 169/0/2 on the live code, wallet preflight live, live probes, 7 workflows traced by 13 agents → 13 suspected defects, 5 confirmed): ADM-1 lifetime activation from an emptied months field, SCN-1 gift once-a-day inverted, AUT-1 stopped-account sends shown «تم», DASH-2 segments per person, ONB-2 honest confirm-e-mail strip, DASH-1 legacy «05…» phones, SCN-2 kiosk with pending operations, selftest assertions, docs drift, **deployed 2026-12-21 (608a199)**; round 38, the deploy script (plan M17: `npm ci` only on a lock change, hard-link rollback copy, health wait + rollback, lock, drill flags) + watchdog L33 (scheduler `disabled`, Apple certificate 60 days) + the scheduler-status fix the drill found, **deployed 2026-12-21 (ae32ba0), new root script installed and used twice**; round 37, review 2's «admin + account» group (M15/L28 admin edit of phone and e-mail, L30 Arabic digits in authenticator codes, L26 honest SMS-down step, L31 admin sign-out ends a genuine impersonation, L34 suspended merchant = no new joins, L35 masked e-mail in the delete audit), **deployed 2026-12-20 (ae6ec62)**; round 36b, the QA retest's quick group (SIL-04 per-card wording, SIL-06 activation feedback, SIL-07 refresh on return, SIL-01 `/seen` hardening, SIL-03 test, SIL-11 tour controls, SIL-12 caption), **deployed 2026-12-20 (2f259dd)**; round 36d = the RFM editor hidden (defaults for everyone) + the offers part of the one join consent (owner, 2026-12-20), deployed 2026-12-20 (8e42685); round 36c = Latin-only passwords and account e-mails + a real gear icon (owner, 2026-12-20), deployed 2026-12-20 (a9a71a0); round 36 = review 2's «scanner + kiosk» group (M13/L23 the kiosk takes the code under the barcode and speaks to the customer, M14 the server session alone opens the kiosk, L20 raw-code cooldown, L21 kiosk-exit lock apart from /login, L25 queued-time clamp), **deployed 2026-12-20 (bd21e58)**; round 35 = review 2's «wallet state» group (M4/L9 `walletState` from evidence, M5 «إزالة البطاقة» keeps the Apple registrations, M3 pending membership = live pass, M19 `google_void` jobs, L36 privacy disclosure + policy version 2026-12-20), **deployed 2026-12-20 (d7cb582)**; round 34b = the quick group of the external QA report of 2026-12-20 (SIL-05 localhost redirects, SIL-08 `full=1`, SIL-06 builder activation, SIL-09 gift template amounts, SIL-03 self-referral note, SIL-04 visit labels + one predicate, showcase counts), deployed 2026-12-20 (39bde5d); round 34 = review 2's «send-time guards» group (M12/L13 48-h wait then «لم تُرسل», L16/L32 `sendGuard.ts`, L12/L15 promotion + card deletion, L10 09:00/17:00 default, L17 Riyadh day filters, L37/L38), deployed 2026-12-20 (e5ee072); round 33 = review 2's «rules fire once» group (H1 RFM walk, L19 per customer, M9 once per lap, M10 ordinals, L18 birthday text), deployed 2026-12-20 (0cd424f); round 32 = review 2's «first café week» group (M2+L5, M1, M6, M21/L39/L41/L24, L1+L29, L4, L6, L7, L11, L22 + M18 text), deployed 2026-12-19; round 31 = review 2's urgent group (M8 + L42 past fixed expiry, M7 builder errors, M16 /p/ removed, L8, M20, L27) + `showcase:check`, deployed 2026-12-19; round 30 = the larger group of the flow review (L5, L2, L8, M2, L7, M6, M7), deployed 2026-12-19; round 29 = the small items of the flow review (L1, L9, L11, L12, L14, L16), deployed 2026-12-19; round 28 = a suspended merchant sends nothing to customers (review M5), deployed 2026-12-19; round 27 = quick fixes from the 2026-12-19 flow review, deployed 2026-12-19; round 26 = round 11 leftovers: confirmed e-mail for wallet admins, limit lock, card-write slots, deployed 2026-12-19; round 25 = server watchdog + PC backup catch-up, deployed 2026-12-18; round 24 = Prisma 6 → 7.10.1, deployed 2026-12-14; round 23 = a lighter home page (live JS 238 → 212.5 KB gzipped), deployed 2026-12-14; round 22 = sign-up / dashboard / the owner's design rules, deployed 2026-12-14; round 21 = a shorter landing page, deployed 2026-12-14; round 20 = one plan with every feature (69.99 / 499.99), no «قريبًا», account deletion request, deployed 2026-12-13; round 19 = phone confirmation + optional two-step sign-in, deployed 2026-12-13, SMS live; round 18 = real e-mail through SendGrid, deployed 2026-12-13, live; round 17C = the owner's decisions from the review: kiosk session, scan code, voided Apple passes, engine removed, scanner amount field, 2026-12-12; round 17B = full review + fixes; round 17 = finish honesty (birthday, promotions, membership wording, no notifications pre-screen); round 16 = removed what only pretended to work; round 15 = small UX items from the QA report; round 14 = QA report fixes; round 13 = manual subscriptions; round 12 = admin area, PRs #1 and #2) |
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
  - `silah-watch.timer` (round 25, every 2 min): Telegram alert when the site, `/api/health` (database, scheduler; since
    round 38 a scheduler reported `disabled` counts as a failure, since round 40 `errors` = three ticks in a row with a
    failing step too), disk, nightly dump, HTTPS certificate, the Apple pass
    certificate (< 60 days, round 38) or the PC copy fails, and a «🟢» when fixed (DEPLOY.md › Watchdog).
- **Deploy:** push to GitHub `main`, then `ssh silah /opt/silah/deploy.sh`. The script (round 38) runs: pull → `npm ci`
  only when `package-lock.json` changed (sha256 stamp in `node_modules/.silah-lock-sha256`; a hard-link copy is kept at
  `/opt/silah/repo/.node_modules.old`) → `prisma generate` → build into `.next.new` → `prisma migrate deploy` → swap
  (previous build kept as `.next.old`) → restart → waits up to 45 s for `/api/health` `ok:true`, else **rolls back**
  (`.next.old` restored, the failed build kept as `.next.failed`, modules restored, exit 1; the checkout stays on the new
  commit) and prints `local http 200`. One deploy at a time (`flock`). `/opt/silah/deploy.sh` is a root-owned copy the
  deploy never updates: when `deploy/deploy.sh` changes it prints a `NOTE:` and the owner reviews the diff and installs
  it by hand (DEPLOY.md › Update). Never `bash -x` the server scripts (secrets in the trace).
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

## 5. Current state (2026-12-19)

- PC = GitHub = VPS on `main` (530064c after round 41, deployed 2026-12-21; later docs-only commits need no deploy). Check `git log -1` on each.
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
    Type ID, then `wallet:install` (steps in WALLETS.md › Renewing). The watchdog alerts once a day from 60 days before
    (2027-11-07, round 38).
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
  honest scanner hints, paused-card labels. **Deployed 2026-12-19** (cc098ae).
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
17. **Scope (owner, 2026-12-21; «ما لك شغل فيها»):** the legal identity, invoicing, bank, WhatsApp, the launch «gaps»
    list and the payment gateway (the owner will add one later) are the owner's alone: never raise, audit or list them
    in reports, plans or a «وش اللي بعده» answer, and leave that copy on the site as it is. Claude's job is the
    platform: test every workflow end to end, check that everything works (database, cards, wallets, scanner,
    automations, admin), find and fix what does not.
18. **No deferrals (owner, 2026-12-21; «لا تأجل شي»):** a confirmed or partly-confirmed finding is fixed in the same
    round, however low. If a fix truly needs a decision or a device, say exactly what is needed; never a «deferred
    with a reason» list. After each round, run a fresh defect hunt with lenses the previous one did not use.

## 8. Verify a change

On the PC (fast, no database):
```
cd app; npx tsc --noEmit; npx eslint .
```
On the server (full; procedure in `app/docs/DEPLOY.md` › "Running the test suites"):
- `npm run test:unit`: every `tests/unit/*.test.ts` (32 files after round 41; 25 files on 2026-12-21 before rounds 40–41: pushRules 47, round34 49, round8-model 51, round8-scheduler 37, round37 37, admin 27, …; no database).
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
- **Per-round server procedure (rounds 26–32):** on the PC `git add -N <new files>`; `git diff HEAD --binary -- app >
  rNN.patch`; `git reset <new files>`. On the server (detached, `nohup bash /tmp/rNN-run.sh > /tmp/rNN.log 2>&1 < /dev/null &`):
  `cp -a /opt/silah/repo /opt/silah/rNN`, `git apply` the patch as user silah, `npm run test:unit`, throw-away wallet keys
  (`npx tsx scripts/wallet-dev-keys.ts > /tmp/wallet-dev.env`), `next dev -p 3101` with `NEXT_DIST_DIR=.next-review
  SCHEDULER_DISABLED=1 SCHEDULER_MANUAL_TICKS=1` and every secret blanked (`TELEGRAM_* RESEND_API_KEY SENDGRID_API_KEY
  TWILIO_*` = empty), Playwright `--project=desktop` with `E2E_CHANNEL=chromium E2E_BASE_URL=http://127.0.0.1:3101`
  (focused specs, then the full suite), kill the :3101 pid, count `@silah.test` merchants (must be 0), `npm run
  showcase:check`, delete the copy and the /tmp files. Poll the log for «=== END» from the PC in a background Bash.
  Before the server run, an adversarial review of the diff (Workflow: 3 reviewers + 1 verifier) is cheap and has paid
  for itself every time.
- Wallets: `npm run wallet:selftest` (46 checks) and `npm run wallet:preflight -- --live`.
- Google Wallet saves (read-only): `npm run wallet:google-status` on the server shows, per card, Google's `hasUsers`,
  the save callbacks received and each class's review status.

After a deploy, check:
- the deploy printed no `== ROLLBACK` line, and `app/.next.old`, `app/.next.failed` and `/opt/silah/repo/.node_modules.old`
  are absent (after a rollback: read `.next.failed`, then delete it);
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
- Playwright specs cannot import `server-only` modules (scheduler, weekly, outbox): the import crashes the whole run
  before any test. Run such code in a child process with `npx tsx --conditions=react-server` (`tests/e2e/tick-merchant.ts`,
  `tests/e2e/visits-probe.ts`) and parse its stdout.
- Read an `APIResponse` body before `dispose()` of its request context, or `json()` throws «Response has been disposed».
- Deleting a route leaves a stale `app/.next/dev/types/validator.ts` that breaks `tsc`: `rm -rf app/.next/dev/types`.
- Server test scripts derived with `sed` from an older one went wrong twice on 2026-12-19 (an old patch path, the wrong
  spec list). Write the spec list and the copy name explicitly and `grep` them before starting the run.
- `scanner-counter.spec.ts` «continuous scan» has a timing assertion (< 5500 ms) that flakes under load in a focused
  phase; it passed in every full run. Re-run before suspecting a change.
- Production data changes (e.g. a showcase card setting) go through /admin «فتح لوحة التاجر كأنك هو» with the owner
  signed in; Claude in Chrome then works in a new tab of the same Chrome profile (the admin cookie is shared). Computer
  use sees browsers read-only (screenshots only): use it just to look at what the owner opened.
- The default join form has only a phone field: a `name` in an API join body is ignored (the profile name becomes
  «عميل»); tests that need a name set it in the database.
- `serializeConfig()` returns row-shaped fields (`design` is a JSON string): read numbers through `configFromRow()`.
- `.next/dev/types` aside, the PC dev server on :3000 may be running; never start a second one with Bash.

## 10. Where we left off (rewrite at the end of every session)

Last session: **2026-12-21**. PC = GitHub = VPS on **530064c** (round 41, deployed 2026-12-21 on «ارفع و انشر», one normal run, all live checks green; before it 9fa4bbb = round 40, deployed the same day: two deploy runs (the round-38 root script, then the round-40 one after its hand install), the Caddyfile body limit installed + a 413 matcher added live, health ok, no rollback; later docs-only
commits need no deploy). Uncommitted on the PC: only the local `qa-2026-12-07/` folder (never committed on purpose). Production: 1 merchant (the
showcase, `trial = false`, `paidUntil = null`), 4 customers, 4 customer cards (after the 2026-12-21 QA clean-up), 8 `demo-*` cards active, `demo-coupon` now expires
by **duration** (changed 2026-12-19 through /admin impersonation), 0 `@silah.test` merchants. `npm run showcase:check`
(read-only) prints exactly these invariants, plus (round 34b) an informational line with the showcase merchant's customers,
customer cards and cards joined in the last 7 days: run it after every round's tests and after every deploy.

**Resume here (a new session starts with this block)**
- **In one paragraph (2026-12-21, end of session):** every round up to **41** is built, tested on the server and
  **deployed** (live = 530064c, docs 5505800; PC = GitHub = VPS). Nothing is uncommitted except the local
  `qa-2026-12-07/` folder, nothing is deferred (rule 18), nothing is pending on the server, the root `deploy.sh` and the
  Caddyfile are the round-40 versions. Production: 1 merchant (the showcase), 4 customers, 4 customer cards, 0
  `@silah.test`. **Next, in this order:** (1) the owner's phone checks (below «Owner phone checks»: Android Google
  Wallet save + round 41 WALLETPROTO-4/1, iPhone round 35, tablet kiosk round 36, a first real merchant week); (2) when
  the owner says «ابدأ» (or «ابدأ بحث جديد بعدسات جديدة»): a fourth defect hunt with lenses the three hunts did not use
  (hunt 1 = workflows `REVIEW-2026-12-21-WORKFLOWS.md`; hunt 2 = security ceilings, data integrity, phone UX, merchant
  edge cases, operations, honest copy `REVIEW-2026-12-21B-HUNT.md`; hunt 3 = accessibility/RTL, time, performance at
  growth, authorization, data lifecycle, wallet protocol, unusual input `REVIEW-2026-12-21C-HUNT.md`). Untried lenses to
  pick from: concurrency and retries under real parallel load, browser/back-button/offline state, upgrade and data
  migration of old rows, observability (would a failure be noticed), i18n of numbers/dates in every export, abuse by a
  malicious merchant or staff member, e-mail/SMS deliverability, backups and restore drill. Each hunt → an Arabic report
  `docs/REVIEW-<date>X-HUNT.md` → a round that fixes all of it (file-owning fix agents, then an adversarial review of the
  diff, server runs, report, docs) → «ارفع وانشر».
- **Where we are:** every round up to **41** is deployed (41 = the third hunt, 530064c; 40 = nothing deferred + the second hunt, 9fa4bbb; both 2026-12-21, below) (39 = the workflow-verification fixes, 608a199, 2026-12-21, below «Round 39 as built»; 38 = deploy script + watchdog, ae32ba0, 2026-12-21, below «Round 38 as built»; 37 = admin + account, ae6ec62, 2026-12-20, below «Round 37 as built»; 36 = scanner + kiosk, bd21e58, 2026-12-20, below «Round 36 as built»; 35 = wallet state, d7cb582). **Still to do for round 36: the owner's tablet steps** (`CHANGES-ROUND36.md` §5, 5 minutes). **Round 36c deployed (a9a71a0, 2026-12-20; `docs/rounds/CHANGES-ROUND36C.md`): the owner saw an Arabic password accepted at sign-up and the sun-like settings icon; passwords and account e-mails are now Latin only on every creation / change path (live hint while typing, same sentence from every route), the gear is a cog. Server run 2 (final code, 04:00–04:19Z): unit 22 files green, focused 21 / 0, full **157 / 0 / 2 skipped**, 0 `@silah.test`, showcase OK; server cleaned, live checkout untouched (bd21e58). The owner then chose to **hide the RFM page and keep the defaults**, and asked that the join never ask the customer about offers (both built and **deployed as round 36d**, 8e42685, `docs/rounds/CHANGES-ROUND36D.md`: server run 2 on the final code: unit 22 files green, focused 40 / 0, full **161 / 0 / 2 skipped**, 0 `@silah.test`, showcase OK; server cleaned, live checkout untouched (a9a71a0)). A third temp-mail merchant («a», 2026-12-20 03:26Z, 0 cards) is the owner's own test account from that session. **A second external QA report (a retest, 2026-12-20 05:02 Riyadh) was verified in `docs/REVIEW-2026-12-20-QA2.md`**: 3 items confirmed fixed (SIL-05/08/09), the two «critical» ones are by design (SIL-01 and SIL-03: the tester's one browser holds the customer's device cookie `silah_cards`, written at issue AND when any browser opens `/app/<serial>`), SIL-02 and SIL-10 stay the owner's two decisions, the rest are low (copy, a persistent activation error line, refresh on return, tour controls); a quick group «36b» is proposed in its §2a; **a second QA footprint** («Silah QA Retest Store», temp-mail, 3 cards, 2 customers, 10 tx, 2026-12-20 02:03Z) joins the first for the /admin clean-up (review §3). **Still to do for round 35: the owner's iPhone steps** (`CHANGES-ROUND35.md` §5, 10 minutes: add a card to Apple Wallet, delete it from Wallet and see the page offer the wallet again; «إزالة البطاقة» then restore from the same phone and see a stamp reach the pass; join a pending membership and see the pass not grey). An external QA report arrived on 2026-12-20 (13 findings SIL-01…13 + a test footprint left in
  production): verified in `docs/REVIEW-2026-12-20-QA.md` (Arabic; verdict per item, 6-agent Workflow + one read-only
  database query). Round 34b took the confirmed items that need no decision. **Open for the owner** (review §2–§3):
  SIL-02 (a prepaid card issues the full package at self-join → «بانتظار الشراء» marker, with round 35/36), SIL-10 (demo
  joins on the landing cards unlabelled and never cleaned → label + phone-only form + retention, suggested 7 days), and
  the footprint clean-up **done 2026-12-21** (the owner opened /admin signed in, said «شف انا فاتح لك وانت اختبر كل شي» then «نعم، احذفها»; Claude in Chrome in a new tab of the same profile): the three test merchants deleted with «حذف الحساب» («Silah QA — Test Store» 8 cards / 3 customers, «Silah QA Retest Store» 3 / 2, the owner's «a» 0 / 0; audit rows with masked e-mails), then the showcase impersonated and «حذف بيانات العميل» for «Silah QA demo» (8 cards) and «Silah QA referral», then «العودة إلى الإدارة». Production now: **1 merchant, 4 customers, 4 customer cards** (demo joins of Dec 6–19 from iPhones, incl. the `demo-membership` «A» of 2026-12-19, left as they are), 0 leads; `showcase:check` OK. Before that, the same session walked every /admin page and the whole showcase dashboard (home `?full=1`, cards, builder, customers + profile, messages, automations, promotions, locations, staff, settings, wallets, feedback) with no console errors; the only note: «العودة إلى الإدارة» writes no audit row (only the open does). The first 2026-12-19 flow review
  (`docs/REVIEW-2026-12-19-FLOWS.md`, 26 findings) is fully fixed (rounds 27–30). The second review
  (`docs/REVIEW-2026-12-19B-FLOWS.md`, 64 findings) has its fix plan **v2 approved** with all nine defaults
  (`docs/PLAN-2026-12-REVIEW2-FIXES.md`): rounds 31–34 are live (33 «القواعد تطلق مرة وحدة» = H1, L19, M9, M10, L18;
  34 «حراس وقت الإرسال» = M12, L13, L16, L32, L12, L15, L10, L17, L37, L38; reports `docs/rounds/CHANGES-ROUND33.md`,
  `CHANGES-ROUND34.md`); 35 «حالة المحفظة» = M4, L9, M5, M3, M19, L36 (below). **Rounds 36b, 37 and 38 are deployed (below): plan v2 is complete except its after-launch list. Then the owner asked «test every workflow, does the app work?» (and set rule 17): the verification is `docs/REVIEW-2026-12-21-WORKFLOWS.md` and its fixes are round 39, deployed (below). Then «لا تأجل شي» (rule 18): the five deferred items and a second hunt (`docs/REVIEW-2026-12-21B-HUNT.md`, 41 findings, 36 confirmed, 0 refuted) became **round 40, deployed 2026-12-21 (9fa4bbb, below)** with its two hand steps done (new root `deploy.sh` installed, Caddyfile body limit + 413 matcher live). **Nothing is deferred and nothing is pending on the server.** Then «ابدأ بحث جديد بعدسات جديدة»: the third hunt (`docs/REVIEW-2026-12-21C-HUNT.md`, 42 findings, 0 refuted) became **round 41, deployed 2026-12-21 (530064c, below)**. Next: the owner phone checks (below) and, after each round, a fresh hunt with new lenses (rule 18).
  Each round's items, tests and owner steps are in that plan file §3.
- **Round 41 as built (2026-12-21; report `docs/rounds/CHANGES-ROUND41.md`; deployed 2026-12-21, 530064c: one run, npm ci skipped, health ok, pages 200, /dashboard 307, cross-site POST 403, 5 MB POST 413, 0 warnings, showcase OK):** no migration, no server-file change. Six fix agents each owned a disjoint set of files (UI/a11y; lists/segments/search; jobs/sync/erasure; auth/admin; customers/money; wallet protocol), then the main session closed their cross-file leftovers. New helpers: `readableAccent` / `textContrastIssue` / `contrastRatio` (`components/ui/color.ts`), `errId` / `errA11y` (`builder/ui.tsx`), `digitFilters.ts`, `arabicFold` / `firstWord` (`lib/phone.ts`), `parseMoneyInput` (`lib/digits.ts`), `customerPhone` / `PHONE_SCIENTIFIC_TEXT` (`components/customers/phoneInput.ts`), `retireAuthTokens` (`lib/auth.ts`), `cut` (`lib/wallet/text.ts`), `heroSig` / `verifyHeroSig` (`lib/wallet/google.ts`), `fairDueIds` / `fairJobOrder` (scheduler). Behaviour a merchant can see: «استعادة البطاقة» on the profile, the builder contrast line, the scanner amount preview, «بانتظار التفعيل» on the profile and scanner, English card labels, the Excel line in the import, days left counted on the Riyadh calendar. Tests: six `tests/unit/round41-*.test.ts` (245 checks), `access.test` updated, `tests/e2e/round41.spec.ts` (5), `round31/34/36.spec` updated. Review 26 findings, all fixed; server runs in the report §3. One live check left for the first Android customer: WALLETPROTO-4 (Google keeps ≤ 9 messages).
- **Round 40 as built and deployed (2026-12-21, 9fa4bbb; report `docs/rounds/CHANGES-ROUND40.md`; deploy details in its §4: two runs, both hand steps done, the Caddy 502 → 413 matcher added live, pages 200, /dashboard 307, cross-site POST 403, health ok, 0 warnings, showcase OK):** 47+ files, no migration. The five formerly deferred items: `/api/geocode` (owner session, Nominatim through our UA, one request a second in one chain, 24-h cache, identical queries coalesced; `MapPicker.geocode()` calls it), `extra.webAt` written by the install route and read by `walletState` (a web card saved to Google and deleted there stays a web card), `loyaltyObject.validTimeInterval = null` when no expiry (a live PATCH test proved `null` clears and `{}` does not), `JOB_CONCURRENCY = 3` (`runOneJob` + `Promise.all` chunks), `RuleConfig.enabledAt` set by `savePreset` / `saveCustomRule` / `toggleRule` and a floor in `dueRules`. The second hunt's 41 fixes: see the report §1 (ids SEC2-1…4, DI-1…8, PH-1…6, MDE-1…8, OPS-1…10, COPY-1…5) and `docs/REVIEW-2026-12-21B-HUNT.md` (Arabic). Behaviour changes a merchant can see: the consent box is always shown; a stamp card has one reward name; a discount starts at the first tier's spend; a pack renewal gives its days again; happy hours may cross midnight; «طلب تقييم» after every visit; CSV phones as text cells; in-app browsers get the web card with a note. Server-side: `MAX_JSON_BYTES`, global signup/leads ceilings, `EMAIL_DAILY_BUDGET`, nightly prune of unconfirmed cardless sign-ups after 14 days (only where e-mail delivery exists), health `errors` state, pg keepalive + query timeout, deploy.sh `as_silah` + sibling `npm ci`, Caddyfile `request_body 4MB`. Tests: `tests/unit/round40.test.ts` (41 checks), `tests/e2e/round40.spec.ts` (3 tests), `round18.test` updated (fixed invite subject), `round36d.spec` + `permissions.spec` updated to the new contracts. Adversarial review (4 lenses + refuters: 29 findings, 20 confirmed, 7 partly, 2 refuted; the high ones: `parseConfig` dropped `enabledAt` so AUT-3 never fired, and `round36d.spec` asserted the hidden consent box) all fixed; server run 1 was spoiled by the new sign-up ceiling counting the suite (now loopback-exempt and counted after validation), run 1b full 171/3 (the three = review findings, fixed), run 2 on the final code: report §3. Two legal-page sentences reworded (serial → «رقمها»), `POLICY_VERSION` unchanged, owner approves with the deploy.
- **Round 39 as built and deployed (2026-12-21, 608a199; report `docs/rounds/CHANGES-ROUND39.md`). Deployed with the new script: npm ci skipped, build 70 s, health ok, no rollback, no leftovers; pages 200, /dashboard 307, cross-site POST 403, pkpass 200, 0 warnings, watchdog silent, showcase OK.** fixes from the workflow verification, no migration. `monthsValue()` (lib/subscriptions.ts: empty → NaN, 0 = «بلا انتهاء» only from the merchant page) + `required` on the subscriptions input; `isVisitStep()` (lib/cardModel.ts: the gift SPEND is the visit; applyScan, the scanner route and `dailyBlock` use it; the gift refusal says «يمكن الخصم من الرصيد مجددًا…، والشحن متاح الآن»); `runJob` throws `Skip(«لم تُرسل: الحساب متوقف»)` for a stopped account and «أتمتة قديمة أُلغيت» for a leftover automation_trigger (round28.spec expects `skipped`); the segments chart banded per person (SUM visits over all cards, MAX lastVisitAt else customer.createdAt, `HAVING BOOL_OR(status <> 'removed')`), the perf legacy reference too; `lastVerifySendFailed()` → the strip and `CONFIRM_EMAIL_FIRST(email, failed)` say «تعذّر إرسال الرابط»; `e164()` / `isSaudiMobile` normalise legacy «05…» phones and Twilio gets the normalised number; `startKiosk` refuses with pending offline operations; builder issuer hint; wallet-selftest barcode assertions require the scan code (they failed 2/46 on a production row); README / SPEC / CLAUDE drift. Tests: `tests/unit/round39.test.ts` 27 checks, `tests/e2e/round39.spec.ts` 2 tests + `tests/e2e/stats-probe.ts`. Adversarial review: 17 findings, 14 confirmed, all fixed. Server runs: see the report §3. Deferred with reasons (report §2): ONB-3, W1, W2 = R35-4, AUT-2, AUT-3.
- **Round 38 as built and deployed (2026-12-21, ae32ba0; report `docs/rounds/CHANGES-ROUND38.md`). Deployed in three runs: the old root script once (code + watchdog live), then the owner's «نعم، ركّبه» → `install -o root -g root -m 750` of the repo copy (byte-identical to the commit) → the new script twice (`npm ci` once + stamp, then «npm ci skipped», node_modules mtime unchanged), no `NOTE`, no `== ROLLBACK`, no leftovers, pages 200, /dashboard 307, cross-site POST 403, health ok, 0 warnings, watchdog silent, showcase OK. Nothing left for the owner from this round.** server files + one app line. `deploy/deploy.sh` rewritten (M17): `npm ci` only when `package-lock.json`'s sha256 differs from `node_modules/.silah-lock-sha256`, a hard-link copy of the modules at `/opt/silah/repo/.node_modules.old` (outside `app/`: inside it tsconfig's `**/*.ts` type-checks the copy and the build runs out of memory, which the first drill hit four times), `prisma generate` always, build into `.next.new`, migrations, swap keeping `.next.old`, restart, up to 45 s for `/api/health` `ok:true`, else `rollback()` (`.next.failed` kept, `.next.old` back, modules back, restart, honest health re-check, prints old/new revisions and the `sudo -u silah git reset --hard` line); every failed step restores the modules and says what the service kept running on; `flock` on `/run/lock/silah-deploy.lock`; `DEPLOY_FAIL=build|health` validated and refused for `SERVICE=silah`; `REPO SERVICE PORT HEALTH_WAIT SKIP_PULL` overrides for drills; `.env` read with `sed`, not sourced as root; a `NOTE:` (two lines, diff then install) when the repo copy differs from the root-owned `/opt/silah/deploy.sh`, which never self-updates. `deploy/silah-watch.sh` (L33): health counts `"scheduler":"disabled"` as a failure with its own sentence; `apple` check from `APPLE_PASS_CERT` (path relative to the env file's folder, absolute, inline PEM in either quote, or base64) < 60 days once a day with the date, and an alert when the value is set but unreadable. `src/lib/scheduler.ts` `schedulerStatus()` reads `SCHEDULER_DISABLED` itself (instrumentation returned before `startScheduler()` set the flag, so `/api/health` said `stopped` / 503 for a disabled scheduler; `tests/unit/round38.test.ts` 6 checks). Ignore lines for `.next.new/.old/.failed` (app) and `/.node_modules.old/` (root), ESLint ignores, WALLETS.md «Renewing the Pass Type ID certificate», DEPLOY.md (Layout row, Update section with the failure table and the drill, Watchdog), README, CLAUDE.md §4/§5/§8, PROJECT-STATE. Review: Workflow 3 lenses + refuters, 25 findings, 1 high (the copy inside `app/`), all confirmed / partly items fixed, 1 refuted. Drills: see the report §3. The install and both runs are done (above).
- **Round 37 as built and deployed (2026-12-20, ae6ec62; report `docs/rounds/CHANGES-ROUND37.md`):** no migration. Deployed ae6ec62: no migration, pages 200, /dashboard 307, cross-site POST 403, health ok, 4 services active, 0 warnings, showcase OK. M15 + L28: /admin «تعديل البيانات» goes through the pure `planMerchantEdit` (`src/lib/adminEdit.ts`): phone via `storedPhone()` (both sides compared in stored form, so a legacy «05…» row is repaired silently), a changed phone drops `phoneVerifiedAt` and is refused while `twoFactor === "sms"` (notice `phone_2fa` → «إيقافه (إعادة ضبط)» first), a changed e-mail drops `emailVerifiedAt`, an unchanged e-mail is never re-validated; audit detail names what changed, never values; hints under both fields; notice `edited_reset`. L30: `verifyTotp` normalises Arabic-Indic / Persian digits (admin login + merchant 2FA), the admin form's `pattern` removed. L26: `src/lib/twoFactorText.ts` (`smsDown`, `SMS_DOWN_TEXT`, `Challenge`): an SMS challenge with `sms === "unavailable"` or `smsUsable === false` shows «الرسائل النصية غير متاحة لحسابك الآن…», opens the backup field, hides resend and the way back. L31: `endAdminSession` checks `impersonatedMerchantId()` (signed marker + live admin) BEFORE deleting the admin cookie and then `stopImpersonation()`; `IMPERSONATE_COOKIE` now lives in `lib/auth.ts` (re-exported by `lib/admin.ts`) and `loginMerchant` deletes it (a real sign-in clears a stale marker). L34 (decision 6): `joinClosed(m)` in `access.ts` = suspended or locked; `/api/issue` reads the account once before the returning-customer block: same-device holders get their card back, every other answer of a closed account is `JOIN_LOCKED` 403 with no card-link SMS row; the join page uses it too; both suspend paragraphs on the admin page say so. L35 (decision 8): the delete audit row = `maskEmail` + cards + customers + voided passes, and the account's earlier `staff` / `password` rows lose their detail. Tests: `tests/unit/round37.test.ts` 37 checks, `tests/e2e/round37.spec.ts` 3 tests (L34 incl. no SMS row; L31 forged marker ignored + real sign-in clears a stale marker; L26 UI with backup code). Adversarial review (3 lenses + refuters): 13 findings, 9 confirmed, 3 partly, 1 nit; all fixed except the «مثل 05X…» copy shape (consistent with 4 existing strings). Server run 1 (first draft): unit 23 files green, focused 39/0, full 169/0/2 skipped, 0 `@silah.test`, showcase OK. Server run 2 (final code): see the report §3. Docs: DEPLOY.md admin paragraph, README lock line, GAPS, PROJECT-STATE. **Owner steps after the deploy** (3 min, report §5): impersonate → «خروج» from /admin → the dashboard asks to sign in; «تعديل البيانات» with «05…» → «+9665…»; /admin/login with Arabic digits.
- **Round 36b as built and deployed (2026-12-20, 2f259dd; report `docs/rounds/CHANGES-ROUND36B.md`):** the QA retest's quick group. SIL-04: «على البطاقة نفسها» in the hero help and the loyalty hint, a people hint on «إجمالي العملاء», the weekly card says «صدرت N بطاقة لعملاء انضموا هذا الأسبوع», glossary rows per card vs per person. SIL-06: the builder keeps a line under «تفعيل» (`activateNote`: grey wait sentence while the wipe dialog is open, red server refusal that survives closing the dialog; reset at every tap; «تعذّر قراءة العمليات التجريبية» when the count read fails), the card list and the `?activate=` deep link read the test-operation count at the tap (`fetchTestTx` → `number | null`). SIL-07: `RefreshOnReturn` island on `/dashboard/cards` (visibilitychange / focus / pageshow, 4-s gap). SIL-01: `/api/pass/[serial]/seen` answers `skipped: true` without a device cookie when the request carries the dashboard or scanner cookie, and the card page does not mark the serial as seen then (the join route still records the joining browser, by design). SIL-11: tour segments are spans, named «الخطوة السابقة / إيقاف مؤقت ↔ تشغيل / الخطوة التالية», starts paused under reduced motion, caption `aria-live` only while paused, `useDialog` skips `tabindex=-1`. SIL-12: `sr-only` «باركود للمعاينة» on sample barcodes. New design rule in `design-rules.spec`: every visible button has a name. Adversarial review: 18 confirmed / partly (two test defects, a blind activation on a failed count read, a refusal lost with the dialog, the `/seen` «seen» mark), all fixed. e2e `tests/e2e/round36b.spec.ts` 5 tests. Server run 1 (first draft): unit 22 files green, focused 40/2 (the two test defects), full 164/2; server run 2 (final code, 06:04–06:25Z): focused **42 / 0**, full **166 / 0 / 2 skipped**, 0 `@silah.test`, showcase OK; server cleaned, live checkout untouched (8e42685).
- **Round 36 as built and deployed (2026-12-20, bd21e58; report `docs/rounds/CHANGES-ROUND36.md`):** no migration. New pure `src/lib/kiosk.ts`
  (`kioskTypedCode` = the scan code in any case / with dashes / Arabic digits, or the legacy 12-digit serial, else null;
  `kioskBlockText(block)` = the customer's sentence per `block.code`, with `Block.pending` for a membership awaiting
  activation; `clampQueuedAt`), new `src/lib/scanCode.ts` (the scan-code shape without `node:crypto`, re-exported by
  `ids.ts`, so the client kiosk can import it). M13: the kiosk box takes «رقم البطاقة» (the card's own word for the text
  under the barcode; «رمز» stays the QR image), refuses names / phones / partial codes with «أدخل رقم البطاقة كاملا» (no
  server call), and the server's kiosk refusals say «الباركود» / «رقم البطاقة», never «الرقم التسلسلي». M14: the setup
  saves only the delay; «active» is written after the server said yes; on load the server session (`kioskSession`) alone
  decides and a stale local flag is overwritten. L20: `lastCode` keeps the raw camera read (the formatted code never
  matched the barcode). L21: the owner-password branch of `/api/scanner/verify` reserves under `kiosk:<e-mail>` with its
  own sentence; `clearLoginGuard` clears both keys. L25: a queued operation dated at or before the card's latest row is
  dated 1 ms after it. Adversarial review (3 lenses + refuters): 2 high (two test defects: the kiosk's 10-s repeat delay in
  the M13 test, the undo row in the L25 test), 4 medium (the `./ids` import that would have bundled crypto for the tablet,
  a hydration race in the M14 test, the «رمز/رقم» vocabulary), 7 low; all fixed. Unit `tests/unit/round36.test.ts` 25
  checks; e2e `tests/e2e/round36.spec.ts` 5 serial tests. Server run 1 (first draft): unit 21 files green, selftest ✓,
  focused 38/1 (the predicted M13 test defect). Server run 2 (final code, 02:47–03:06Z): unit 21 files green, selftest ✓, focused **43 / 0**, full **155 / 0 / 2 skipped**, no crypto or module error in the dev log, 0 `@silah.test`, showcase OK; server cleaned. Deployed bd21e58: no migration, pages 200, /dashboard 307, cross-site POST 403, health ok, 0 warnings, showcase OK. Docs: README (kiosk paragraph + security line), SPEC §6,
  GLOSSARY-AR (rows «رقم البطاقة», «الباركود»), GAPS. **Owner steps after the deploy** (5 min, report §5).
- **Round 35 as built and deployed (2026-12-20, d7cb582; report `docs/rounds/CHANGES-ROUND35.md`):** no migration. New `src/lib/wallet/state.ts`:
  `walletState(cc)` = Apple from `_count.appleDevices`, Google from `extra.googleConfirmedAt` (written by the signed save
  callback; legacy word «google» still counts), web from «pwa»; `reconcileInstalledVia()` rewrites the one-word summary
  from the evidence (apple > google > pwa kept > «») after the Apple unregister route, APNs 410/BadDeviceToken/Unregistered
  and both Google callbacks; the Google save never takes the word from a registered iPhone; the Apple POST turns a legacy
  «google» word into the confirmation key first; `/api/pass/[serial]/install` records only «pwa». Card page, details,
  `WalletButtons` (prop `wallet`, both ✓ possible) and the customer profile read the state. M5: the remove route keeps the
  Apple registrations. M3: `passContent` uses `awaitingActivation` (not voided, no expiry, «بانتظار التفعيل»), details
  «صالحة حتى» too. M19: `voidWalletPasses` queues `google_void` jobs (`gvoid:<ccId>`, `{objectId}`) for card / customer
  deletes, `runJob` runs them before `sendsStopped`, `scheduledJobsOf` spares the kind, merchant delete voids now inside
  the budget (`googleJobs: false`); `IN_WALLET_WHERE()` is the one Prisma pre-filter (sync, stamp-life re-sync, void).
  L36: disclosure sentences in `/privacy` and `/data-protection` (owner approves with the deploy; «البطاقة», never «جواز»,
  glossary line added), `POLICY_VERSION = "2026-12-20"`. Adversarial review (3 lenses + verifiers): 1 high (the old
  `wallet.spec` expected «apple» after the unregister → now «»), 3 medium (R35-1 word lost after Apple → Google save →
  Google delete; the disclosure under-claimed and said «الجواز»), 7 low, all fixed except R35-4 (a Google object synced
  before the round keeps an old `validTimeInterval`; deferred until a live object exists, report §2). Unit
  `tests/unit/round35.test.ts` 30 checks; e2e `tests/e2e/round35.spec.ts` 6 serial tests (L36 before M19). Server run 1
  (first draft): unit 20 files green, selftest all ✓, focused 37/1 (the predicted `wallet.spec` line), full 149/1, round35 6/6; run 2
  (final code): unit green (round35 30/30), selftest ✓, focused **38/0**, full **150/0**, 0 `@silah.test`, showcase OK; server cleaned.
  Deployed d7cb582: no migration, pages 200, /dashboard 307, cross-site POST 403, health ok, 0 warnings, /privacy shows
  version 2026-12-20 and the disclosure, showcase OK. **One deferred review item:** R35-4 (a Google object synced before
  the round keeps an old `validTimeInterval` when its expiry becomes null; verify with the first live Google object:
  PATCH `validTimeInterval: {}` and read it back). **Owner steps after deploy** (iPhone, 10 min): report §5.
- **Round 34b as built and deployed (2026-12-20, 39bde5d, QA quick group; report `docs/rounds/CHANGES-ROUND34B.md`):** no migration. SIL-05:
  the merchant logout, scanner logout and the Apple / Google `wallet_error` redirects use `origin()` instead of
  `req.url` (live, the logout answered `Location: https://localhost:3000/login`). SIL-08: `PeriodBar` keeps `full=1`.
  SIL-06: the builder validates with the merchant-name fallback like the server and the card list; a hint under «اسم
  النشاط» and a persistent «قبل التفعيل أكمل: …» line under «تفعيل». SIL-09: the five gift templates' `rewardDetails`,
  `description` and `rewardName` carry no amount (`GIFT_DETAILS`); default balances unchanged. SIL-03: the join page
  reads the device cookie and, when it holds the inviter's card, shows «رابط الدعوة هذا لبطاقتك أنت…» and previews no
  referral gift (`refPays`). SIL-04: tile hints say «على البطاقة»; one visit predicate `VISIT_TX_WHERE()` in
  `pushRules.ts` used by `weekly.ts` (a gift / coupon redeem with a purchase now counts there too) and `stats.ts`.
  Adversarial review (3 lenses + verifier): 1 medium + 4 low, all fixed. Unit `tests/unit/round34b.test.ts` 33 checks;
  e2e `tests/e2e/round34b.spec.ts` 4 serial tests. Server runs: run 1 (before the review fixes) full **144 / 0**; run 2 (final code)
  full 140 / 1 / 3 did not run, the failure a timing flake of round 34's M12 test (the global test tick route raced with
  another worker's tick; the spec now polls the terminal status), runs 3–4 (final code) round34 + round34b + round28
  specs 8/8, 4/4, 9/9. 0 `@silah.test`, showcase OK after each. Live checkout and server untouched.
- **Round 34 as built:** no migration. `src/lib/sendGuard.ts` (pure): `sendBlock` (card gone → removed → no consent →
  paused → test), `pickSendCard`, `waitOrSkip` with a 48-h wait (`BLOCK_WAIT_MS`) only for a paused card, measured from
  the message's own time or the job's `createdAt`; new status `skipped` («لم تُرسل», grey) on PushMessage and
  ScheduledJob, no OutboxLog row for a blocked send. `sendDueScheduledPushes` reads due messages in pages of 20 (≤ 5 a
  tick) and excludes the ones it just left waiting. Promotion pushes default to 09:00 / 17:00 Riyadh (`promoPushAt`);
  rows saved before the round keep their legacy job key (`promoPushes().legacyAt`), so nothing is re-sent. Deleting a
  promotion or a card removes the pending jobs (`pendingPromotionJobsOf`); a card delete also purges its holders'
  finished send jobs and strips names from log rows. The adversarial review found 15 confirmed items (round28.spec's
  test card, the legacy key, paging, recipients kept while waiting, hint tooltips, copy), all fixed before the second
  server run. Unit `tests/unit/round34.test.ts` 49 checks; e2e `tests/e2e/round34.spec.ts` 4 serial tests.
- **Round 33 as built (differs from the plan's sketch; the final design after three adversarial reviews):** stateless, no
  migration. `buildEvents` **walks each customer's visit rows of the 60-day window in order** with a running visit count
  (`TxSnap.visits` per row, leftover counted before the first row so attribution never moves): a band entered by a visit
  (rFrom = 0) fires at that visit on its card; a band entered by time (rFrom > 0) fires at last visit + rFrom days on the
  last-visit card; «مبتدئ» fires once at the first card's issue only. The scheduler describes rows by card type
  (`visit`, `redeemed`, `visits`, `reset`, `referral`). M9: wrapped stamp `prev = balance − amount + count`, once per lap.
  M10: redeem ordinals cumulative (`redeemed` per row), rewards reached at `lastRewardAt ?? lastRedeemAt ?? createdAt`.
  Unit `tests/unit/pushRules.test.ts` 47 checks; e2e `tests/e2e/round33.spec.ts`; five server runs, the last 136/0/2 on the final code. Lesson: the first two versions had
  real defects the reviews caught (drift bands silenced, lost welcome, moving surplus): **never ship an engine change
  without the adversarial review loop.**
- **How a round runs now (do the same for 34):** read the code → build → `tsc`, `eslint`, the unit file on the PC →
  **an adversarial review of the diff with a Workflow (3 lenses: correctness vs the plan, regressions/tests, project
  rules/privacy/copy + 1 verifier)** in parallel with the server run → fix what it confirms → server run again (unit,
  focused specs, full e2e, `showcase:check`) → report `docs/rounds/CHANGES-ROUND<n>.md` → update this file and
  `docs/PROJECT-STATE.md` → ask «ارفع وانشر». Rounds 31 and 32 each had the review catch a real problem (a broken
  existing test; the M1 lock-out of customers whose program was deleted), so keep it. Procedure details in §8.
- **Owner decisions 2026-12-20 (do not reopen), round 36d:** (a) the RFM editor is hidden; every merchant uses the default nine bands (`merchantRfm()` ignores `settings.rfm`); (b) **no separate marketing-consent box at join**: issuing the card includes the merchant's offers (one fixed line under the consent, `OFFERS_INCLUDED_TEXT`), `Customer.marketing = true` from the join with a granted consent row when the box was ticked; a customer who turned the offers off (card page or dashboard) stays off on a re-join (`optedOut()`); the merchant's «إضافة عملاء» box is pre-ticked and both states are logged; imports stay off (no text shown). The PDPL trade-off is noted in `CHANGES-ROUND36D.md` §1.
- **Owner decision 2026-12-20 (do not reopen): passwords and account e-mails are Latin only** (printable ASCII, no leading or trailing space; `src/lib/latin.ts`, applied by `passwordProblem()` and `emailProblem()` on every creation / change path; login, the forgot lookup and an unchanged stored e-mail are never re-validated; customers' e-mails unaffected). Round 36c.
- **Owner decisions taken 2026-12-19 (do not reopen):** test cards lock the card type (R30 M2); undoing a first visit
  that paid referral rewards is refused (R30 L7); a suspended merchant sends nothing (R28 M5); the nine plan-v2
  defaults (R31/R32: refuse a stamp-count decrease; M1 refuse for merchant-made profiles, a join-made profile with no
  card left is a fresh self-join; join limits 40 / 100; suspended merchant stops new joins (R37); audit log keeps id +
  masked e-mail (R37); 30-day voided-pass disclosure sentence (R35); M9 once per lap; M12 waits 48 h then «لم تُرسل»).
- **The owner's words:** «ابدأ» = start the next round; «اعتمد» = plan approved; «ارفع» = commit + push; «انشر» =
  deploy; «ارفع وانشر» = both; «علمني اذا خلص كل شي وتأكد ان مافيه شي معلق واذا فيه صلحه» = keep going without asking,
  fix what fails, report at the end; «ابدأ الجولة السريعة» = the quick group of a review. They review a plan file before
  a build, correct it, then approve. Ultracode was on in this session: substantive work (reviews, plan critiques, diff
  reviews) ran as Workflows with adversarial verification; plain implementation stays with the main session.
- **2026-12-19 in order:** round 26 (41a2171) → card-page 404 fix + review 1 (498133f) → round 27 quick fixes (9950ba2)
  → round 28 suspended-merchant sends (6393bbc) → round 29 small items (a0de61d) → round 30 larger group (0d894e2) →
  review 2 (8 finders + 8 verifiers + critic, 136 files) → plan v2 after a 4-critic panel (116 claims, 91 held) →
  round 31 before-1-January + showcase protection (80ae3c6; the owner signed in to /admin and Claude changed
  `demo-coupon` in the browser) → round 32 first café week (cc098ae).
- **Owner phone checks (saved 2026-12-21 on «احفظها ونبي نسويها»; the «10/10» answer was 9/10 and these are the rest):**
  (1) **Android:** save one card to Google Wallet from the landing «جرّبها» join, then `npm run wallet:google-status` on
  the server (expect `hasUsers=true` and a `callback:save` line for that card; every card still shows `hasUsers=false`);
  with that card also check round 41 WALLETPROTO-4 (send 11 messages, the object keeps at most 9, newest last) and
  WALLETPROTO-1 (delete it from Google Wallet: the card page shows the notification bar again);
  (2) **iPhone, round 35 (10 min):** add a card to Apple Wallet, delete it from Wallet and see the card page offer the
  wallet again; «إزالة البطاقة» then restore from the same phone and see a stamp reach the pass; join a pending
  membership and see the pass not grey (`CHANGES-ROUND35.md` §5); (3) **tablet, round 36 (5 min):** the kiosk with the
  real camera (`CHANGES-ROUND36.md` §5); (4) **a first real merchant week:** a sign-up whose confirmation e-mail really
  arrives (Resend), a card, a join, stamps and a redeem on real phones. Do them together with Claude in Chrome / the
  server scripts reading the result.
- **Still waiting on the owner (unchanged):** a live sign-up e-mail confirmation test through Resend (owner signs up
  with support@silah.win; Claude checks, then deletes on their yes); a real Google Wallet save from an Android phone
  (then `npm run wallet:google-status`); launch gaps (legal identity, WhatsApp number, bank/invoice process, an
  outside uptime check); Google Maps billing via CNTXT; a separate development database (engineering, not started);
  HSTS preload; TikTok tutorial ideas (their notes). **Calendar:** soft-launch merchants must be activated from /admin
  before day 14 of their trial (14 + 3 grace days); 2027-02-11 delete `SENDGRID_API_KEY`; 2028-01-06 Apple pass
  certificate (the watchdog alerts from 2027-11-07, round 38; renewal steps WALLETS.md › Renewing).
- The older history below (2026-12-13 and 2026-12-14) is kept for reference; `docs/PROJECT-STATE.md` §4 has the
  timeline table with one row per round.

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
