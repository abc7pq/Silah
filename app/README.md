# Silah (صِلة): digital loyalty cards, Arabic-first

A local, working build of Silah: merchants design loyalty cards (8 types), customers install them as a web card (PWA), and staff scan them with a mobile scanner app.

Stack: Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind v4 · Prisma 7 (pg driver adapter) + Postgres (Supabase) · `qrcode` · `html5-qrcode` · Leaflet (OpenStreetMap).

## Run it

```bash
cd app
npm install
# npm 11 blocks install scripts of dependencies by default. Allow esbuild once, then rebuild:
npm install-scripts approve esbuild
npm rebuild
# our own postinstall runs `prisma generate` → src/generated/prisma (git-ignored; Prisma 7)
cp .env.example .env        # then put the two Postgres URLs in it (see below)
npx prisma migrate deploy   # applies prisma/migrations to that database
npx prisma generate         # regenerates the client after a schema change (also runs on install)
npm run seed                # demo data (wipes and re-creates everything)
npm run dev                 # http://localhost:3000
```

Other scripts: `npm run build` (production build), `npm run db:reset` (migrate reset + seed).
**Database (since round 9):** Postgres. `.env` holds `DATABASE_URL` (a pooled connection, `?pgbouncer=true` on
Supabase), `DIRECT_URL` (the direct / session connection the Prisma CLI migrates through) and `AUTH_SECRET`; the
Prisma CLI reads `.env` only (loaded by `prisma.config.ts` since Prisma 7), so the URLs do not belong in `.env.local`.
Since Prisma 7 (round 24) the app opens `DATABASE_URL` through the pg driver adapter (`src/lib/prisma.ts`): `connection_limit`
becomes the pool size and `pgbouncer` is dropped from the URL before pg sees it. The owner's Supabase project doubles as the
development database (no local Postgres is installed), so the seed and the test suites write to it; a local Postgres
(`postgresql://postgres:postgres@localhost:5432/silah` for both variables) works just as well. The SQLite history is kept in
`prisma/migrations-sqlite/` and is not applied. The checked-in `AUTH_SECRET` value is the `.env.example` placeholder: `next dev` accepts it, but `npm start` (production) refuses to start until `AUTH_SECRET` is a real random value, e.g. `AUTH_SECRET=$(openssl rand -hex 32) npm start`.

## Demo logins (local seed data only)

| Who | Where | Email | Password |
| --- | --- | --- | --- |
| Merchant (owner) "قهوة الرُّكن" | `/login` → `/dashboard` | `demo@silah.sa` | `Demo1234!` |
| Scanner manager (cashier) | `/scanner` | `cashier@silah.sa` | `Scan1234!` |
| Second scanner manager | `/scanner` | `barista@silah.sa` | `Scan1234!` |

The owner can also sign in to `/scanner` with the dashboard credentials.

Demo cards:
- `alrukn-stamps`: active stamp card, visit mode.
- `alrukn-cashback`: inactive, so it shows test mode.
- `demo-<type>`: showcase cards used by the landing page, one per type.

## Routes

| Area | Route |
| --- | --- |
| Landing (11 sections, lead modal; round 21 layout in `docs/LANDING-SPEC.md` v3) | `/` |
| Legal pages (approved by the owner 2026-12-08) | `/privacy`, `/terms`, `/data-protection` |
| Auth | `/signup`, `/login` (onboarding modal after the first login), `/forgot-password`, `/reset-password` |
| Dashboard | `/dashboard` (period chips, hero chart, KPIs, collapsible sections) |
| Cards | `/dashboard/cards`, `/dashboard/cards/templates`, `/dashboard/cards/new`, `/dashboard/cards/{id}/edit?step=settings\|design\|info`, `/poster`, `/kit`, `/dashboard/cards/promotions` |
| Customers | `/dashboard/customers` (pills, filter drawer, import/export, bulk actions), `/dashboard/customers/{id}?tab=…`, `/dashboard/customers/feedback` |
| Messages | `/dashboard/messages/push`, `/auto-push`, `/custom-push` (round 16 removed the inbox, campaigns and the automation flow editor; their old addresses redirect, see `next.config.ts`) |
| Locations / managers | `/dashboard/locations`, `/dashboard/managers` |
| Settings | `/dashboard/settings` (plan), `/personal`, `/wallets` (round 16 removed integrations, services, webhooks and notifications: none of them did anything; the RFM editor was hidden on 2026-12-20, `/rfm` redirects, the nine segments keep their defaults) |
| Customer short link | `/c/{cardSlug}` → `/join/{cardSlug}?utm_source=qr` |
| Issue page | `/join/{cardSlug}` (`?ref={serial}` for referrals, `utm_*` params stored) |
| Customer card (PWA) | `/app/{serial}`, `/app/{serial}/details` (the old `/p/{id}` redirect was removed in round 31; `/app/{serial}/push`, the removed opt-in step, redirects to the card since round 17) |
| Scanner (staff PWA) | `/scanner` (search, card screen, settings, kiosk mode) |

