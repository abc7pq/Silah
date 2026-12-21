# Silah: project state and knowledge base

Last updated: **2026-12-21** (round 41 deployed, 530064c; rounds 39–41 the same day, see the timeline table; where we stopped: `CLAUDE.md` §10 › «Resume here» first paragraph). Rounds 26–32 deployed on 2026-12-19 (round 32 = cc098ae); rounds 33 and 34
deployed on 2026-12-20 (0cd424f, e5ee072); **round 34b** (the quick group of the external QA report of 2026-12-20,
`REVIEW-2026-12-20-QA.md`) deployed the same day (39bde5d); **round 35** (wallet state, `rounds/CHANGES-ROUND35.md`) deployed
the same day (d7cb582; the owner's iPhone steps in its §5 are still to do); **round 36** (scanner + kiosk, `rounds/CHANGES-ROUND36.md`) deployed the same day (bd21e58; the owner's tablet steps in its §5 still to do); **round 36c** (Latin-only credentials + gear icon, `rounds/CHANGES-ROUND36C.md`) deployed the same day (a9a71a0); **round 36d** (RFM editor hidden, the offers part of the join consent, `rounds/CHANGES-ROUND36D.md`) deployed the same day (8e42685; policy version 2026-12-20b live); **round 36b** (the QA retest's quick group, `rounds/CHANGES-ROUND36B.md`) deployed the same day (2f259dd); **round 37** (admin + account, `rounds/CHANGES-ROUND37.md`) deployed the same day (ae6ec62; the owner's 3-minute /admin steps in its §5 still to do); **round 38** (deploy script with health wait + rollback, watchdog: scheduler `disabled` + Apple certificate 60 days, scheduler-status fix; `rounds/CHANGES-ROUND38.md`) drilled on a side copy and deployed 2026-12-21 (ae32ba0; the new root `deploy.sh` installed on the owner's yes and used twice); then the owner asked for a full workflow verification («هل الآب شغال؟», and set CLAUDE.md rule 17: legal / business / payment topics are theirs alone): `REVIEW-2026-12-21-WORKFLOWS.md` (full suite 169/0/2 on the live code, wallet preflight live, read-only live probes incl. a signed .pkpass and the Google JWT, 7 workflows traced → 13 suspected defects, 5 confirmed) and **round 39** (`rounds/CHANGES-ROUND39.md`, deployed 2026-12-21, 608a199) fixing 8 of them; then, with the owner signed in to /admin, every admin page and the whole showcase dashboard were walked in their browser (no errors) and the QA footprint was deleted on their yes (production: 1 merchant, 4 customers, 4 cards); a QA retest report verified in `REVIEW-2026-12-20-QA2.md` (two «critical» items by design, 3 fixed confirmed, quick group «36b» proposed, a second QA footprint); two QA items (SIL-02, SIL-10) and the QA footprint clean-up
wait for the owner. Two flow reviews written and
fixed: review 1 (`REVIEW-2026-12-19-FLOWS.md`, all 26 fixed in rounds 27–30) and review 2 (`REVIEW-2026-12-19B-FLOWS.md`, 64
findings; fix plan v2 `PLAN-2026-12-REVIEW2-FIXES.md` approved; rounds 31–38 live; plan v2 complete except its after-launch list; the 2026-12-21 workflow verification (`REVIEW-2026-12-21-WORKFLOWS.md`) and its fixes, round 39, live (608a199); the second hunt (`REVIEW-2026-12-21B-HUNT.md`, 41 findings) + the five deferred items = round 40, live (9fa4bbb, 2026-12-21); the third hunt (`REVIEW-2026-12-21C-HUNT.md`, 42 findings) = round 41, live (530064c, 2026-12-21)). Where we stopped and
what is left: `CLAUDE.md` §10 › «Resume here». One page that lets a new session (or person) pick up Silah without asking the
owner again. Keep it current: when infrastructure, a decision, or an open finding changes, edit this file in the same PR.

> The repository is **public**. This file names where secrets live, never their values.

## 1. What Silah is

- Arabic-first (RTL) loyalty SaaS for Saudi cafés, restaurants, shops, salons and clinics. Tagline «صِلة — ولاء يقرّبك من عميلك».
- Merchants build loyalty cards (8 types: stamps, points, cashback, membership, …) from 118 templates, send pushes and
  campaigns, run automations. Customers keep the card as a web card (PWA) or in Apple / Google Wallet. Staff scan it
  with the phone scanner (kiosk mode available).
- Brand: wordmark «صِلة»; Gulf teal `#0E3B43`, date gold `#D9A441`, sea green `#1F7A74`; font Readex Pro
  ([docs/BRAND.md](BRAND.md)).
- Stack: Next.js 16 + React 19 + Prisma 7 + Postgres (Supabase), Tailwind, Playwright e2e. Code in [`app/`](../app/).

## 2. Where everything lives

| Thing | Details |
| --- | --- |
| GitHub | `abc7pq/Silah`, **public**, default branch `main`. Claude works on `claude/...` branches and opens PRs; **only the owner merges**. No CI yet |
| Owner's PC | Windows, device "msi", user folder `C:\Users\Agent`. Checkout `C:\Users\Agent\Desktop\Silah` (run `restart-dev.cmd`, port 3000). Rounds 1-8 were built in `Desktop\HighlightsCards-Clone` (renamed to `Desktop\Silah`; leave old sessions alone). PC `app/.env.local` has `SCHEDULER_DISABLED=1` (must stay). The PC has an SSH alias `silah` for the VPS |
| VPS | Hetzner CAX11 arm64 (2 vCPU / 4 GB), Ubuntu 26.04, IP in [DEPLOY.md](../app/docs/DEPLOY.md). Code `/opt/silah/repo` (system user `silah`), systemd `silah.service` (`next start` on 127.0.0.1:3000, `TZ=Asia/Riyadh`), Caddy TLS for `silah.win` (`www` → apex), ufw 22/80/443, fail2ban, SSH key-only |
| Domain | `silah.win`, Let's Encrypt via Caddy (auto-renew). `NEXT_PUBLIC_APP_URL=https://silah.win` |
| Database | Supabase Postgres 17, project `ovjjwhoyvbdaegeutbmc` "silah-eu" (Frankfurt), **free plan**. App uses the transaction pooler :6543 (`pgbouncer=true&connection_limit=5`), CLI/backups the session pooler :5432. RLS on every table with no policies; Data API off. Old Singapore project deleted. **No separate dev DB** |
| Secrets | VPS: `app/.env` (DB URLs) and `app/.env.local` (everything else, incl. `AUTH_SECRET`, VAPID, wallet paths, `ADMIN_*`), `app/certs/` (wallet keys). All mode 600, owner `silah`, git-ignored. PC has its own `app/.env` / `.env.local` |
| Backups | Nightly `pg_dump` on VPS 03:00 UTC → `/var/lib/silah/backups/silah-YYYY-MM-DD.sql.gz` (14 kept). PC task **"Silah backup copy"** (5 min after log on + every 3 h from 10:00 Riyadh) pulls them to `C:\Users\Agent\Silah-backups` (SHA-256 checked, 30 kept, `pull-backups.log`) |
| Supabase MCP | [`.mcp.json`](../.mcp.json) points at the project for DB/advisor checks |

### Deploy

`sudo /opt/silah/deploy.sh` on the VPS (round 38): `git pull --ff-only` → `npm ci` only when `package-lock.json`
changed (hard-link copy of the modules kept for the rollback) → `prisma generate` → build into `.next.new` → `prisma
migrate deploy` → swap (previous build kept as `.next.old`) → `systemctl restart silah` → up to 45 s for `/api/health`
`ok:true`, else rollback to the previous build and modules, exit 1. A failed install, build or migration leaves the
live site serving. One deploy at a time. The root-owned script is a copy the deploy never updates (the owner installs
it by hand after reading the diff). Copy in [`deploy/deploy.sh`](../deploy/deploy.sh). Details:
[app/docs/DEPLOY.md](../app/docs/DEPLOY.md) › Update.

**How deploys actually happen:** the cloud container has no network path to the VPS or Supabase. Deploys and live
checks run on the owner's PC via a Remote Control session in `C:\Users\Agent\Desktop\Silah` (`ssh silah ...`; PC
Claude Code needs an `ssh silah *` permission rule). The owner granted "full access" for this on 2026-12-07, but
**each deploy still needs the owner's explicit words**.