Customer card serials use the format `NNNNNN-NNN-NNN`. The serial is the card's bearer key, so every public lookup by serial counts misses per address (`src/lib/serialGuard.ts`): after 40 unknown serials in 15 minutes that address gets "not found" for every serial until the window ends.

## Checks

```bash
cd app
npx tsc --noEmit                                                   # types
npx eslint .                                                       # lint (build folders are ignored)
npx tsx --conditions=react-server tests/automations/branches.test.ts   # automation engine + Riyadh time-zone checks (58)
npx playwright test tests/e2e --project=desktop --trace off        # end-to-end, against the running dev server
NEXT_DIST_DIR=.next-perf SCHEDULER_DISABLED=1 npx next build       # production build beside the dev server
```

The e2e projects `iphone`, `iphone15-webkit` and `pixel7` run the same specs on phones (see `playwright.config.ts`). The engine test and the e2e specs create their own throw-away merchants in the database named by `DATABASE_URL` and delete them afterwards. `E2E_BASE_URL=http://localhost:3100` points the suite at another server (for example the side build started with `NEXT_DIST_DIR=.next-perf npx next start -p 3100`). `tests/e2e/concurrency.spec.ts` fires bursts of parallel adds and redeems at one card and checks the balance against the transaction log. `tests/perf/compare-stats.ts` checks the dashboard home numbers (aggregate queries) against the row-based copy in `tests/perf/legacy-stats.ts` for every merchant, period and card filter, and `tests/perf/bench-stats.ts [customers] [txPerCustomer]` times both on a throw-away merchant.

## What is real and what is a local stub

- **Push notifications are real.** Customers opt in right from the join tap (round 17: a web card asks the browser at once; wallet cards need no prompt) or with the «تفعيل الإشعارات» bar on the card; the browser subscription is stored in `PushSubscription` and every push path (send push, automatic rules, customer profile, promotions, welcome) delivers through Web Push (`src/lib/webpush.ts`, VAPID keys in `.env.local`, service worker `public/sw.js`). A 404/410 from the push service removes the subscription, as do five failures in a row (a 401/403 counts as a failure, not as "gone": it means the sender's VAPID key differs, e.g. a developer PC pointed at the production database). Only endpoints of the browser push services are accepted (FCM, Apple, Mozilla, Windows, Huawei, Samsung; loopback outside production), at most five devices per card. Headless browsers cannot receive pushes.
- **Account e-mail is real when `RESEND_API_KEY` (since 2026-12-18) or `SENDGRID_API_KEY` (round 18) is set:** the confirmation link at sign-up (a card's first activation waits for it), password reset links and the staff invite go out from `noreply@silah.win`, with replies to `support@silah.win` (`src/lib/email.ts`, templates in `src/lib/emailTemplates.ts`, setup in `docs/DEPLOY.md` › E-mail). Without the key (the PC, the :3101 test server) they are only logged, nothing asks for a confirmation, and the round 16 fallbacks below apply.
- **SMS codes are real when the four `TWILIO_*` values are set (round 19):** the owner confirms their Saudi mobile and can choose SMS for two-step sign-in (Twilio Verify, `src/lib/sms.ts`). Two-step sign-in with an authenticator app, backup codes and «تذكّر هذا الجهاز 30 يومًا» work without Twilio (`src/lib/twoFactor.ts`).
- **SMS to customers, HTTP, Meta and marketing e-mail are log-only, and since round 16 no merchant screen offers them.** The remaining senders (the card-link SMS for a returning phone, automation steps of the engine) write to `OutboxLog` and the server console (`[outbox:<channel>:<status>] …`); `/admin/sends` shows them. Password reset alerts the platform owner on Telegram (`lib/notifyOwner.ts`), who sends a link made on `/admin`. New staff get a login message to copy or send on WhatsApp.
- **Background scheduler.** `src/instrumentation.ts` starts `src/lib/scheduler.ts` once per server start (every 60 s): due jobs with retries, parked automation waits, push rules (every 15 min), scheduled pushes, promotion start/end pushes, birthday / scheduled triggers once per customer per Riyadh day, and once an hour per stamp card with a stamp life a re-sync of the wallet passes whose stamps expired since their last sync. `SCHEDULER_DISABLED=1` turns it off (side builds, and any developer PC whose `.env` points at the production database — set in this PC's `.env.local` since 2026-12-07, so `npm run dev` here never runs production jobs); `SCHEDULER_INTERVAL_MS` changes the interval. Once a day (step h) it removes finished jobs older than 30 days, send-log rows older than `OUTBOX_KEEP_DAYS` (default 180) and finished automation runs older than 90 days. With `NEXT_PUBLIC_SILAH_DEV_TOOLS=1` (never in production) the «المهام المجدولة» panel fast-forwards waits, and `POST /api/scheduler/tick` runs a tick now. A dashboard «إرسال الآن» push queues one job per recipient (no recipient cap) and the first tick runs at once. Every customer push is checked again at send time (`src/lib/sendGuard.ts`, round 34): a paused card makes it wait up to 48 h after its time, then it ends as a visible «لم تُرسل» (status `skipped`); a withdrawn consent, a removed card, a test card or a deleted card end it «لم تُرسل» at once, without a log row.
- **Automations: removed.** The flow editor went in round 16 and the engine (`lib/automations.ts`, `lib/events.ts`, scheduler steps b and f) in round 17C; the `Automation` / `AutomationRun` tables remain until a later migration drops them.
- **Barcode = scan code (round 17C).** Passes and the web card carry `CustomerCard.scanCode` (12 characters), never the serial (the card's bearer key). The scanner accepts both, so passes made earlier keep working.
- **Kiosk = server-side session (round 17C).** Starting kiosk mode re-issues the device's scanner cookie with `kiosk: true` and signs the browser out of the dashboard; that session only adds, looks up by card code and gets masked cards; leaving needs a password. Since round 36 the SERVER session alone decides whether the page opens as a kiosk (the local «active» flag is written only after the server said yes and is never trusted on load); the customer may type the scan code printed under the barcode (any case, dashes) or the legacy 12-digit serial (`src/lib/kiosk.ts` `kioskTypedCode`); a blocked card is explained in the customer's words (`kioskBlockText`); wrong owner passwords at the kiosk exit count under their own login-guard key `kiosk:<e-mail>` (never the owner's /login); a queued offline operation is never dated before the card's latest row (`clampQueuedAt`).
- **Voided Apple passes (round 17C).** Deleting a card or customer keeps its voided `.pkpass` in `VoidedPass` for 30 days so iPhones that ask after the delete see the pass as void (disclosed in the privacy policy since round 35, policy version 2026-12-20). Google has no such keep: since round 35 a card / customer delete queues one `google_void` job per Google-tracked holder (retried by the scheduler, run even for a stopped account) and a merchant delete voids the objects synchronously by id.
- **Where a card is (round 35).** `installedVia` is a one-word summary («apple» / «google» / «pwa»); the truth is `walletState(cc)` (`src/lib/wallet/state.ts`): Apple = registered devices, Google = a confirmed save (`extra.googleConfirmedAt`, written by Google's signed save callback), web = the word «pwa». The word is repaired only when evidence disappears (the last iPhone unregisters, a dead APNs token, Google's delete callback). «إزالة البطاقة» keeps the Apple registrations so the voided pass reaches the phone and a restore from the same phone updates it again. A membership awaiting activation is a live pass («بانتظار التفعيل», no expiry date), not an expired one.
- **Manual ticks:** since the 2026-12-12 review a scheduler with `SCHEDULER_DISABLED=1` refuses every tick (a «إرسال الآن» on the PC used to run production jobs with the PC's keys). The server's private test instance sets `SCHEDULER_MANUAL_TICKS=1` (`app/docs/DEPLOY.md`).
- **Barcodes:** QR (default), PDF417 and Code128 are real, scannable codes (`bwip-js`, loaded on demand). The scanner reads them with the camera (`html5-qrcode`, or the browser's barcode detector when available).
- **Enforced card settings:** stamp life (each stamp expires N days after it was earned), number and date formats, happy hours, daily limits, once-per-day (Riyadh day), multi-rewards, auto-redeem, UTM welcome stamps and expiry overrides, referral bonuses, the install-via-shared-link toggle.
- **Merchant analytics tags load only after consent.** The GA4 / Meta Pixel / TikTok Pixel ids stored on a card (builder → «معرّفات التحليلات») are validated on the server (`src/lib/analytics.ts`) and loaded on the issue page and the card page by `src/components/customer/Analytics.tsx`: nothing third-party is requested before the visitor taps «موافق», «رفض» is just as easy and both are remembered on the device per merchant (adding a provider re-asks; a browser that sends Global Privacy Control counts as «رفض»). The card page's URL holds the serial (the card's bearer key), so only GA4 runs there, reporting `/app/card` instead of the real URL; Meta and TikTok run on the issue page only. After consent one sign-up is counted per newly issued card (GA4 `sign_up` on the card page; `CompleteRegistration` on the issue page as the form leaves). The free-form custom script setting is never injected, and **Google Tag Manager is not supported** (removed 2026-12-07): a GTM container runs whatever JavaScript its owner puts in it, on the silah.win origin the dashboard and scanner share.
- **Wallet passes are real; they need your credentials.** Apple: a signed `.pkpass` per customer card (`GET /api/pass/{serial}/apple`), the Wallet web service under `/api/wallet/apple` (device registration, `passesUpdatedSince`, 304) and APNs pushes after every scan. Google: a `LoyaltyClass` per card and a `LoyaltyObject` per customer card through the Wallet Objects API, signed "Save to Google Wallet" links, object patches after every scan, `addMessage` for pushes, and Google's signed save/delete callback (`/api/wallet/google/callback`, ECv2SigningOnly) so «installed via Google» is a fact, not a guess. Logo/icon/strip PNGs (with the live stamp grid) are rendered on the server with sharp. Both switch on when the env vars are set (`docs/WALLETS.md`; dashboard › الإعدادات › المحافظ الرقمية shows the status). Without them the join/card buttons fall back to the web card (PWA) and say so. Deleting a customer or a whole card voids the passes in wallets first (Google at once; iPhones get a refresh push). `npm run wallet:dev-keys -- --write` adds self-signed dev credentials (phones reject them) and `npm run wallet:selftest` verifies the whole pipeline (OpenSSL signature check, Google JWT, APNs over HTTP/2, callback signatures); `tests/e2e/wallet.spec.ts` runs the routes against the dev server. When the real files arrive, `npm run wallet:install -- --apple-cert … --apple-key … --wwdr … --google … --issuer …` converts and installs them (Team ID / Pass Type ID read from the certificate) and `npm run wallet:preflight -- --live` proves Apple's push gateway and Google's API accept them; the dashboard page has the same checklist («جاهزية الربط»).
- **Geo-push** on iPhone is real through the Apple pass: locations assigned to a card become `locations` + `relevantText` on the pass (lock-screen message near the branch). Google Wallet no longer supports location notifications, and the web card does not deliver them.
- **No online payments: manual subscriptions (round 13).** 14-day trial with every feature, then a 3-day grace, then the account locks (dashboard → `/billing`, scanner refused, no sends, no new cards from the join page; customers keep their cards and nothing is deleted). A merchant suspended on `/admin` is in the same position for sends (round 28) and join links (round 37, `joinClosed` in `src/lib/access.ts`). The merchant sends «اطلب الاشتراك» (a month or a year) from Settings; the owner calls back, takes payment outside Silah, and activates on `/admin/subscriptions` or sends a one-time code (`SLH-XXXX-XXXX`) the merchant enters. **One plan since round 20:** «الباقة الكاملة», every feature, 69.99 SAR a month or 499.99 a year (final price), `src/config/plans.ts`. Rules in `src/lib/access.ts`, database side in `src/lib/subscriptions.ts`, report `../docs/rounds/CHANGES-ROUND13.md`.
- **Owner alerts on Telegram** (new lead, subscribe request, redeemed code) when `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` are set (`src/lib/notifyOwner.ts`, `docs/DEPLOY.md` › Owner alerts); otherwise nothing is sent. Since round 25 the server watchdog (`deploy/silah-watch.sh`, every 2 min) uses the same bot for outages; it reads `GET /api/health` (`{ok, db, scheduler}`, 200 or 503). Since round 38 it also alerts when the scheduler reports `disabled` on the server (`SCHEDULER_DISABLED=1` must never reach production) and from 60 days before the Apple pass certificate expires (`APPLE_PASS_CERT`).
- **Credentials are Latin only (owner, 2026-12-20; `src/lib/latin.ts`):** a password set anywhere (sign-up, reset link, «الإعدادات الشخصية», the staff form, /admin) must be printable ASCII with no leading or trailing space, and an account e-mail (owner, staff, /admin edit) ASCII only; the forms flag an Arabic letter while typing, the routes and server actions answer with the same sentence, and `passwordProblem()` applies the rule after its length check. Login never re-validates an existing password. Customer e-mails on the join form are unchanged.
- **Security:** sessions are HMAC-signed cookies; `AUTH_SECRET` is required in production (the server refuses to start without it) and cookies are `secure` there. The owner login, scanner login, kiosk exit (the owner-password branch has its own login-guard key `kiosk:<e-mail>` since round 36, so wrong passwords on the shop tablet never lock the owner's /login; a password reset clears both keys), sign-up, password reset, lead form, public join, feedback, the card-link SMS, every `/api/pass/{serial}/*` route (download, install, remove, push, subscribe, seen, version), the Apple device log and the wallet images are rate limited per account / card and, behind a reverse proxy that sets `x-forwarded-for`, per address (`src/lib/rateLimit.ts`, in-memory; swap for a shared store when running more than one instance). The client address is read from the right end of `x-forwarded-for` (`TRUSTED_PROXY_HOPS`, default 1, see `.env.example`), so a caller cannot escape the limits by sending its own header. IPv6 callers are counted per /64 network, not per address (one subscriber holds 2^64 addresses). (The inbound automation webhook was removed with the flow editor in round 16.) Since round 8 `src/proxy.ts` refuses a cross-site `POST` / `PUT` / `PATCH` / `DELETE` to `/api/*` (an `Origin` header naming another site → 403; the Apple web service, the Google callback and the scheduler tick are exempt because third parties call them — `/api/wallet/admin` is not), card JSON is validated field by field on save (`src/lib/cardApi.ts`: known keys only, bounded strings and numbers, raster images only, 600 K cap), and the wallet credential details are shown only to the e-mails in `WALLET_ADMIN_EMAILS`, once the account has confirmed that e-mail (round 26). Limits checked by counting (the card's «حد الإصدار», the fair-use ceiling) take a per-merchant Postgres lock around the count and the insert (`withMerchantLock`, round 26).
- Maps use OpenStreetMap tiles. Address search calls Nominatim only when you press search.

The full checklist is in `../docs/SPEC.md`. Screen-by-screen gaps are in `../docs/GAPS.md`. The comparison with the reference screenshots is in `../docs/reference/COMPARISON.md` and `../compare/index.html`; each review round has its own `../docs/rounds/CHANGES-ROUND*.md`.

## Code map

- `prisma/schema.prisma`: data model.
- `prisma/seed.ts` builds the core demo, then runs every `prisma/seeds/*.ts` area module. To re-run one module: `npx tsx prisma/seeds/run-one.ts customers.ts`.
- `src/config/`: the plan (one plan since round 20: prices and what it includes, in one place), card types, templates (8 base + 118 industry templates: 52 in `templates.ts`, 66 Saudi in `industries-sa.ts`).
- `src/lib/cardModel.ts`: card config and defaults, `passView`, `applyScan` (earn/redeem rules for all 8 types), validation.
- `src/lib/segments.ts`: customer filter/segment engine, used by Customers and Messages.
- `src/lib/automations.ts` + `src/components/automations/model.ts`: the automation engine (flow model, validation, runner), kept after round 16 removed its editor; no merchant can create a flow and sign-up no longer adds one. `src/lib/events.ts` fires triggers.
- `src/lib/outbox.ts`: the outbox (real push via `webpush.ts`, log-only email / SMS / HTTP / Meta) and `{placeholder}` filling.
- `src/lib/email.ts` + `src/lib/emailTemplates.ts`: account e-mail through Resend (2026-12-18) or SendGrid (round 18, fallback), log-only without a key.
- `src/lib/scheduler.ts` (started by `src/instrumentation.ts`): background jobs, automation resumes, push rules, scheduled and promotion pushes. `src/lib/pushRules.ts`: when each automatic push is due.
- `src/lib/scanner.ts`: scanner lookup, guards, daily limits, undo, referral bonus.
- `src/lib/auth.ts`: sessions (owner and scanner cookies); `src/lib/rateLimit.ts`: per-account / per-address limits on the password endpoints.
- `src/lib/hijri.ts`: Umm al-Qura dates and the seasonal occasions.
- `src/components/`: `builder/`, `customer/`, `scanner/`, `customers/`, `messages/`, `dashboard/`, `locations/`, `landing/`, `dash/` (shell).