## 3. What is real and what is stubbed

| Real | Log-only / missing |
| --- | --- |
| Card builder (8 types), PWA card, scanner + kiosk, atomic balances, Web Push, scheduler + automations, rate limits, reset tokens, dashboard analytics, `/admin`, account e-mail (Resend since 2026-12-18, SendGrid before) and SMS codes (Twilio Verify) since 2026-12-13 | Meta conversions are log-only. Round 16 removed the screens that pretended to send (inbox, campaigns, services, webhooks, integrations, notification settings, flow editor). **No online payments by design** (round 13): trial → subscribe request → the owner activates (code or `/admin`); 3 grace days after an end, then the account locks. Contact details / CR / VAT not filled. Terms and privacy approved by the owner (2026-12-08), not lawyer-reviewed |

**Wallets**
- **Google Wallet:** live since 2026-12-06. Issuer `3388000000023256076`, Cloud project `silah-wallet`. **Publishing
  access granted 2026-12-07** (Google's approval e-mail; console shows «تم منح الإذن بالوصول»): every customer can
  save passes now. Both production loyalty classes are `approved`; the live save link answers 302 to Google.
- **Apple Wallet:** connected on the VPS 2026-12-07. Pass Type ID `pass.win.silah.loyalty`, team `2AZD7872J5`;
  certificate **expires 2028-01-06** (renew from a new CSR on the same Pass Type ID, then `npm run wallet:install`;
  steps in WALLETS.md › Renewing; the watchdog alerts from 60 days before, round 38).
  The PC keeps self-signed dev keys. (README still says Apple is pending; DEPLOY.md is authoritative.)

## 4. History (all December 2026)

| When | Round | What |
| --- | --- | --- |
| 5-6 Dec | 1-8 | Product built: card types, builder + templates, PWA, scanner, push, automations, dashboard, brand v2, 6 QA passes |
| 6 Dec | move | GitHub repo created, Hetzner VPS, domain + HTTPS |
| 6 Dec | 9 | SQLite → Supabase Postgres, RLS on all tables |
| 6 Dec | 10 | Google Wallet live, Apple prepared, build-beside-live deploy, SSH hardening, PC backup copy |
| 7 Dec | 11 | Whole-project review, 14 fixes (GTM removed; PC scheduler disabled; serial-guess guard; race fixes). Server e2e 84/84 |
| 7 Dec | QA | Live end-to-end test as visitor, merchant, cashier, customer, attacker. Report: https://claude.ai/artifact/34HMq8guMv4ECK3qdanqD6 . Test data `QA-TEST-1207` deleted with the owner's yes; the `silah.qa.*@example.com` merchants and QA leads deleted 2026-12-08 (owner's yes) |
| 7 Dec | 12 (part) | **`/admin`** owner area: PR #1 (admin area, TOTP 2FA) and PR #2 (full control) merged |
| 8 Dec | 13 | Manual subscriptions (trial → request → owner activates by code or `/admin`), deployed. Server e2e 85/0/2 |
| 8 Dec | 14 | Fixes from the owner's external QA report (marketing consent on every channel, masked card details, POST forms, card-API colours/images, webhook addresses, self-referral, Google install count, password rule and more). `docs/rounds/CHANGES-ROUND14.md`. Server e2e 84 + wallet rerun 1 / 0 failed / 2 skipped. Deployed 2026-12-08 (406f96a) |
| 8 Dec | 15 | Small UX items from the QA report: join-form errors per field, birthday rule, landing mock = demo card, «لوحة التحكم» for signed-in visitors, phone at sign-up, staff phones, CSV Riyadh dates and import flags, location messages, unknown variables refused, scanner refusals 422, HSTS includeSubDomains. `docs/rounds/CHANGES-ROUND15.md`. Deployed 2026-12-08 (e2e 85/0/2) |
| 12 Dec | 16 | Honesty round from the product review (`docs/PRODUCT-PLAN-2026-12.md`): removed inbox, campaigns, services, webhooks, integrations, notification and card settings, the flow editor and its API; honest reset / duplicate-phone / staff-invite texts; builder double-click guard. `docs/rounds/CHANGES-ROUND16.md`. Server unit 9/9, e2e 85/0/2. Deployed 2026-12-12 (4c09233) |
| 12 Dec | 17 | Finish honesty: no birthday stamps (never granted), honest birthday and membership wording, promotion form without image / custom fields / limits and list without zero columns, no «تفعيل الإشعارات؟» step after joining (the join tap asks the browser). `docs/rounds/CHANGES-ROUND17.md`. Server unit 9/9, e2e 85/0/2. Deployed 2026-12-12 (951000b) |
| 12 Dec | live test | Every kept feature tested on silah.win with a throw-away merchant (deleted after): all work (`CHANGES-ROUND17.md` §5). Fixed: a web-card join could stay on «لحظة…» if the customer ignored Chrome's notification bubble; it now waits at most 8 s. Deployed 2026-12-12 (e729688), e2e 85/0/2 |
| 12 Dec | 17B | Full review (security, logic, honesty, UX, operations), no high severity; about 30 fixes (scheduler guard on the PC, push opt-out, test wipe, consent on one-customer pushes, admin lockout, card restore, stamp cap; membership awaiting activation, wallet customers, join button, «ي» line height; untrue landing claims; promotions quick form; dead code; docs). 7 owner decisions in `docs/rounds/CHANGES-ROUND17B.md` §3. Deployed 2026-12-12 (905b26a), e2e 85/0/2 |
| 12 Dec | legal | Privacy policy discloses the processors (owner's yes); first deployed naming them (8e29677), then made generic on the owner's request (no provider names on the site). Ships with 17C |
| 12 Dec | 17C | The owner's decisions from 17B: server-side kiosk session, scan code in barcodes, voided Apple passes kept 30 days, automation engine deleted, scanner amount field, wallet messages durable, locked accounts' scheduled pushes wait, points rules fire once, lookup rate limit, neutral staff e-mail message, «تسجيل الخروج من كل الأجهزة الأخرى». Migration applied to production 2026-12-12. `docs/rounds/CHANGES-ROUND17C.md`. Deployed 2026-12-12 (3adcaf9), e2e green; passes re-synced. Found: Google class updates refused since 2026-12-07; fixed and deployed (f93bc87), class still approved |
| 13 Dec | 18–19 | Real account e-mail (SendGrid) and SMS codes with optional two-step sign-in (Twilio Verify) deployed; privacy policy names both kinds of provider generically (2026-12-13b). Restricted keys installed on the server the same day: e-mail and SMS live |
| 13 Dec | check + referral | Full readiness check (all services working). Referral and gift tested end to end (new `referral-gift.spec.ts`); customer page gains a «الإحالة» section (who brought whom); landing gift bullets tidied. One-plan direction (69.99 / 499.99, every feature) written in `docs/PLAN-2026-12-ONE-PLAN.md`, waiting for approval |
| 13 Dec | 20 | **Deployed** (d8041f5 + cba1c5a). One plan with every feature, 69.99 / 499.99 SAR, final price (owner approved the plan); no «قريبًا» left; «اطلب حذف حسابي» + admin delete; 5 unused tables and `apiKey` removed (two migrations); terms §5–6 rewritten (policy 2026-12-13c). Server e2e 92/0/2. Found: `unset` does not keep keys away from the :3101 test server (procedure fixed) |
| 13 Dec | contact | `support@silah.win` is the public address (owner): Cloudflare route to the Silah Gmail, shown in «تواصل معنا» and the legal pages, Reply-To of every account e-mail (0d67822). `hello@` route deleted; key script tests with support@ (7958e4b, deployed). Real test e-mail forwarded and the owner's reply reached support@ |
| 14 Dec | 21 | **Deployed** (b5ffc70). Landing page about half as long (phone 22 → 11.5 screens, prices 15th → 8th screen); card types swipe on phones; tool text visible; steps as five lines; trust band and floating phone bar removed; trust lines under the price; no city named; FAQ + Organization JSON-LD. `docs/rounds/CHANGES-ROUND21.md`. zstd tried and reverted |
| 14 Dec | 22 | **Deployed** (16bcd32). Sign-up and dashboard evaluation + the owner's design rules site-wide (CLAUDE.md rule 16, BRAND.md §5.1b): brand-hue greys, tinted shadows, eased gradients, visible focus ring, svh, slashed zero on serials; short home until 10 visits; phone bar with «الماسح» and «المزيد»; builder type → design → info → settings with advanced settings folded; join links preview as the shop. `docs/rounds/CHANGES-ROUND22.md` |
| 14 Dec | 22 follow-ups | Phone layout fixes for iOS (37bb56f); map tiles through `/api/tiles` + more map-link kinds (b8251e2, 96e81bc); live walkthrough as merchant + customer with fixes (59139c1). The walkthrough's test merchant deleted via `/admin` (owner's yes); showcase e-mail confirmed by hand |
| 14 Dec | 23 | **Deployed** (5c9b9d1). Lighter home page: card-type examples built on the server, QR encoder loaded only where needed. Live home JS 238 → 212.5 KB gzipped. Server e2e 106/0/2. `docs/rounds/CHANGES-ROUND23.md` |
| 14 Dec | 24 | **Deployed** (dab194b). Prisma 6 → 7.10.1: pg driver adapter (`src/lib/prisma.ts`), `prisma.config.ts`, client generated into `src/generated/prisma` (CommonJS, git-ignored, `postinstall`), `npm audit` 0. Server unit 10/10, e2e 106/0/2; live pages 200, migrations up to date, wallets READY. `docs/rounds/CHANGES-ROUND24.md` |
| 18 Dec | 25 | Health check: everything connected; the PC backup copy had skipped Dec 15–18 (PC off at 10:00), caught up by hand. Round 25: `GET /api/health` (database + scheduler) and a server watchdog (`silah-watch.timer`, every 2 min, Telegram alerts for site, health, disk, dump age, certificate, PC copy); PC task now runs at log on + every 3 h and marks `.pc-copy`. `docs/rounds/CHANGES-ROUND25.md` |
| 18 Dec | e-mail | **Account e-mail moved to Resend** (owner: «set up Resend»; 3d168af, deployed): silah.win verified in Resend (Ireland), DNS records added in Cloudflare by hand (Auto configure saved nothing), sending-only key «silah-server» installed by the owner with `deploy/set-resend-key.sh`; test e-mail to support@ delivered. SendGrid stays as the fallback |
| 19 Dec | 26 | **Deployed** (41a2171). Round 11 leftovers: `WALLET_ADMIN_EMAILS` needs a confirmed e-mail; `withMerchantLock` (pg advisory lock) around count-then-insert for dashboard issue, card activation, locations, staff; global card-write lock → 3 slots. Server unit 11/11, e2e 106 + round26 5/5 ×3. `docs/rounds/CHANGES-ROUND26.md` |
| 19 Dec | fix | **Deployed** (498133f). Customer pages answer 404, not 500, for a card or account deleted mid-request (`loadPass` / `findPass`). Flow review `docs/REVIEW-2026-12-19-FLOWS.md`: server logs clean since Dec 1 (bot probes only); 1 high / 9 medium / 16 low findings waiting for the owner's pick. Server unit 11/11, customer e2e 39/0/2; live 404 on an unknown serial |
| 19 Dec | 27 | Quick fixes from the flow review, **deployed** (9950ba2; Caddyfile installed, raw IP → 301 https): H1 scheduled one-customer push sent once; M1 UTM link no free membership; M3 0-day «before» rules sent (10:00 on the day); M4 coupon needs «صرف»; M8 duplicate-phone message; M9 Arabic digits in codes; L3 empty card PUT refused; L4 promotion dates and push times on the Riyadh clock (pushes went 3 h late); L6 no kiosk undo; L10 remove bumps version; L13 half-deleted reads; L15 IP → https. Server unit 12/12, e2e 110/1 (old test expecting the reset, updated)/2, reruns 9/9 ×2. `docs/rounds/CHANGES-ROUND27.md` |
| 19 Dec | 28 | Review M5 (owner: stop them): a merchant suspended on /admin sends nothing to customers. Rule pushes are not evaluated, queued sends are dropped, scheduled messages wait for reactivation (`sendsStopped` in `access.ts`, used in `scheduler.ts`); /admin wording says so. **Deployed** (6393bbc). Server unit 13/13, e2e 112/0/2. `docs/rounds/CHANGES-ROUND28.md` |
| 19 Dec | 29 | Small review items: L1 paused card issues nothing from the dashboard; L9 a promotion push of a stopped account waits (`Postpone`); L11 share link refused before the form; L12 `?ref=` and feedback by serial guarded; L14 «من هذا الجوال»; L16 campaign stamps replace the card's, parallel Apple registration 200, Windows-1256 CSV, double «إرسال الآن» sends once, a code keeps an account with no end date. **Deployed** (a0de61d). Server unit 13/13, e2e 113 + own test fixed, round29 6/6 ×2. `docs/rounds/CHANGES-ROUND29.md` |
| 19 Dec | 30 | Larger review group (plan `docs/PLAN-2026-12-REVIEW-LARGER.md`, owner «اعتمد»): L5 kiosk card types checked by the server; L2 status moves only test → active ⇄ paused, re-read under the lock; L8 a scheduled message waits for its wallet update at most 15 s; M2 card type fixed after the first issued card (test cards count, builder shows it locked); L7 undo of a referral-paid first visit refused; M6 Apple registration keeps a removed card removed; M7 join retry key returns the same card after a lost answer. Every 2026-12-19 finding now fixed. **Deployed** (0d894e2). Server unit 14/14, e2e 124/0/2, rounds 29+30 specs 12/12 ×2. `docs/rounds/CHANGES-ROUND30.md` |
| 19 Dec | review 2 | Second flow review (ultracode workflow: 8 finders + 8 verifiers + critic, 136 files; server logs clean). `docs/REVIEW-2026-12-19B-FLOWS.md`: 64 findings, 1 high (RFM segment rules re-fire every visit), 21 medium, 42 low; nothing fixed. **M8 time-bound:** production `demo-coupon` has fixed expiry 2026-12-31 (verified by a read-only query), so the landing «جرّبها» coupon issues expired cards from 1 Jan. Six owner decisions listed in the file |
| 19 Dec | plan v2 | Owner: «evaluate and critique the plan, reflect, improve». Judge panel (4 critics: product, engineering, fix correctness, gaps) + adversarial verifier (116 claims: 91 held, 23 unsure, 2 refuted). Result `docs/PLAN-2026-12-REVIEW2-FIXES.md`: the 30-item quick round split into themed rounds 31–38 (31 = before 1 Jan: M8 + L42, M7, M16, L8, M20, L27 + showcase check); H1 grouped with M9/M10/L19 and made stateless; M8 verified not to block saves, join refusal exempts pending memberships, `samples.ts` dates added; M6 → refuse; M19 → `google_void` ScheduledJobs; M17 own server-only round; nine decisions with defaults; tests/owner steps/calendar sections. Waiting for «اعتمد» |
| 19 Dec | 31 | Plan v2 approved. Round 31 (urgent before 1 Jan): past fixed expiry refused everywhere (M8 + L42) and the coupon template / landing samples made time-proof; builder shows server errors and reverts a refused type change (M7); legacy `/p/{id}` deleted (M16); strip.png serial guarded (L8); wallet test message consent-checked, logged, limited (M20); admin «تفعيل الآن» cannot give a no-end account an end date (L27); `npm run showcase:check`. Adversarial diff review (3 + verifier) caught a broken existing test and two weaknesses before the server run. Production `demo-coupon` changed to a 365-day duration via /admin impersonation. Server: unit 15/15 files, focused 17/17, full e2e 128/0/2, showcase OK. **Deployed** (80ae3c6); live checks clean, `/p/` 404, showcase OK on the live checkout |
| 20 Dec | 33 | «Rules fire once» group of plan v2: H1 the RFM segment event comes from a stateless walk over the customer's visit rows (a band entered by a visit fires at that visit, once; time bands at last visit + rFrom days; «مبتدئ» once at the first card's issue); L19 per customer, event on the card of the visit; M9 the completing stamp carries count / counter-before, once per lap; M10 redeem ordinals cumulative, rewards reached anchored on lastRewardAt / lastRedeemAt; L18 honest birthday warning; rows described by card type in the scheduler (visit, redeemed, visits, reset, referral). Three adversarial reviews (3 lenses + verifier each) caught: drift bands silenced, a same-band scan erasing a transition, the rewards instant on points cards, gift spends not visits, referral rows dropped from thresholds, the welcome lost after an early stamp, counter lag from multi-visit rows, multi-reward redeems, a moving surplus re-sending transitions, a second welcome on return, multipass renewals. Unit 47/47; five server runs (135/1 → 136/0 ×4), the last on the final code; showcase OK after each. **Deployed 2026-12-20** (0cd424f) |
| 20 Dec | 34 | «Send-time guards» group of plan v2 (decision 5): a message or send job whose card is paused waits 48 h (re-checked every tick / 15 min, time untouched, recipient count kept), then ends as a visible grey «لم تُرسل» (new status `skipped` on PushMessage and ScheduledJob); withdrawn consent, a removed customer card, a test card or a deleted card end it at once, with no log row. One pure module `src/lib/sendGuard.ts` (`sendBlock`, `pickSendCard`, `waitOrSkip`) used in every push_send job, the scheduled single-customer branch, the mass fan-out (card picked per customer) and the profile send form (which says why). Promotions: deleting one deletes its pending jobs; an orphan job ends «تم»; a push saved without a time goes out 09:00 / 17:00 Riyadh (legacy rows keep their old job key, so nothing is re-sent); deleting a card deletes its promotions, the pending jobs of its messages, its holders' finished send jobs, and strips names from its log rows. Segment date filters read a bare date as a Riyadh day; 29/02 birthdays. Due messages read in pages (no starvation by one merchant's paused card). Adversarial review (3 lenses + verifier): 15 confirmed findings, all fixed (round28.spec activation, legacy promotion key, paging, recipients kept, hint tooltips, copy). Unit 49/49; server: full suite 139 passed / 2 skipped. **Deployed 2026-12-20** (e5ee072) |
| 20 Dec | 35 | «Wallet state» group of plan v2 (M4, L9, M5, M3, M19, L36): `walletState(cc)` reads where a card is from evidence (registered Apple devices, a confirmed Google save `extra.googleConfirmedAt`, the web word), and `installedVia` is repaired from that evidence after the Apple unregister, a dead APNs token or a Google callback (a Google save never takes the word from a registered iPhone; the install route records only «pwa»); «إزالة البطاقة» keeps the Apple registrations so the void reaches the phone and a restore from the same phone reaches the pass; a membership awaiting activation is a live pass («بانتظار التفعيل», no expiry) on both wallets and the details page; a card / customer delete queues retried `google_void` jobs (run even for a stopped account, spared by the payload purges), a merchant delete voids synchronously inside the budget; the privacy policy and data-protection page disclose the 30-day voided Apple pass (policy version 2026-12-20; «البطاقة», never «جواز»). Adversarial review: 1 high + 3 medium + 7 low, all fixed but one deferred (R35-4, a pre-round Google object keeps an old end date). Unit 30 checks, e2e 6 tests; server run 2 full 150/0. **Deployed 2026-12-20 (d7cb582)**; the owner's iPhone steps are still to do |
| 21 Dec | 41 | The owner: «ابدأ بحث جديد بعدسات جديدة». A third hunt with seven new lenses (`REVIEW-2026-12-21C-HUNT.md`: 42 findings, 35 confirmed, 7 partly, 0 refuted), fixed by six file-owning agents in parallel: contrast-safe join button and card labels, builder contrast warning, English card labels, field-tied errors; Riyadh end-of-day stamp life and trials, pending memberships, Ramadan 29 days, ages; customers list paged in SQL, exact card-scoped sums, set-based erasures, paged wallet fan-out, fair job pick, batched import; empty-account-only prune with audit, late held messages skipped, card delete removes log rows, locations kept while locked; token retirement, kiosk is never the owner, no kiosk from /admin, empty kiosk history; «12,5» = 12.5, Excel phones refused, links stripped from names in e-mail, compound first names, Arabic-folded search, grapheme-safe wallet text, invisible names; Google del callback, Apple repeated messages, signed hero URLs, ≤ 9 Google messages, conservative Apple tag, Code 128 QR fallback; merchant «استعادة البطاقة». Review: 26 findings (2 medium seams: the 200-row name search, a 15-day trial count), all fixed. Unit 32 files, e2e `round41.spec` 5 tests. **Deployed 2026-12-21 (530064c)**: one normal run, pages 200, health ok, 5 MB POST 413, 0 warnings, showcase OK |
| 21 Dec | 40 | The owner: «لا تأجل شي» (rule 18). The five items the verification had deferred (`/api/geocode` proxy, durable web mark `extra.webAt`, Google `validTimeInterval: null` after a live PATCH test, `JOB_CONCURRENCY` 3, rule `enabledAt` floor) and the 41 findings of a second defect hunt with new lenses (`REVIEW-2026-12-21B-HUNT.md`: 36 confirmed, 5 partly, 0 refuted): body-size caps (app 1.5 MB, Caddy 4 MB), global sign-up / lead ceilings and a daily e-mail budget with a Telegram line, nightly prune of unconfirmed cardless sign-ups, staff invites only from confirmed accounts with a fixed subject, password-change attempt limit, the fresh-join overwrite guarded, kiosk idempotency keys, a separate ref-lookup counter, card-status in the guarded write, manual adjust = scanner rules, dashboard issue refuses passed expiry, discount from the first tier, pack renewal validity, fixed-date changes reach holders, pack shrink guard, spend needs an amount, overnight happy hours, CSV phone text cells, weekly insight per card, deploy.sh URLs out of argv + sibling npm ci, health `errors`, OG memo + limit, pg keepalive, orphan jobs fail visibly, Apple log masking, honest builder copy, consent always on, feedback after every visit, scan code on the pass back and Google Member ID, in-app browser join, hydration-safe join button, 20-s join timeout, phone-clock staleness. Adversarial review 29 findings (2 high: `parseConfig` dropped the new `enabledAt`; an old spec asserted the hidden consent box), all confirmed / partly fixed, 2 refuted. Unit round40 41, e2e round40 3; server runs in the report. **Deployed 2026-12-21 (9fa4bbb)**: two deploy runs, the new root `deploy.sh` installed, the Caddyfile body limit live (plus a 413 matcher added when the live check showed Caddy 2.6 answering 502), pages 200, health ok, 0 warnings, showcase OK |
| 21 Dec | 39 | Fixes from the workflow verification: an emptied months field no longer activates a lifetime subscription (ADM-1); «زيارة واحدة في اليوم» on a gift card limits the spend, not the top-up (SCN-1); stopped-account sends end «لم تُرسل» (AUT-1); the segments chart counts people like the list (DASH-2); the confirm-e-mail strip and the activation refusal say «تعذّر إرسال» when the provider failed (ONB-2); legacy «05…» owner phones pass the SMS checks (DASH-1); the kiosk refuses to start with pending offline operations (SCN-2); builder issuer hint (ONB-1); wallet-selftest assertions; README / SPEC drift. Unit round39 27, e2e round39 2 + stats-probe. Adversarial review 17 findings, all confirmed ones fixed. **Deployed 2026-12-21 (608a199)** with the new deploy script (npm ci skipped, health ok, no rollback); live checks clean |
| 21 Dec | 38 | Deploy script (plan M17): `npm ci` only on a lock change with a hard-link rollback copy outside `app/`, `prisma generate` always, `.next.old` kept until `/api/health` answers ok (45 s) else rollback to the previous build and modules, one deploy at a time, drill flags refused on production, `.env` read not sourced; watchdog (L33): scheduler `disabled` alerts, Apple pass certificate < 60 days (every `APPLE_PASS_CERT` shape, unreadable alerts too); `schedulerStatus()` honest `disabled` (health said `stopped`); WALLETS.md renewal steps. Adversarial review 25 findings (1 high: the copy inside `app/` made the build run out of memory, which the first drill showed four times); drills on `/opt/silah/r38` with unit `silah-drill` :3102. **Deployed 2026-12-21 (ae32ba0)**: old script once, then the root script installed on the owner's yes and the new script run twice (`npm ci` once, then skipped), no rollback, no leftovers, live checks clean (`rounds/CHANGES-ROUND38.md` §4) |
| 20 Dec | 37 | «Admin + account» group of plan v2 (M15 + L28, L30, L26, L31, L34 = decision 6, L35 = decision 8): /admin «تعديل البيانات» through a pure plan (`lib/adminEdit.ts`: phone stored as +9665…, a changed phone or e-mail loses its confirmation, a phone change is refused while two-step sign-in is by SMS, legacy «05…» rows repaired silently); authenticator codes in Arabic-Indic / Persian digits verify (admin login and merchant 2FA share `verifyTotp`); the SMS code step with no SMS service says so and opens the backup-code field; the admin sign-out ends a genuine impersonation (signed marker + live admin session; a real sign-in clears a stale marker); a suspended merchant's join links issue nothing new and queue no card-link SMS (`joinClosed`, same sentence as a locked account; holders keep their cards); the delete audit keeps id + masked e-mail + counts and blanks staff names from earlier rows. New `lib/adminEdit.ts`, `lib/twoFactorText.ts`. Adversarial review 13 findings, 9 confirmed / 3 partly, all fixed but one copy nit (the raw-vs-normalised phone compare and the presence-only impersonation check were the real ones). Unit 37, e2e 3. Server run 1 (first draft) full 169/0/2 skipped; run 2 (final code) below. **Deployed 2026-12-20 (ae6ec62)**: no migration, pages 200, /dashboard 307, cross-site POST 403, health ok, 0 warnings, showcase OK (`rounds/CHANGES-ROUND37.md`; owner steps in its §5 still to do) |
| 20 Dec | 36b | The QA retest's quick group (`REVIEW-2026-12-20-QA2.md` §2a): per-card wording on the dashboard and in the glossary (SIL-04); the builder keeps the activation outcome under «تفعيل» and the card list / deep link read the test-operation count at the tap (SIL-06); the cards list refreshes when its tab comes back (SIL-07); `/seen` sets no device cookie for a dashboard / scanner browser and tells the page so (SIL-01); a server-side test that a join from the inviter's device credits no referrer (SIL-03); the landing tour has named prev / pause / next controls, starts paused under reduced motion, announces only while paused, no nameless buttons (SIL-11); sample barcodes carry «باركود للمعاينة» (SIL-12); design rule: every visible button has a name. Adversarial review 18 confirmed / partly, all fixed. e2e 5 tests. Server run 2 (final code): focused 42/0, full 166/0/2 skipped, showcase OK. **Deployed 2026-12-20 (2f259dd)** (`rounds/CHANGES-ROUND36B.md`) |
| 20 Dec | 36d | Two owner decisions: the RFM segments editor is hidden (every merchant uses the default nine bands; `/dashboard/settings/rfm` redirects; links removed from the settings tabs, the customers filter bar, the dashboard section and the help drawer; `RfmEditor` and `saveSettingsPatch` deleted), and the join form no longer asks about offers: one consent box with a fixed line «تشمل الموافقة استلام العروض والرسائل التسويقية…» (a second line for cards whose merchant hid the box), `Customer.marketing = true` from the join with a granted consent row when the box was ticked, an opt-out (card page or dashboard, including an unticked «إضافة عملاء») survives a re-join, the merchant's add box pre-ticked, «لا يستلم العروض» wording, privacy + terms reworded, policy version 2026-12-20b. Adversarial review: 1 refuted, 19 confirmed / partly, all fixed. e2e round36d 4 tests, privacy / hardening-r6d / dashboard-polish / round31 specs adjusted. Server run 2 (final code): focused 40/0, full 161/0/2 skipped, showcase OK. **Deployed 2026-12-20 (8e42685)** (`rounds/CHANGES-ROUND36D.md`) |
| 20 Dec | 36c | Owner request from a screenshot: an Arabic password was accepted at sign-up. Passwords and account e-mails are Latin only (printable ASCII, no edge spaces) on every creation / change path (sign-up, reset, personal settings, staff form, /admin), with a live hint while typing and one sentence from every route (`src/lib/latin.ts`); login, the forgot lookup and an unchanged stored e-mail are never re-validated; customers' e-mails unchanged. The settings icon (eight rays, read as a sun) is a cog. Adversarial review: 14 confirmed / partly items, all fixed (the biggest: the login form and three edit paths re-validated existing e-mails). Unit 29 + round14 updated, e2e 2 tests. Server run 2 (final code): focused 21/0, full 157/0/2 skipped, showcase OK. **Deployed 2026-12-20 (a9a71a0)** (`rounds/CHANGES-ROUND36C.md`) |
| 20 Dec | 36 | «Scanner + kiosk» group of plan v2 (M13, L23, M14, L20, L21, L25): the customer kiosk accepts the code printed under the barcode («رقم البطاقة», any case, dashes, Arabic digits) or the legacy serial and refuses anything else before searching; a blocked card is explained in the customer's words (`kioskBlockText`, `Block.pending` for a membership awaiting activation), and the server's kiosk refusals no longer say «الرقم التسلسلي»; the kiosk screen opens only when the server session is a kiosk (the local flag is written after the server said yes and never trusted on load); the continuous-scan cooldown compares the raw camera read; wrong owner passwords at the kiosk exit count under `kiosk:<e-mail>` (never the owner's /login; a password reset clears both); a queued offline operation is never dated before the card's latest row, so «تراجع» still works. New `lib/kiosk.ts`, `lib/scanCode.ts` (no `node:crypto` for the client). Adversarial review 2 high + 4 medium + 7 low, all fixed (two were defects in the round's own tests, one the crypto import). Unit 25, e2e 5. Server run 2 (final code): focused 43/0, full 155/0/2 skipped, 0 `@silah.test`, showcase OK. **Deployed 2026-12-20 (bd21e58)**; the owner's tablet steps still to do. The same day a QA retest report (`REVIEW-2026-12-20-QA2.md`) was verified: SIL-01/03 by design (one browser = the customer's device), SIL-05/08/09 confirmed fixed, SIL-02/SIL-10 the owner's decisions, the rest low → quick group «36b»; second QA footprint «Silah QA Retest Store» to delete through /admin |
| 20 Dec | 34b | Quick group of the external QA report of 2026-12-20 (`REVIEW-2026-12-20-QA.md`: 13 findings verified by a 6-agent Workflow + one read-only database query; SIL-01/03/12/13 by design, SIL-07 not reproducible, the rest confirmed or partly). Fixed: SIL-05 four redirects built from `req.url` sent `Location: https://localhost:3000/…` live (merchant + scanner logout, Apple / Google wallet_error) → `origin()`; SIL-08 period chips kept `full=1`; SIL-06 builder activation uses the merchant-name fallback + a hint + a persistent reason line; SIL-09 gift templates without a fixed amount; SIL-03 the join page says a same-device referral will not count and previews no gift; SIL-04 per-card hints + one visit predicate (`VISIT_TX_WHERE()`); `showcase:check` prints the showcase customer counts (the «جرّبها» joins were invisible). Adversarial review: 1 medium (the on-issue gift still previewed on the inviter's device) + 4 low, all fixed. Unit 33/33; server run 1 full 144/0; run 2 (final code) 140/1 (a timing flake of round 34's M12 spec in the full suite, now polled), runs 3–4 focused 8/8, 4/4, 9/9; showcase OK after each. **Deployed 2026-12-20** (39bde5d): live logout `Location: https://silah.win/login`, pages 200, cross-site 403, 0 warnings, showcase OK. Owner: SIL-02, SIL-10, footprint clean-up via /admin |
| 19 Dec | 32 | «First café week» group of plan v2: M2+L5 one `initialState` for both issue paths and the join preview (filled-card reward kept, points link replaces); M1 merchant-made profile without a card → clear 409, join-made profile with no card left → fresh self-join; M6 stamp-count decrease refused when a holder would overflow; M21/L39/L41/L24 referral payouts and undone ops are not visits (stats, weekly, staff report; renewals counted for staff); L1+L29 `endOfRiyadhDayAfter`; L4 join limits 40 / 100; L6 iPhone web-card push bar; L7 rating box reasons; L11 paused ≠ test (6 places); L22 + M18 honest scanner hints. Adversarial diff review caught a test blocker and the M1 deleted-program lock-out. Server unit 16/16, full e2e 123/0 real failures/2, round32 spec 7/7 ×2. **Deployed** (cc098ae); live checks clean, showcase OK |

A full state report from 7 Dec: https://claude.ai/artifact/6TydkNT7AgY64YFsA78Cev . Each round's details:
[docs/rounds/](rounds/).

## 5. The owner admin area (`/admin`)

- One account, configured only by env on the VPS (`app/.env.local`): `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH_B64`,
  `ADMIN_TOTP_SECRET`. If any is missing every `/admin` page is 404. Generate with
  `sudo -u silah -H npm run -s admin:setup -- --email <owner e-mail>` (prints the lines, a one-time password and a QR
  code); `--keep-totp <secret>` changes only the password. Values are **never** committed.
- Second factor: authenticator app (TOTP), because there is no e-mail provider yet. Sessions last 8 h. Every sign-in
  and change is written to `AdminAudit` («سجل الإدارة»).
- Screens: overview totals, merchants (plan, trial, suspend, reset link, edit details, set owner/staff passwords,
  staff controls, **open dashboard as the merchant**), all customers, leads (handled / note), sign-ups, send log,
  audit log. Passwords can't be shown (bcrypt), only set. Merchant delete was not requested.
- Suspend blocks the merchant's dashboard and scanner only; customer cards and passes keep working.
- Migration `20261207120000_admin_area` (additive).
- **Status 2026-12-07:** all three `ADMIN_*` lines are on the VPS and `/admin/login` worked at 12:47 UTC. PR #2 merged
  and **deployed at 13:06 UTC** (server at `6f335ab`; site, wallets and admin login checked, 0 journal warnings).
- **Gotcha (why it 404'd):** pages built before the env existed were prerendered as 404. PR #2 made `/admin`
  `force-dynamic`, so `ADMIN_*` changes now need only `sudo systemctl restart silah`.

## 6. Open findings (QA report 2026-12-07)

**Launch blockers (High)**
- **H1** Returning customer on a new device can't recover the card: UI says an SMS was sent, SMS is log-only.
- **H2** Password reset e-mail never sent (e-mail log-only): a merchant who forgets the password is locked out.
- **H3** Leads saved but never shown or notified → **done in code** (round 13): `/admin` lists them and a Telegram alert goes out (bot @silah_alerts_bot, live 2026-12-08; DEPLOY.md › Owner alerts).
- **H4** "In Google Wallet ✓" is set when the save link is generated, not when Google confirms → **done in code** (round 14, R9): the link records intent only; the signed save callback sets the install. Not yet confirmed by a real Android save (owner will test when they have an Android phone; check with `npm run wallet:google-status` on the server, see CLAUDE.md §10).
- **H5** Choosing a plan ends the trial silently; all plans are free → **done** (round 13, manual subscriptions: no self-service switch, the trial really ends, subscriptions have an end date).
- **H6** No CR or VAT on the site; the public e-mail `support@silah.win` is shown since 2026-12-13 (WhatsApp / phone still empty). Legal pages **approved by the owner 2026-12-08** (draft notice removed, version `2026-12-08`); not reviewed by a lawyer.
- **H7** No owner admin page → **done** (`/admin`, PRs #1-#2).

**Medium:** M1 scanner accepts 99 stamps in one tap without confirmation; M2 visit counts disagree (dashboard vs
profile); M3 "installed on home screen ✓" set on desktop; M4 one Caddy 502 from keep-alive reuse (set Node
`keepAliveTimeout` above Caddy's idle timeout, retry lookup once); M5 scanner search reveals whether a serial exists at
another business, outside the serial guard; M6 sign-up has no e-mail check and reveals registered e-mails; ~~M7 map search
not biased to Saudi Arabia~~ **done 2026-12-07** (Saudi-first search + paste a Google Maps link); M8 no self-service account deletion; M9 internal card name shown to customers.

**Low:** L1 e-mail inputs are RTL; L2 "+ختم واحد" sign placement; L3 referral mock-up shows `silah.sa/r/...`;
L4 long names overflow marketing stickers; L5 lead-form phone hint vs error mismatch; L6 join form shows one error at
the bottom; L7 template preview "2 of 10" vs "1 reward ready"; L8 toast covers card header; L9 unknown dashboard ids
answer 200, one shared meta description; L10 CSP lacks `script-src`, HSTS lacks `includeSubDomains`; L11 poster link
opens print dialog at once.

**Known from round 11 (low):** automation re-run after a crash could accrue twice (gone: engine removed in 17C); sign-up
409 enumeration (stays, by decision); logout leaves the stateless token valid 30 days (covered by «تسجيل الخروج من كل
الأجهزة الأخرى»); Prisma 7 upgrade done in round 24 (2026-12-14). Fixed in round 26 (2026-12-19): limits under a race
(`withMerchantLock`), the global card-write lock (now 3 slots), `WALLET_ADMIN_EMAILS` needs a confirmed e-mail.

### Fix plan
1. **Round 12, code only** (in progress; `/admin` done): H4 + M3 honest install states; H1 + H2 honest messages plus a
   cashier-assisted "reopen my card" QR; H5 confirm plan change, keep trial, block paid plans without payment;
   M1, M2, M5, M6, M7, M9 and L1-L11; lead notice once a channel exists.
2. **Round 13, manual subscriptions → done 2026-12-08** (`docs/rounds/CHANGES-ROUND13.md`).
3. **Rounds 14–15, fixes and UX items from the external QA report → done 2026-12-08** (`docs/rounds/CHANGES-ROUND14.md`; open items in its §3).
4. **Rounds 16–17, honesty → done 2026-12-12** (`docs/rounds/CHANGES-ROUND16.md`, `CHANGES-ROUND17.md`). Next: **round 18** real e-mail, **round 19** Twilio phone confirmation + 2FA (`docs/PRODUCT-PLAN-2026-12.md` §11).
5. **Providers** (after owner decisions): e-mail (reset, leads, staff invites), SMS/WhatsApp (card links),
   then e-mail verification (M6) and self-service deletion (M8).
6. **Before charging anyone:** payment provider + VAT invoices, contact/CR/VAT, legal review. (Google publishing approval: granted 2026-12-07.)
7. **Safety net:** separate test database, e2e on every push, basic error alerts.

## 7. Decisions

**Made by the owner**
- **2026-12-13, product direction (round 20, deployed):** one plan with every feature, «الباقة الكاملة», 69.99 SAR a
  month or 499.99 a year; the price is final and the site never mentions tax / VAT; no «قريبًا» or any unbuilt promise;
  subscriptions stay manual (no online payments); keep the landing "2x" / "30%" stats and the referral / gift sentences
  (referral now has a «من دعا من» section on each customer page; gift wording tidied). Plan: `docs/PLAN-2026-12-ONE-PLAN.md`.
- 2026-12-13: e-mail via Twilio SendGrid and SMS codes via Twilio Verify (restricted keys «silah-server», installed on the
  server only); `hello@silah.win` forwarded to a Silah-only Gmail inbox (replaced by `support@` the same evening).
- 2026-12-13: the public contact e-mail is `support@silah.win` (owner): shown in «تواصل معنا» and the legal pages, set as
  Reply-To on every account e-mail, forwarded by Cloudflare to the same inbox. `hello@` deleted (owner): support@ is the only route.
- «واجهة API» stays on the Business plan marked «قريبًا» until the public API is built (2026-12-08; `soon: true` in
  `config/plans.ts`, shown on the landing pricing, the plan grid and the locked-feature message).
- Supabase (Frankfurt) as the database; one database shared by PC, GitHub and VPS for now.
- Skip alerting for now (round 11); reversed 2026-12-18: the owner asked for an alert, built in round 25 (server watchdog).
- Admin second factor = authenticator app; admin should "see and control everything".
- Review reports before fixes ("reflect before improving").
- **2026-12-08:** prices final (no «سعر مبدئي» badge); legal pages approved as they are (no draft notice,
  `POLICY_VERSION` 2026-12-08); the landing hero shows «حتى 2x عملاء يعودون إليك» and «حتى 30% زيادة في الإيرادات»
  like the reference site (the owner's choice; these are not measured on Silah).
- **No online payment for now (2026-12-08).** Free 14-day trial; to continue, the merchant fills a request form and
  the owner reaches out, takes payment privately and gives an activation code (or activates on `/admin`). Merchants
  never see bank or transfer details. A public self-service SaaS with a payment provider comes later. After a trial or
  subscription ends: 3 grace days, then the account locks (customers keep their cards; nothing is deleted).

- **2026-12-12, after the full review:** all 7 decisions of `CHANGES-ROUND17B.md` §3 taken with the recommended option
  (membership type kept: it works as one timed level; one line in `src/config/cardTypes.ts` hides it if the owner asks); public pages never name Hetzner, Supabase or Telegram.
- **2026-12-12, what comes next** (`docs/PRODUCT-PLAN-2026-12.md` §11): only round 17 (finish honesty), round 18
  (real e-mail with **Resend**; dashboard works before the e-mail is confirmed, cards cannot go live) and round 19
  (**Twilio Verify**: merchant phone confirmation + optional 2FA by authenticator app or SMS, with backup codes). No
  WhatsApp, Foodics, plans by size or big simplification; no SMS login without a password, no SMS to customers.

**Live since 2026-12-13 (was waiting on the owner)**
- Round 18 **deployed 2026-12-13 (2783ea1); e-mail live since 2026-12-13 (key installed)** (`docs/rounds/CHANGES-ROUND18.md`; server e2e 86/0/2): confirmation link, cards go live after confirming, reset and staff invite by e-mail, all only once `SENDGRID_API_KEY` is installed with `deploy/set-sendgrid-key.sh`. Restricted key «silah-server» (Mail Send only) installed 2026-12-13; test e-mail accepted. Privacy line added 2026-12-13. Round 18: **Twilio SendGrid** (owner chose Twilio for e-mail too, 2026-12-13). Account made and silah.win
  authenticated 2026-12-13 (domain + link branding Verified; DNS in Cloudflare; trial ends 2027-02-11). Left (optional): Verify Email Integration; sender `noreply@silah.win`. `support@silah.win` receives
  mail (Cloudflare Email Routing, forwarded to a Silah-only Gmail inbox; `hello@` was the first route, deleted 2026-12-13).
- Round 19 **deployed 2026-12-13** (`docs/rounds/CHANGES-ROUND19.md`): optional two-step sign-in (authenticator app now; SMS live since 2026-12-13), backup codes, phone confirmation, /admin 2FA reset. Restricted Twilio key «silah-server» (Verify only) installed 2026-12-13 with `deploy/set-twilio-keys.sh`; test code sent. SMS privacy line added 2026-12-13. Round 19: Twilio Verify service «صلة» created 2026-12-13 in the owner's upgraded Twilio account (Arabic first: locale
  `ar` by default, "Silah" only in English messages). A branded «Silah» sender header is impossible through Twilio for
  a Saudi brand; it would need a local Saudi SMS provider (owner's call).

**Waiting on the owner**
- ~~SendGrid trial ends 2027-02-11~~: solved 2026-12-18, account e-mail moved to Resend (free 3,000 a month).
- The showcase merchant's e-mail is unconfirmed: «تأكيده يدويًا» on `/admin/merchants/{id}` clears the dashboard strip.
- A payment provider (e.g. Moyasar, Tap, HyperPay) only when Silah goes self-service. (Prices made final 2026-12-08: 59 / 119 / 229 SAR monthly, 49 / 99 / 189 yearly.)
- WhatsApp / phone, CR and VAT numbers (`app/src/config/contact.ts` or `NEXT_PUBLIC_CONTACT_*`); the e-mail is set (`support@silah.win`).
- **Google Maps instead of OpenStreetMap** (owner's choice, 2026-12-07): blocked on billing. A Saudi billing address
  cannot add a card on Google Cloud: it must contract through CNTXT (or a Maps reseller: iSolutions, OniGroup, Searce,
  SoftwareONE). A billing support request was sent to CNTXT on 2026-12-07 for project `silah-wallet` (reply goes to the
  owner's Google Cloud e-mail). Until then the location picker stays Leaflet + OSM + Nominatim
  (`app/src/components/locations/`). **Free fallback built 2026-12-07:** the address box accepts a pasted Google Maps
  link (`lib/mapsLink.ts` parses `!3d/!4d`, `q=`/`query=`/`ll=`, `/search/lat,lng`, `@lat,lng`; `lib/mapsLinkResolve.ts`
  follows `maps.app.goo.gl` redirects on the server, Google hosts + https only, 5 hops; server action
  `dashboard/locations/mapsLinkAction.ts`, 30 links / 10 min per merchant). App shares that carry only a place id
  (`?q=NAME&ftid=…`) have no coordinates without the paid API: the name is searched instead and the merchant picks.
  Nominatim search is Saudi-only first (`countrycodes=sa`), worldwide only when nothing matches. Unit test
  `tests/unit/maps-link.test.ts` (37 checks).
  Plan once billing exists: Maps JavaScript API + Places API (New), key restricted to silah.win + localhost and to those
  two APIs, daily quota caps, `NEXT_PUBLIC_` key (needs `deploy.sh`), keep Leaflet as the fallback when no key is set.
- Whether the repo stays public; whether to add a separate development database.

## 8. Lessons and gotchas

- A round that deletes pages: the live build's `.next/types` still names them and broke the type check of the next
  build (2026-12-12). `deploy.sh` deletes `.next/types` before building; the running server never reads it.
- Build-time env: `NEXT_PUBLIC_*` and statically prerendered pages freeze env at build → use `deploy.sh`, or make the
  page dynamic (see `/admin`).
- Prisma Client does not read `.env` (the CLI does, through `prisma.config.ts` + dotenv): scripts outside Next need
  `DATABASE_URL` in the environment and must create the client with `newPrismaClient()` from `src/lib/prisma.ts`
  (Prisma 7 has no built-in engine connection; a bare `new PrismaClient()` fails).
- Prisma 7 (round 24): import types from `@/generated/prisma/client`, never `@prisma/client`. The client is generated
  by `npm ci` (`postinstall`); after a schema change run `npx prisma generate`. Keep `moduleFormat = "cjs"`: the
  ESM output breaks Playwright (`import.meta` outside a module), which only the server e2e run caught.
- A browser extension (probably AdGuard) in the owner's Chrome hides the `/admin/login` code box; use incognito.
- Never pass a real database as `--shadow-database-url` (round 9, P3005).
- Supabase free plan pauses after 7 idle days; the scheduler keeps it active while the VPS runs. After a long outage,
  «Restore» in the dashboard first.
- Test suites from the PC time out (~570 ms per query to Frankfurt): run them on the VPS (DEPLOY.md). Test merchants
  end in `@silah.test`; sweep leftovers after a killed run.
- Seams break, cores hold (round 11): re-review wherever two contexts meet (merchant scripts vs platform origin, PC vs
  production, Tailwind vs colour swaps).
- Twilio's console moved to `1console.twilio.com` (2026-12-13); old deep links open "not found": go through the account
  home → «API keys & auth tokens». SendGrid calls restricted keys "Custom Access". New secrets are shown once: the owner
  pastes them straight into `deploy/set-sendgrid-key.sh` / `deploy/set-twilio-keys.sh`.
- Phone screenshots from the QA pass are on the PC in `Desktop\Silah\qa-2026-12-07\mobile\` (untracked; don't commit).


### Added 2026-12-19 (rounds 26–32, two reviews)

- **Reviews as workflows.** Review 2 ran as a multi-agent workflow: 8 finders (one per flow), a verifier per finder that
  tried to refute each finding, and a completeness critic over the files nobody read; 71 findings → 1 refuted → 64 after
  dedup. The fix plan was then critiqued by 4 independent critics (product, engineering, fix correctness, gaps) and a
  verifier (116 claims: 91 held, 23 opinion, 2 refuted) before the owner approved v2. Every implementation round since 31
  had an adversarial review of the diff (3 lenses + verifier) in parallel with the server run; each time it found a real
  problem before deploy (a broken existing test, a stuck-builder edge case, a customer lock-out after a deleted program).
- **Showcase protection.** `npm run showcase:check` (read-only) prints: one owner of the demo cards, `trial = false`,
  `paidUntil = null`, not suspended, 8 demo cards active, `demo-coupon` by duration, 0 `@silah.test`; since round 34b
  also an informational line (never an error) with the showcase merchant's customers, customer cards and cards joined in
  the last 7 days («جرّبها» visitors become real customers of the showcase). The admin
  «تفعيل الآن» button can no longer give a no-end account an end date (round 31, L27).
- **Time-bound item closed.** `demo-coupon` carried a fixed expiry 2026-12-31 (template, landing samples and the live
  row): from 1 January every «جرّبها» coupon would have been born expired. Fixed in code (round 31) and in production
  through /admin impersonation (owner signed in, Claude in Chrome changed the card to «مدة» 365).
- **Decisions of the day** (CLAUDE.md §10 lists them): test cards lock the type; refuse undo of a referral-paid visit;
  suspended merchants send nothing and (round 37) stop new joins; refuse a stamp-count decrease; M1 refuse for
  merchant-made profiles / fresh self-join for join-made ones; join limits 40 per card / 100 per hour; rules fire once per
  lap (M9); scheduled messages on a paused card wait 48 h then show «لم تُرسل».
- **Gotchas** are in CLAUDE.md §9 (server-only modules in Playwright, dispose before reading a body, stale
  `.next/dev/types`, sed-derived scripts, the scanner timing flake, the phone-only default join form).
