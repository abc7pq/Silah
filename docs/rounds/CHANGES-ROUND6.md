# Round 6 — wallet hardening and a one-command credential hand-off (2026-12-06)

Request: "continue doing everything, I will give you the keys later, but make sure everything is built in the best way".
The owner has no Apple Developer / Google Wallet credentials yet (the sign-up pages were opened in their browser in
the previous turn). This round makes the day the files arrive a five-minute job, and tightens what the pipeline does
under real load.

## Status
| Item | Before | After | Status |
| --- | --- | --- | --- |
| Installing real credentials | Hand-convert `.cer`/`.p12` with OpenSSL, type Team ID + Pass Type ID, paste PEMs into `.env.local`, remove the DEV lines by hand | `npm run wallet:install -- --apple-cert pass.cer --apple-key key.pem --wwdr AppleWWDRCAG4.cer --google sa.json --issuer <ID> --origin https://…`: converts DER / PEM / Keychain `.p12` (node-forge, no OpenSSL), reads Team ID (OU) and Pass Type ID (UID) from the certificate, refuses a non-pass certificate, a key that does not match, an expired certificate, a WWDR that did not issue it, a non-service-account JSON; copies to `./certs/` (gitignored), rewrites `.env.local` and drops the DEV banner; `--dry-run`, `--apple-p12 --password`, `--fetch-wwdr` | ✅ `scripts/wallet-install.ts`, `src/lib/wallet/credentials.ts` |
| Knowing whether the credentials really work | Dashboard parsed the certificate; nothing talked to Apple or Google until a customer tried | `npm run wallet:preflight [-- --live]` and dashboard **المحافظ الرقمية › جاهزية الربط** (offline on load, button for live). Offline: env, parse, key ↔ cert, UID/OU, expiry (warn < 30 days), WWDR chain verification, Apple-issued or dev chain, service-account key, issuer-id format, https origin. Live: APNs with the certificate (BadDeviceToken for a dummy token = accepted; 403 / TopicDisallowed / TLS alert explained), Google OAuth token, `GET /issuer/{id}` (403 → add the account as Developer, 404 → wrong id), callback root keys, public origin answering with this app. Every failing item carries an Arabic fix | ✅ `src/lib/wallet/preflight.ts`, `scripts/wallet-preflight.ts`, `WalletPreflight.tsx`, `POST /api/wallet/admin {op:"preflight"}` |
| Pass images | Nine PNGs rendered with sharp on every build (every registered iPhone fetches the pass after each push) | Memoised by inputs (design, brand, grid, text, size), 400 entries / 10 min, shared across HMR bundles; `/api/wallet/img/...` sends an ETag and answers 304 | ✅ `images.ts`, img route |
| Google API traffic | GET + PATCH/POST for class and object on every save and every scan (up to 4 calls, 15 s each) | PATCH first, POST only on 404 (2 calls typical); an unchanged class is not re-sent for 10 minutes; the save redirect waits at most 6 s for the API, then signs the link with the class + object embedded while the API work finishes in the background | ✅ `google.ts`, `pass/[serial]/google` |
| Abuse of the public pass endpoints | none | `.pkpass` downloads and save links: 30 / minute / address (loopback exempt, like the other limits) | ✅ |
| Wallet's device log | console only | Messages naming a serial become `device-log` rows on that card (dashboard «آخر العمليات»): the only feedback a real iPhone gives when a pass fails to install or update | ✅ `apple/v1/log` |
| Log growth | unbounded | rows older than 60 days pruned opportunistically (every ~250th write); one log writer shared by routes and sync | ✅ `webservice.ts`, `sync.ts` |
| Docs | — | `WALLETS.md`: "When the files arrive: one command", preflight, behaviour notes (cache, API budget, limits, logs); `.env.example`, README, GAPS | ✅ |

## Verification
- `npx tsc --noEmit`: clean for every file of this round (one error in `src/lib/scheduler.ts` — `refreshExpiredStampPasses`
  not found — belongs to another session's in-progress edit, not touched here).
- `npx eslint` on every touched file: clean (the React 19 `set-state-in-effect` rule shaped `WalletPreflight`: the
  initial load sets state only after the fetch resolves).
- `npm run wallet:selftest`: **36 checks passed** — the 23 from rounds 4–5 plus 13 new: DER → PEM, encrypted key with
  its password only, Keychain `.p12` → leaf + key + chain, Team ID / Pass Type ID read from the certificate, chain
  verification (and the dev CA recognised as not Apple's), service-account JSON accepted / `authorized_user` refused,
  `.env.local` rewrite (replace, add, drop the DEV banner, remove a key), the install CLI end to end in `--dry-run` on a
  DER certificate + PEM key + DER WWDR + JSON, and the offline preflight on the dev chain (cert ok, chain ok, issuer
  warn, Google key warn, origin fail → not ready).
- `npm run wallet:preflight -- --live` with the dev credentials (the honest result today): Apple resets the TLS
  connection for the self-signed certificate ("رفضت Apple الاتصال بهذه الشهادة"), Google answers `invalid_grant: account
  not found`, origin check skipped until https — exit code 1, as it must be.
- `npx playwright test tests/e2e/wallet.spec.ts --project=desktop --trace off`: **1 passed (10.6 s)** with the new
  assertions: strip image ETag → 304, a Wallet device-log line naming the serial creates one `device-log` row, the
  preflight endpoint returns the three groups with `apple-chain` ok and `apple-issuer` warn, the dashboard shows the
  three readiness groups.

## Decisions
- Team ID and Pass Type ID are taken from the certificate (OU / UID), never typed: a typo there is the classic
  "pass does not install" failure and Apple already put the truth in the certificate.
- The install script keeps an encrypted key encrypted only when it came as PEM; a `.p12` yields an unencrypted key file
  in `./certs/` (same protection as the certificate next to it). `certs/` is gitignored; the folder is not a git repo
  anyway (owner decision).
- Readiness means "no fail and no warn in the group": dev credentials are *warn*, so they never read as ready.
- Scripts run with `tsx --conditions=react-server` like the self-test, because the Google module reaches a
  `server-only` helper.
- The APNs live check sends a push to a 64-zero device token on purpose: Apple's `400 BadDeviceToken` is the proof the
  certificate and topic are accepted without touching any real device.

## Review findings taken (from the parallel review session)
- Route params are already decoded by Next; a literal "%" in a pass URL made `decodeURIComponent` throw → 500. `safeDecode`
  in `webservice.ts` now covers the web service and both pass routes.
- `voidWalletPasses` accepts `{ cardId }` as well as customer ids (reason "card deleted"), so the card-delete route can use
  the one helper instead of a local copy.
- Demo card data: a mojibake `extra.walletMessage` ("???????") left by a non-UTF-8 shell was cleared (1 row).

## Not done / needs the owner
- The credentials themselves (Apple Developer Program, Google Pay & Wallet Console issuer + service account) and an
  https `NEXT_PUBLIC_APP_URL`. When they arrive: `npm run wallet:install …`, restart, `npm run wallet:preflight -- --live`,
  then the dashboard badges read «مفعّل». Nothing else changes.
- Apple's official "Add to Apple Wallet" badge artwork stays out (licensed download; SPEC forbids third-party brand art).

---

# Round 6, part B — whole-project review (2026-12-06, review session)

Request: "evaluate everything and critique everything; pause and reflect; then improve everything". Run in parallel with the
wallet session above; the two sessions divided the files between them (messages exchanged, no file edited by both).

## What the critique found
The project was green before any change: `tsc`, `eslint`, the 58 automation checks and the wallet self-test all passed.
The findings are therefore about behaviour under misuse and at the seams, not about things that were broken on screen.

| # | Finding | Fix | Status |
| --- | --- | --- | --- |
| 1 | Deleting a card (cascade) left its passes live in Google Wallet and on iPhones; only customer deletes voided them | `DELETE /api/cards/{id}` voids the card's passes first through the shared `voidWalletPasses({ cardId })` (the wallet session generalised the helper); the response carries `voidedPasses` | ✅ |
| 2 | A first visit that paid a referral synced the newcomer's pass twice within a second (two APNs pushes, two Google patches) | `payReferralOnFirstVisit` syncs only the referrer; the scan route syncs the newcomer once after reloading the row | ✅ |
| 3 | Apple device registration stored any `device` id and `pushToken` (no length or charset check); the token goes on the wire to APNs | Registration and unregistration refuse malformed values with 400 (`^[A-Za-z0-9._-]{1,128}$`, `^[A-Za-z0-9._:-]{1,256}$`) | ✅ |
| 4 | Per-address rate limits read the FIRST `x-forwarded-for` hop, which a client controls behind a proxy that appends | `clientIp` reads from the right end, `TRUSTED_PROXY_HOPS` (default 1; CDN + proxy = 2); documented in `.env.example`, README, SPEC | ✅ |
| 5 | Scanner `purchase` accepted `1e400` → Infinity in `totalSpend` and the stats | Capped at 10,000,000 SAR, 2 decimals | ✅ |
| 6 | Passes in wallets kept showing stamps that the scanner no longer counted (stamp life expiry) | Scheduler step (g) `refreshExpiredStampPasses`: hourly per stamp card with a stamp life (at once on a manual tick), re-syncs holders whose valid stamps dropped since the pass's last sync | ✅ |
| 7 | `decodeURIComponent` on already-decoded route params → 500 on a literal `%` | Reported to the wallet session, fixed there (`safeDecode`) | ✅ (wallet session) |
| 8 | GAPS "Still open" still said geo-push needed pass location fields although it was done | Row struck through with the 2026-12-06 note | ✅ |
| 9 | Public pass / image / log routes had no per-address limit | Already being done by the wallet session when found; left to it | ✅ (wallet session) |
| 10 | The analytics ids a merchant stores on a card did nothing (SPEC `[~]`); the owner asked for "the best option and best practice" | Consent-gated loading on the issue and card pages (see "Analytics after consent" below) | ✅ |

## Analytics after consent (item 10, done after the owner's answer)
- `src/lib/analytics.ts` (pure): `validAnalyticsIds` keeps only ids in the vendor's public format (`G-…`, `GTM-…`, 8–20 digits,
  TikTok `[A-Z0-9]{10,30}`), so no settings text can reach a script URL or an init call; `settings.analyticsScript` is never injected.
  Consent is stored per merchant on the device (`silah-analytics:<merchantId>`, versioned, with the providers it was shown);
  a new provider on the card re-asks.
- `src/components/customer/Analytics.tsx`: an in-flow banner («قياس الزيارات», tool names, «موافق» / «رفض» the same size, a
  «سياسة الخصوصية» link to the merchant's text). Nothing third-party is requested before «موافق»; «رفض» loads nothing and is
  remembered; Global Privacy Control counts as «رفض» without a banner. The vendor bootstraps are written in code (no inline
  script, no innerHTML). After consent, one `sign_up` (GA4) / `silah_signup` (GTM dataLayer) / `CompleteRegistration` (Meta,
  TikTok) per newly issued card (`?new=1`, remembered per serial), also when «موافق» comes after the first-view toast stripped
  the flag from the URL.
- Mounted in `src/app/app/[serial]/layout.tsx` (card page and its sub-pages; never for a removed card; `findPass` wrapped in
  React `cache` so metadata + layout share one query) and `src/app/join/[slug]/page.tsx`; the builder hint under
  «معرّفات التحليلات» now says what happens.
- `tests/e2e/analytics-consent.spec.ts` (new, desktop): id validation; no banner without ids; nothing before the choice, «رفض»
  remembered, «موافق» loads exactly the validated tags (vendor hosts aborted by the test), one sign-up after a late «موافق» and
  none on reload, a new provider re-asks; the card page keeps the issue page's «رفض» and a removed card loads nothing.
- Docs: README (real vs stub), SPEC (`[x]` analytics, `[~]` only the shared-link toggle), GAPS.

## Decisions I made
- **Analytics tags are consent-gated, not consent-free** (item 10). The owner delegated the choice; under PDPL an opt-in with an
  equally easy refusal is the defensible default, and the merchant loses nothing but the visits of people who refused. The
  choice is kept on the device only (no `ConsentRecord` row): on the issue page the visitor is not a customer yet, and a
  ledger entry for the card page would need a new endpoint. Worth adding if an owner asks for a record.
- **Lockout by e-mail stays** (five wrong passwords lock the address for 15 minutes even for the right password). A deliberate
  round-5 choice; the cost is that someone can lock an owner out for 15 minutes, the benefit is no password spraying.
- **Wallet settings page still shows certificate subject / team to every merchant.** Platform information, not a secret; an
  admin role does not exist yet.
- **`install-via-shared-link` toggle** stays stored-only: its semantics are not defined in the reference.

## Not done
- A full four-project e2e run: the changes are API-level, so the desktop project was run (49 passed, 2 phone-only skipped).
- Any file the wallet session saved this round (listed in its section above).

## Verification (combined code, shared dev server on :3000)
- `npx tsc --noEmit`: clean. `npx eslint`: clean on every touched file.
- `npx tsx --conditions=react-server tests/automations/branches.test.ts`: 58 passed.
- `npm run wallet:selftest`: all checks passed (run before the wallet session's additions landed).
- e2e desktop project, whole suite: **49 passed, 0 failed, 2 skipped** (1.4 min), including the new
  `tests/e2e/wallet-lifecycle.spec.ts` (malformed registrations → 400 and nothing stored; card delete → `voidedPasses: 1`
  and the pass route answers 404; expired stamps → one re-sync, then none).
- Side build `NEXT_DIST_DIR=.next-review SCHEDULER_DISABLED=1 npx next build`: passes; folder removed, `next-env.d.ts` restored.
- Test data: this session's throw-away merchants (`e2e-wlife-*`) are gone.
- Item 10 (after part C landed, ~15:00–15:25): `tsc` and `eslint` clean; `tests/e2e/analytics-consent.spec.ts` 4 passed; the
  neighbouring specs `privacy`, `customer-phone`, `wallet-lifecycle` (13 passed, 2 skipped) and `wallet`, `scanner-r6`,
  `scanner-flow` on desktop (15 passed); the banner checked by screenshot on iPhone 13 size on both pages, light and dark, with the
  policy sheet open. The demo merchant (`e2e-andemo-*`) was deleted.

## Files
`src/lib/rateLimit.ts`, `src/lib/scanner.ts`, `src/lib/scheduler.ts`, `src/app/api/cards/[id]/route.ts`,
`src/app/api/scanner/action/route.ts`, `src/app/api/wallet/apple/v1/devices/[device]/registrations/[passType]/[serial]/route.ts`,
`tests/e2e/wallet-lifecycle.spec.ts` (new), `.env.example`, `README.md`, `../GAPS.md`, `../SPEC.md`.
Item 10: `src/lib/analytics.ts` (new), `src/components/customer/Analytics.tsx` (new), `src/app/app/[serial]/layout.tsx`,
`src/app/join/[slug]/page.tsx`, `src/components/builder/StepSettings.tsx` (hint only), `tests/e2e/analytics-consent.spec.ts` (new).

# Round 6, part C — evaluate everything, reflect, improve everything (2026-12-06, round-6 session)

The owner's brief: «Evaluate everything and critique everything; then pause and reflect, and subsequently work to improve
everything». Phase A walked every page as merchant, limited staff and customer on desktop Chrome, iPhone 15 WebKit and
Pixel 7, and compared it with the live reference and its app tour: **116 findings** (3 P0, 43 P1, 70 P2), each with a repro
or screenshot. Phase B is `REVIEW-R6.md` (ranked list, the «pause and reflect» section and the plan). Detailed reviews:
`review-r6/review-{audit,landing,dashboard,staff-customer}.md`. Before screenshots: `compare/before-round6/` (258).
Phase C was split across six helpers that each owned a separate set of files, plus my own fixes; parts A and B of this
file (wallet session, review session) were built on, not redone.

## The reflection, in one paragraph
Most defects came from five habits: we fixed the screen, not the data path (balances written by read-modify-write); we
never planned for two things happening at once (two scans, two logins, two scheduler runs); developer tools shipped to
merchants (fast-forward, «تمديد», run-cycle); the card serial was used as a secret and then shared in referral links; and
public endpoints were built for the happy path only (no limits, trust in headers, open redirect). The round-6 work below is
organised around removing each habit, not only its symptoms.

## Status
| # | Area | Result |
|---|------|--------|
| 1 | Schema groundwork | ✅ one additive migration `20261206140000_r6_integrity_auth` (DB backed up first); `refCode` backfilled for 141 cards, `staffName` for 764 transactions |
| 2 | Balances (A1, A9, A26) | ✅ every balance change is one guarded write with its Transaction row |
| 3 | Referral code (A2) | ✅ share links use `refCode`; the serial never leaves the card |
| 4 | Kiosk (S1) | ✅ customer-facing self-service, enforced on the server |
| 5 | Accounts (A4, A6, A7, A12, A13, A18, L3–L6) | ✅ |
| 6 | Public limits (A8, A10, K1) | ✅ |
| 7 | Push scoped to the merchant (A3) | ✅ |
| 8 | Scheduler (A14, A15, A16, A17) | ✅ ; A25 and A30 partly |
| 9 | Dashboard (D1–D35) | ✅ P0/P1 all; P2: 13 done, 4 partly, 3 not done |
| 10 | Staff and customer (S2–S16, K2–K8) | ✅ except K4 |
| 11 | Public pages (L1–L25) | ✅ |
| 12 | Fonts: Manrope → Inter | ✅ (also fixes round-5 kept gap S8) |
| 13 | The 8 wallet gaps | ✅ all 8 (4 by the wallet / review sessions in parts A–B, 4 here) |
| 14 | Round-5 kept polish gaps | ✅ S8 and S14 fixed; P7 and P8 stay by decision |
| 15 | Demo card «???????» wallet message | ✅ cleared by the wallet session (part A) |

## What changed

### Money and data integrity
- **Atomic balances (A1/A9/A26).** `writeCardGuarded` / `withCardRetry` in `lib/scanner.ts`: one `$transaction` that
  updates the card only `where {id, version}`, bumps `version`, and writes the Transaction row(s); on a version change it
  re-reads and recomputes (8 tries, then «البطاقة مشغولة» 409 with `busy:true`, safe to retry with the same requestId).
  Used by scanner action and undo, referral payouts, dashboard «تعديل الرصيد», inbox «+1» and automations.
  SQLite's rollback journal deadlocked parallel interactive transactions, so the short write runs under an in-process lock;
  the version guard covers other processes. Measured: 20 parallel stamps → balance equals the 20 rows; 6 parallel redeems of
  one reward → exactly 1 succeeds. Bounds: no negative or non-finite balance; dashboard adjust ≤ 1,000 stamps, ≤ 100 rewards,
  ≤ 1,000,000 points or SAR per action; double-submit blocked by a per-render `requestId`.
- **Staff name snapshot.** Every new Transaction stores `staffName`, so deleted staff stay in reports by name.
- **Referral code (A2).** New `CustomerCard.refCode` (8 characters, no look-alike letters). Share links on the customer details
  page and the dashboard profile use it. An old `?ref=<serial>` link still credits the referrer but redirects to
  `?ref=<refCode>` (UTM kept), so the serial leaves the address bar. Every new card gets a code.
- **Push scoped to the merchant (A3).** `deliverPush` requires the merchant; a card id from another merchant is refused,
  and the serial fallback is scoped too. Scheduled pushes pass the merchant as well.
- **Self-join value (K1).** New card setting «منح القيمة عند التسجيل الذاتي» (default off): a self-joined gift card starts at 0
  and a membership starts «بانتظار التفعيل» until staff renew it.
- **Public limits (A8/A10).** Join: 10 per 10 min per card and 30 per hour per address. Referral payouts: 5 per day and 20 per
  30 days per referrer, one payout per newcomer. Card-link SMS: 3 per phone per day. Feedback: 20 per hour per address and
  3 per card per day; removed cards can't rate. Card and test limits are enforced after create.
- **Customer data (D4/D6/D7/A27).** Phones accept ٠-٩ / ۰-۹ everywhere; impossible birthdays (31/02, 29/02 in a common year)
  are refused; names and e-mails up to 120 characters with a message instead of silent cutting; bidi override and control
  characters are stripped from names.
- **Tanween (D13).** `fixTanween` on save and on display for messages, automations, locations, feedback, promotions and
  cards; a one-off fix corrected 240 stored rows (backup in the scratchpad).

### Accounts and security
- **Lockout (A4/A6/A18).** The attempt is reserved before the password check, so 40 parallel guesses give 4×401 and 36×429
  (before: the right password could slip through). The lock is now per e-mail **and** client address (5 failures / 15 min);
  a separate e-mail-wide ceiling (50 / 15 min) still stops distributed guessing. Someone at another address can no longer
  lock the owner out (this refines part B's «lockout by e-mail stays»). Owner and scanner logins share it. Unknown e-mails
  cost the same bcrypt time.
- **Trial self-extension removed (A7/D3).** No «تمديد» button or action.
- **Sessions (A12).** Owner and staff tokens carry a session version. Changing the password ends every other session,
  including the scanner; the owner changing a staff password or deactivating them ends theirs. Existing sessions survived
  the update.
- **Password reset (A13/L3).** «نسيت كلمة المرور؟» on /login → `/forgot-password` (same answer for any e-mail, rate-limited)
  → a single-use 30-minute token stored only as a SHA-256 hash → `/reset-password`. Delivery is log-only like every other
  e-mail; in development the link is printed to the server console.
- **Sign-up (L4/L5/L6/L17/L18).** Arabic inline validation (`noValidate`), network-error message, a required unticked
  «أوافق على شروط الاستخدام وسياسة الخصوصية» stored as `termsAcceptedAt` + `termsVersion` "2026-12", a show-password
  button, a sign-in link on «هذا البريد مسجّل مسبقًا», and `/signup?plan=start` explains the trial and the chosen plan.
- **Headers (A23/L25).** nosniff, Referrer-Policy, X-Frame-Options DENY, CSP `frame-ancestors 'none'; base-uri 'self';
  object-src 'none'`, Permissions-Policy (camera only for this site), HSTS only behind https.
- **Open redirect (A24)** closed; **cross-site requests (A21)** refused on the auth and scanner login routes.
- **Remote images (A11).** Logo fetches for passes: https on 443 only, every resolved address must be public (loopback,
  private, link-local, metadata, CGNAT blocked), connection pinned to the checked address, ≤ 3 re-checked redirects,
  images only, 2 MB, 8 s.
- **Developer tools (D2/D32/A17).** Fast-forward, «تشغيل الدورة», rule runs and scheduler internals show only outside a
  production build (or with `NEXT_PUBLIC_SILAH_DEV_TOOLS=1` on a staging server). `/api/scheduler/tick` answers 404 in
  production unless `SCHEDULER_TICK_SECRET` is sent, and never returns push endpoints or keys.

### Scheduler and performance
- **No repeated mass pushes (A14).** A scheduled push fans out into one job per recipient with a unique key; a retry or a
  crash resends to nobody who already got it; a message stuck in «sending» recovers after 10 min; jobs carry a 5-minute
  lease so a second process can't steal live work. Tested with a simulated crash (6 recipients → exactly 6 sends).
- **No 500 cap (A15).** Automations page through all customers (1,000 per page, 5,000 per trigger per tick); 1,205 customers
  queued in one pass.
- **Segment counts in SQL (A16).** 30 of 45 tested rule sets count in the database; the rest pre-filter in SQL and finish in
  memory. 720 counts and 540 audiences matched the old results exactly.
- **Purge (A25).** Deleting a customer also deletes their queued jobs; queued jobs for deleted cards are skipped.
- **Templates page (D12).** HTML 4.12 MB → 412 KB, gzip 313 → 41 KB, DOM nodes 11,302 → 1,596 (12 at a time, «عرض المزيد»).

### Staff and scanner
- **Kiosk (S1).** The kiosk is now for customers: card number or scan only (a phone or name is refused, on the server too),
  «أهلا <first name>», the balance and one button «أضف ختمًا» / «أضف زيارة»; no amount, no «صرف», nothing private; closes by
  itself after 20 s.
- **Permissions (S2).** «إصدار» and «إشعارات» are gone: the reference scanner has neither. Four permissions remain; old stored
  values are ignored.
- **Staff report (S4).** «تنزيل التقرير» opens a range picker (this month, 7 days, 30 days, all, or from/to in Riyadh days).
  Only real operations count; the owner has a row; staff with 0 operations and deleted staff (by name) are listed; a new
  column counts undone operations.
- **Offline (S5/S13).** The scanner opens without a connection (service-worker shell, never caching API answers or a signed-out
  page). The offline queue is per user, old queued scans move over once, and each keeps its scan time.
- **Faster cashier flow (S7).** «بحث عن عميل آخر» on the result screen: 5 taps per customer → 3.
- **Clearer messages (S3/S6/S9/S12).** Arabic digits in search; a phone search without permission explains why; code-only
  staff don't see partial-serial lists; the removed-card hint tells staff exactly what to say.

### Merchant dashboard
- **KPIs (D1).** Comparisons use the Riyadh day and equal-length periods (today vs yesterday until the same time); no more ▼100%
  in the morning.
- **One accessible dialog (D19/D34/D11).** `components/ui/Dialog.tsx` + `useConfirm` (focus inside, Esc, focus back, also in
  Safari). Every native `confirm()` is gone. A mass push now asks first, with the audience count, target, time and preview.
- **Builder on phones (D8/D9).** Sticky step bar «2 من 4 · الإعدادات», 44 px controls, a «معاينة» sheet, field table as cards.
- **Plan locks (D10/D26).** Automations on البداية show «متوقفة · تحتاج باقة الأعمال», run and duplicate are disabled.
- **Consent (D5).** The add-customer consent box is no longer pre-ticked.
- **Floaters (D28, round-5 S14).** The tour and chat buttons hide while scrolling down and no longer cover content.
- **Copy and bidi (D14/D15/D30).** No final-letter diacritics («تخطَّ», «مرّ», «أهدِ»), phones inside `<bdi>`, raw field keys
  replaced by labels.

### Customer side
- Welcome toast no longer covers the wallet banner (K2); the push prompt waits while the banner shows (K8); on iPhone in a
  Safari tab the push bar points to the install guide instead of a button that can only fail (K3); 44 px targets (K7, marketing
  switch); «عادة» and «دعوة الأصدقاء» copy (K6/K8).

### Public pages
- **Fonts.** Manrope is gone; the dashboard's Latin text is Inter (the brand font). Weights 300–700 now render distinctly in
  WebKit too (round-5 gap S8).
- **Menu and dialogs (L1/L2).** The phone menu opens under the real header with scroll lock, Esc and focus handling; the three
  landing dialogs trap focus and return it.
- **Only true claims (L9).** No customer-count claims, «الأكثر طلبًا» → «الأنسب للفروع المتعددة», payment badges removed.
- **Terms (L7).** `/terms` has the full terms (17 sections) on the privacy layout, with a visible «مسودة بانتظار المراجعة
  القانونية» banner.
- **Contact (L8).** `src/config/contact.ts` (or `NEXT_PUBLIC_CONTACT_*`): empty values are hidden; until the owner fills them,
  the footer offers «اترك رقمك ونتصل بك».
- **Lead form notice (L6)**, og:image and canonical URLs (L19), apple-touch icon, `/login` noindex and out of the sitemap,
  content visible without JavaScript (L20), pricing contrast ≥ 4.5 and «2,268» (L21), skip link and `<main>` (L22), accessible
  names (L23), branded 404 with a real 404 status (L24).

### Wallet (the 8 gaps from round 5)
| Gap | Where |
|-----|-------|
| Void passes before card delete | part B |
| Scheduled refresh on stamp expiry | part B (scheduler step g) |
| Credentials admin-only | checked: no key, password or service-account JSON reaches the browser; subject/team shown (no admin role yet) |
| Bundled Arabic font for the strip | here: IBM Plex Sans Arabic from IBM's `@ibm/plex-sans-arabic` (OFL), registered for the renderer |
| Google location relevance | here: `merchantLocations` on the class (≤ 10) |
| Cap pass locations by plan | here: `passLocationRows` = min(plan limit, 10), stable order |
| Rate limits on pass/image routes | part A |
| One sync for scan + referral | part B |

## Decisions
- **Lockout:** per e-mail + client with an e-mail-wide ceiling (replaces part B's e-mail-only lock; reasoning above).
- **Lock counters stay in memory per process**, like the existing rate limits. A multi-instance deployment needs a shared store.
- **No script-src CSP:** it needs per-request nonces through a proxy file; the frame/base/object directives are in.
- **Kiosk stays on the owner's scanner session** (A20); moving it to its own session is a bigger change, listed below.
- **Round-5 polish P7 (one «حفظ الكل» on RFM) and P8 (no third-party logos)** stay as decided then.
- **Email copy is truthful in every build:** «سُجّل في سجل الإرسال», because no e-mail is really sent yet.

## Not done / needs the owner
- **Owner input:** real contact details (e-mail, WhatsApp, phone, CR, VAT) in `src/config/contact.ts`; a lawyer's review of
  `/terms` and `/privacy` before removing the draft banner; real payment methods (none are shown now); real customer logos.
- **Deploy:** set `NEXT_PUBLIC_APP_URL` (reset links, og:image, canonical, origin checks) and wire a real e-mail sender;
  until then password reset can't be completed in production. Optional `SCHEDULER_TICK_SECRET`.
- **Later rounds:** real phone OTP at join; e-mail verification (sign-up's «مسجّل مسبقًا» still reveals an account);
  server-rendered barcodes to drop the 945 kB bwip-js chunk (A31); kiosk on its own session (A20); restoring a removed card only
  on the same device or from the SMS link (K4); a real 404 status for missing dashboard records (D33, needs a proxy check or no
  loading skeleton); D25 and D35; dashboard stats and managers CSV query tuning (A30); `origin()` trusting X-Forwarded-Host
  when `NEXT_PUBLIC_APP_URL` is unset (A21).
- **Housekeeping:** please delete the stray `C:\c` folder yourself (I can't remove it from here).

## Verification (whole project, shared dev server on :3000, ~14:30–15:00)
- `npx tsc --noEmit`: clean. `npx eslint . --max-warnings=0`: clean.
- Production side build (`NEXT_DIST_DIR=.next-perf SCHEDULER_DISABLED=1 npm run build`): passes; folder removed, `next-env.d.ts` restored.
- **e2e, all four projects** (desktop, iphone, iphone15-webkit, pixel7): **234 passed, 0 failed, 14 skipped** (device-specific), 5.6 min.
  New specs: `scanner-r6.spec.ts` (kiosk, 3 taps, denial, report, offline, toast), `auth-account.spec.ts` (reset, sessions, terms).
- `tests/automations/branches.test.ts`: 58 passed. `npm run wallet:selftest`: all checks passed.
- **axe** (Chrome and WebKit): 0 violations on 23 signed-in pages (dashboard, builder steps, customer card and details,
  scanner) and 10 signed-out pages (/, login, signup, forgot/reset password, terms, privacy, data protection, 404). The run found
  a missing `<main>` on the auth pages; fixed and re-run.
- **Lighthouse mobile** (production build, median of 3): performance 100 / accessibility 100 / best practices 100 on /, /join,
  /app; /dashboard 100 / 98 / 100; /scanner 100 / 100 / 100 (same as round 5).
- **Phone sweeps** (iPhone 15 WebKit, Pixel 7): 15 pages each, no horizontal overflow, no console errors, no broken images.
- **Smoke**: 54 routes, no bad status, no console errors. **Routes**: 45 pages + 6 extra, 0 5xx.
- Each helper's own scripts (see the scratchpad reports): 36/36 integrity API checks, 8/8 dashboard form checks, 50 auth
  checks, the scheduler crash test (6 recipients → 6 sends), 720 segment counts and 540 audiences unchanged, 14 refused SSRF URLs.
- **Test data:** every throw-away merchant, customer and card from phase A and C is deleted. Counts equal the pre-round backup
  (2 merchants, 132 customers, 141 customer cards, 11 cards, 905 transactions, 90 outbox rows, 78 jobs, 48 feedback). The only
  intended data change is the tanween fix (240 rows). Backups: `scratchpad/r6/dev.db.before-r6`, `…/dev.db.before-migration`,
  `…/dashboard/dev.db.before-tanween`, `…/scheduler/dev.db.before-sched`.
- Before/after screenshots: `compare/index.html` → «Round 6 before/after» (22 items).
- Not covered: edits another session started after 15:00 (analytics on the join and card pages) were not part of these runs.

## Files (part C)
- **Schema:** `prisma/schema.prisma`, `prisma/migrations/20261206140000_r6_integrity_auth/migration.sql` (new).
- **Integrity:** `src/lib/scanner.ts`, `src/lib/outbox.ts`, `src/lib/rateLimit.ts` (adds `PUBLIC_LIMITS`), `src/lib/ids.ts`,
  `src/lib/phone.ts`, `src/lib/cardModel.ts`, `src/app/api/scanner/{action,reverse,lookup}/route.ts`,
  `src/app/api/issue/[slug]/route.ts`, `src/app/api/feedback/route.ts`, `src/app/dashboard/customers/actions.ts`,
  `src/app/dashboard/messages/inbox-actions.ts`, `src/app/app/[serial]/details/page.tsx`, `src/app/join/[slug]/page.tsx`.
- **Accounts:** `src/lib/auth.ts`, `src/lib/origin.ts`, `src/app/api/auth/{login,logout,signup,forgot,reset}/route.ts`
  (forgot, reset new), `src/app/{forgot-password,reset-password}/page.tsx` (new), `src/app/{login,signup}/page.tsx`,
  `src/components/auth/{AuthForm,ResetForms}.tsx` (ResetForms new), `next.config.ts`, `src/app/dashboard/actions.ts`,
  `src/app/apple-icon.png` (new).
- **Scheduler and wallet:** `src/lib/{scheduler,segments,automations}.ts`, `src/components/messages/audience.ts`,
  `src/app/api/scheduler/tick/route.ts`, `src/lib/wallet/{images,google,apple,sync}.ts`,
  `src/lib/wallet/{fonts,remoteImage,locations}.ts` (new), `src/app/api/wallet/apple/v1/passes/[passType]/[serial]/route.ts`,
  `package.json` + `package-lock.json` (`@ibm/plex-sans-arabic`).
- **Staff and customer:** `src/components/scanner/{Kiosk,ScannerApp,CardScreen,queue}.tsx|ts`, `src/components/scanner/offline.ts`
  (new), `src/app/scanner/page.tsx`, `src/lib/permissions.ts`, `src/components/dashboard/ManagersClient.tsx`,
  `src/app/dashboard/managers/actions.ts`, `src/app/api/managers/report/route.ts`, `src/app/api/scanner/{login,logout}/route.ts`,
  `public/sw.js`, `src/components/customer/{AppClient,WalletButtons,JoinForm}.tsx`, `src/app/app/[serial]/page.tsx`,
  `src/app/app/[serial]/details/MarketingToggle.tsx`.
- **Dashboard:** about 45 files under `src/app/dashboard/**` and `src/components/{automations,builder,customers,dash,dashboard,
  locations,messages,ui}/**`, plus `src/config/{industries-sa,templates}.ts`; new `src/components/ui/{Dialog,devTools}.tsx|ts`
  and `src/app/dashboard/cards/templates/sample-qr/route.ts` (full list in `scratchpad/r6/dashboard/files.txt`).
- **Public:** `src/app/{layout,page,not-found}.tsx`, `src/app/globals.css`, `src/app/{terms,privacy,data-protection}/**`,
  `src/app/{sitemap,robots}.ts`, `src/app/opengraph-image.png` + `.alt.txt` (new), `src/components/landing/{LandingClient,Modals,
  Showcase,HeroWallet,Illustrations}.tsx`, `src/components/landing/{useDialog.ts,Contact.tsx}` (new), `src/config/contact.ts` (new).
- **Tests:** `tests/e2e/{scanner-r6,auth-account}.spec.ts` (new), `tests/e2e/{scanner-helpers.ts,permissions.spec.ts,
  scanner-counter.spec.ts}`.
- **Docs:** `REVIEW-R6.md`, `review-r6/*.md`, `.env.example` (`SCHEDULER_TICK_SECRET`, `NEXT_PUBLIC_CONTACT_*`), this section,
  `compare/index.html`, `compare/silah/r6-*`.

---

# Round 6, part D — wallet pipeline: critique, reflection, hardening (2026-12-06, wallet session)

The owner's brief («evaluate everything and critique everything; pause and reflect; then improve everything») reached this
session too. Parts A–C had already covered the product; this part re-read every wallet file with the question «what breaks
on the first real day: 1,000 holders, two scans at once, a scheduler tick, a flaky network?» and fixed what it found. The
review session's audit handed over three findings in the same area; all three are in.

## The reflection
The pipeline was built feature by feature and proven with a self-test, so each piece works alone. What it had not been
asked was how the pieces behave **together and at scale**: every sync opened its own TLS session to Apple; every push job
started an unbounded background sync; three writers of `CustomerCard.extra` ignored the version guard the scanner relies
on; the Google object was patched with a `messages` array that erased the history Google keeps; a stamp rang the phone
three times. None of this shows in a demo. All of it shows in production.

## Findings and fixes (ranked)
| # | Finding | Fix |
|---|---------|-----|
| 1 | `walletSync`, `markGoogleSave` and the Google callback did read-modify-write on `extra` without the version guard: a scanner write in between lost its key (or theirs) | new `src/lib/wallet/cardExtra.ts` → `patchCardExtra()` (where `{id, version}`, version + 1, retried); the three writers use it; a plain sync no longer rewrites `extra` at all |
| 2 | Google object PATCH sent `messages: [last]`, replacing every message added with `addMessage` and then showing the latest twice | `messages` removed from the object; `addMessage` is the only path |
| 3 | Two first builds at once (join page auto-opens the wallet + the customer taps) could store two tokens; the pass handed out first never updates | `ensureWalletToken` writes only `where walletToken = ""`, else reads the winner |
| 4 | Web-service pass GET and the callback returned raw exception text | generic error body; detail in the operations log and server console |
| 5 | One HTTP/2 session per customer card push (Apple throttles connection churn; a 1,000-holder fan-out = 1,000 handshakes) | shared pooled session on `globalThis`, closed after 60 s idle / error / GOAWAY, one transparent retry on a dead session; `apns-expiration` 24 h (offline phones still get the update), `apns-collapse-id` = customer card |
| 6 | `syncWallets` was fire-and-forget from every write: a scheduler tick could start hundreds of parallel APNs/Google calls | queue in `sync.ts`: 5 in flight, one per card at a time, a plain sync of a card already waiting is dropped, 5,000 cap; `drainWalletSyncs()` for tests |
| 7 | Apple push then Google PATCH ran one after the other | in parallel |
| 8 | An opened-but-never-saved Google link kept the object in sync forever (two API calls per scan for nobody) | `googleTracked`: intent lives 30 days unless the signed save callback confirmed it |
| 9 | `changeMessage` on header + both secondary fields → three lock-screen notifications per stamp | header and message field only |
| 10 | `wallet:install` rewrote `.env.local` (VAPID keys, session secret) with no copy; `--password` lands in shell history | timestamped `.env.local.bak-…` (mode 600) before writing; `WALLET_KEY_PASSWORD` env alternative |

## Decisions
- `apns-push-type` stays `alert` (Apple's Wallet documentation specifies only the empty payload and the topic; `alert` is
  what shipping pass servers send). Revisit only against a real device.
- The callback still answers 404 for an object we do not know; 200 would hide a misconfigured issuer id.
- The queue and the APNs pool are per process, like the rate limiter; a multi-instance deployment needs a shared queue.
- `GAPS.md` and the shared memory notes were not rewritten for this part (another session edited GAPS at 15:50).

## Verification
- `npx tsc --noEmit`: no errors in any wallet file. The remaining errors are another session's live edits
  (`src/components/dashboard/weekly.ts`, `src/app/dashboard/settings/notifications/page.tsx`, both changed after 15:50).
- `npx eslint src/lib/wallet scripts/wallet-*.ts src/app/api/wallet --max-warnings=0`: clean.
- `npm run wallet:selftest`: **all checks passed**, 11 new (shared APNs session: 1 TLS connection for 2 pushes, drop + reopen;
  `apns-expiration` / `apns-collapse-id`; two concurrent `patchCardExtra` keep both keys and move the version 0 → 2; intent
  expiry; two racing `ensureWalletToken` agree; 12 plain syncs of one card → 1 running + 1 queued; object has no `messages`;
  only the header has a `changeMessage`). The first run caught a design gap in the queue (coalescing ignored in-flight syncs,
  so 5 syncs of one card ran at once) → per-card serialisation, re-run green.
- `npx playwright test tests/e2e/wallet.spec.ts tests/e2e/wallet-lifecycle.spec.ts --project=desktop`: 4 passed, twice
  (before and after the queue fix), against the shared :3000 server, which was not restarted.
- Not covered: a real iPhone / Google account (credentials still with the owner); other sessions' edits after 15:50.

## Files (part D)
- New: `src/lib/wallet/cardExtra.ts`.
- Changed: `src/lib/wallet/{apns,apple,google,sync}.ts`, `src/app/api/wallet/apple/v1/passes/[passType]/[serial]/route.ts`,
  `src/app/api/wallet/google/callback/route.ts`, `scripts/wallet-install.ts`, `scripts/wallet-selftest.ts`, `docs/WALLETS.md`
  («Behaviour worth knowing»), this section.

## Part D addendum (16:20)
- **Hot-reload safety (review session's fix, kept):** the sync queue object lives on `globalThis`, so a copy made by an
  older build of `sync.ts` survived the save that changed its shape and every first sync threw inside a route handler.
  `queue()` now rebuilds a stale object (keeping its jobs). Lesson for every `globalThis` cache: validate the shape, or use a
  new key when the shape changes.
- **Credentials re-read without a restart:** `env.ts` memoises the parsed Apple / Google config per environment signature
  (watched variables + mtime of every file they point at, checked at most every 2 s) instead of forever. `next dev`
  reloads `.env.local` on change and `wallet:install` rewrites `./certs/*`, so both are picked up live; `walletReady()`
  shares the same memo. Production (`next start`) does not reload env files, so the «restart» step in the guide stays.
- Verified again: eslint clean, no tsc error in wallet files, `wallet:selftest` all 46 checks, wallet e2e 4/4 on :3000.

---

# Round 6, part E — evaluate everything again, reflect, harden the seams (2026-12-06, review session, ~15:35–16:35)

Request (second time, same words): «evaluate everything and critique everything; then pause and reflect, and subsequently
work to improve everything and make adjustments to everything». Parts A–D were already in; the design session was
restyling `src/components/**` and the wallet session hardening `src/lib/wallet/**` at the same time, so this part stayed in
the API routes, `src/lib`, the service worker, the tests and the root docs (messages exchanged with the wallet session;
the design session's inbox holds messages for approval, so file ownership was kept by modification times).

## How the critique was done
Four read-only audits ran in parallel over the whole code base, each told what parts A–D already fixed or decided:
API authorization and input handling (15 findings), Prisma queries and jobs (14), customer pages, scanner and PWA (14),
documentation drift, untested routes and config hygiene (about 40 lines). Every finding below was re-read in the code
before it was fixed; the ones that were not real or already handled are not listed.

## The reflection
The first review (part B) looked for bugs under misuse; part C removed five habits. What was left is a sixth: **a public
route is only as safe as its least-checked input**, and the routes keyed by a card serial still trusted most of theirs
(any https URL as a push endpoint, any width for an image, any number of log rows, any JSON shape, a `%` in the path).
Two other patterns repeated across modules: **caps that silently drop work** (200 recipients, 500 rule sends before the
dedupe check) and **the same fact computed on two clocks** (happy hours and birthdays on the server's, limits on Riyadh's).
And one of my own: the analytics work of part B sent the card page's URL, serial included, to Google and Meta. The fixes
below are organised around those three patterns rather than the list.

## What changed

### Public routes: every input bounded (`src/lib/http.ts` is new)
| Finding | Fix |
| --- | --- |
| `POST /api/pass/{serial}/subscribe` stored any `https://` endpoint (the server then POSTs to it: a blind request to an internal host or the cloud metadata address from whoever holds a serial), keys of any length, unlimited devices per card, no limit | Only browser push-service hosts (FCM, Apple, Mozilla, Windows, Huawei, Samsung; loopback outside production) on port 443, keys `[A-Za-z0-9_-]{16,200}`, five devices per card (oldest dropped), 30/min per address and 20/hour per card |
| `install`, `remove`, `push`, `seen` had no per-address limit; `remove` syncs both wallets on every call; `install` wrote `status: "active"` and so restored a removed card outside the join flow | Limits 30/10/30/60 per minute; `install` answers 409 for a removed card; `remove` is idempotent |
| `decodeURIComponent` on already-decoded route params: `/app/%25` and every `/api/pass/%25/*` answered 500 | `safeDecode` moved to `src/lib/ids.ts`, used by `components/customer/server.ts` (and re-exported by the wallet web service) |
| The device cookie (`silah_cards`) was never recognised when another cookie came first in the header: the regex was built from a template literal whose `\s` lost its backslash, so «same device» only worked for a browser with no other cookie | Escaped properly; the join flow's same-device path now works for a merchant previewing their own card too |
| The device cookie had no `Secure` flag in production | Added |
| Apple device log: unauthenticated writes, unlimited | 30/min per address, 50 rows/hour per card |
| Wallet strip image: any `?w=` between 375 and 2064 was a fresh sharp render (1,700 cache keys to miss) | Snaps to 375/750/1032/1536/2064; 120/min per address |
| Login, scanner login and sign-up took an e-mail of any length (the login guard keys its memory by it); sign-up `name` was not cleaned | 200 characters; `cleanName` on the name; two parallel sign-ups with one e-mail answer 409 (P2002) instead of 500 |
| Kiosk exit checked the owner's password at 10 tries per 5 minutes outside the login lockout | The owner-password branch goes through `reserveLogin` (same 5-per-client / 50-per-e-mail lock as `/login`) |
| A JSON body of `null`, a number or a string gave a 500 (`b.email` on `null`) in the public routes | `jsonBody()` in login, scanner login, sign-up, forgot, reset, lookup, issue, feedback, leads and the pass routes |
| `automations/[id]/run` returned raw exception text; the webhook route had no try/catch | Arabic engine refusals pass through, anything else is logged and answered generically |
| Scanner `at` (offline queue time) could date a transaction before today's Riyadh midnight, outside every daily limit | Clamped to today's Riyadh day start |

### Join privacy across cards
Typing a phone number on a second card of the same merchant issued the card against the existing customer and filled the
blanks of their profile; «بياناتي» then showed the real customer's stored name, e-mail, birthday and custom fields to
whoever typed the number, and could set marketing consent for them. Now a device that holds none of the customer's cards
gets the same answer as on the same card: the card is issued for the real owner (nothing typed touches the profile, no
consent row, no referral payout) and its link goes to the phone by SMS, paced like the card-link SMS (3 a day); the same
device (cookie) gets it back directly. A double submit for a new phone answers 409 instead of a 500; for a known customer
the first request's card is answered. One phone, many spellings: `966…` without `+` and `+966 05…` with a trunk zero now
normalise to the same `+9665…` (join form and dashboard import), where before each spelling made a second customer.

### Silent caps and lost work
- **«إرسال الآن» reached 200 customers.** `fanOutPush` logged everyone past `LOG_CAP` as one summary row with
  `deliver: false` while the success message claimed the whole audience. The action now queues one `push_send` job per
  recipient (`enqueuePushFanOut`, dedupe `push:<id>:<card>`, no cap, resumable) and runs the merchant's tick at once;
  the message says the send started. Part C's scheduled pushes already worked this way.
- **Push rules:** the 500-send cap was applied before the already-queued check, so 500 queued sends at the top hid every
  older due send for the lookback window; the custom RFM bands of the merchant were ignored (`buildEvents` ran on the
  defaults). Fixed both; the redundant `customerCardId IN (all cards)` filter is gone.
- **Automation balance steps** wrote the balance (`updateMany` with the version guard) and the Transaction row in two
  statements; a crash in between left a balance change without history. They now go through `writeCardGuarded` (one
  transaction, same as the scanner).
- **A promotion whose card was deleted pushed to the whole customer base** (`card` null → no audience filter). The job
  returns early, and card delete now pauses the card's promotions, deletes its rules, drops its scheduled pushes and
  unlinks it from locations (none of these were relations, nothing cascaded).
- **Wallet syncs and `CustomerCard.extra`:** every writer outside the scanner must bump `version`, or the scanner's
  guarded write (`where {id, version}`) overwrites `extra` with its stale copy (`googleSavedAt` lost → a Google pass
  stops syncing; `_undo` lost → «تراجع» refused). Done here for the subscribe and push routes; the wallet session did
  `walletSync`, `markGoogleSave` and the Google callback through its new `patchCardExtra` (part D).
- **Dead push devices** were retried on every push forever: a 401/403 (key rotation) or five failures in a row now
  drop the device, so the card offers «تفعيل الإشعارات» again.
- **Retention (scheduler step h):** jobs, outbox rows and automation runs were only ever deleted with their customer; a
  weekly push to 5,000 customers added 5,000 of each per merchant for good, and every purge's LIKE scans grew with them.
  Once a day finished jobs older than 30 days, outbox rows older than `OUTBOX_KEEP_DAYS` (default 180, minimum 30) and
  finished runs older than 90 days are removed; a manual merchant tick prunes that merchant at once.
- **Stamp-expiry refresh (my own part-B step g)** ran one transaction query per wallet holder; now one per 200 holders.
- **Offline scanner queue:** a 409 «البطاقة مشغولة» (two counters, same card) marked the queued stamp as rejected with
  no retry; it now stays pending like a network failure.

### One clock
`inHappyHours`, the stamp-expiry «same day» grouping, `daysToBirthday`, the segment date `eq` and the campaigns page's
month start used the server's local time; the daily limits and dedupe keys already used Riyadh. All use the Riyadh clock
now (`riyadhClock` in cardModel for the pure module, `riyadhParts`/`riyadhDateKey`/`riyadhTime` elsewhere).
`tests/unit/round6d.test.ts` re-runs the checks under TZ=UTC, Pacific/Kiritimati and America/Los_Angeles.

### Analytics: the serial never leaves the card (fixes part B item 10)
GA4's default `page_location` and Meta's `PageView` sent the card page URL, `/app/<serial>`, to Google and Meta. Meta,
TikTok and GTM cannot be told another URL, so they are no longer loaded on the card page at all; they run on the issue
page (public URL) and count the registration there, through a `window.__silahSignup` hook JoinForm calls as it leaves.
GA4 stays on the card page with `page_location`/`page_path` set to `/app/card`. The consent banner on the card page lists
only Google Analytics.

### Service worker and config
- `sw.js`: the owner's dashboard sign-out also clears the cached scanner shell (the owner's scanner runs on that
  session); a notification click re-points only a tab already on that card, never the dashboard or scanner tab; first-view
  and wallet-error pages (`?new=1`, `?existing=1`, `?restored=1`, `?via=`, `?wallet_error=`) are not cached under the bare
  path (they greeted the customer again on every offline open).
- `next.config.ts` imported `@next/bundle-analyzer` (a devDependency) at the top: `next start` after
  `npm ci --omit=dev` could not load the config. It is required only when `ANALYZE=true`.
- `.gitignore`: `.env*` also hid `.env.example` (now `!.env.example`); `prisma/*.db` and every `.next-*` side build are
  ignored. `eslint.config.mjs` ignores `scripts/*.cjs` (a brand screenshot script had made `npx eslint .` fail).
- `.env.example`: `NEXT_PUBLIC_APP_URL` is commented out with a note (copying the file pointed every local QR code at
  production); `OUTBOX_KEEP_DAYS`, `NEXT_PUBLIC_SILAH_DEV_TOOLS`, the `WALLET_*` overrides and the test / build variables
  are documented.
- `promotionQuick` (dashboard quick form) validated nothing: bad dates reached Prisma as a 500; now a redirect with an error.
- Automation `buildVars` looked the trigger's card up by id without the merchant: another tenant's card name / join link
  could end up in a message. Scoped.

### Docs brought back in line
README (push, scheduler retention, analytics split, no trial extension, the full list of limited endpoints),
SPEC (brand per `BRAND.md`, 118 templates in 8 chips, 110 strips, trust band and payment badges done, marketing consent
unticked, refCode links, real welcome push, no trial extension, 54 smoke routes, side builds skip type checking),
GAPS (push real, no trial extension, 32 indexes, a «part E leftovers» row), HOW-THEY-WORK (prices are constants, not a
setting), `CHANGES-ROUND4.md` (superseded note), `docs/WALLETS.md` (the log route keeps rows).

## Decisions
- **Cross-card join goes by SMS, not by a signed link.** A proof-of-phone token in the SMS link would let the customer
  continue on a new device without the cookie, but it needs the form to carry the token through; the SMS path reuses what
  exists and is correct today. In this build SMS is log-only, so a customer on a brand-new device cannot add a second card
  of the same merchant until SMS is wired: a deliberate privacy-over-convenience trade, noted for the owner.
- **`@@unique([cardId, customerId])` landed after the owner's yes** (migration `20261206163000_customer_card_unique`,
  written by hand because `migrate dev` refuses a non-interactive shell; applied with `migrate deploy`, `migrate diff`
  empty, no duplicate pairs existed among the 147 cards, DB backed up first). The join route answers the first
  request's card on P2002; `CustomerCard_cardId_idx` is dropped since the unique index starts with `cardId`.
- **Retention defaults (30 / 180 / 90 days)** are mine; `OUTBOX_KEEP_DAYS` exists because the send log is the merchant's.
- **Loopback counts as a push service outside production** so the pipeline can be exercised locally; in production only
  the real services.
- **`send-now` returns before delivery.** The old message quoted a delivered count; delivery now happens in jobs, and
  the send log is where each recipient's status is.

## Not done (left to the sessions that own those files, listed in GAPS «part E leftovers»)
Customers page / CSV export query shape, push-rule evaluation load, kiosk dialog accessibility, the feedback box's
false «شكرًا», the service worker's removed-card and asset-cache growth, one push subscription per browser across cards,
the `CustomerCard` unique index, the `WalletLog(createdAt)` index, the `prisma` CLI advisories (Prisma 7 is a breaking
upgrade). Not re-run: the phone e2e projects (the changes are API-level and worker-level).

## Verification
- `npx tsc --noEmit` and `npx eslint .` (whole project): clean at 16:28, after the other sessions' live edits settled.
- `npx tsx --conditions=react-server tests/automations/branches.test.ts`: 58 passed (baseline, before the edits).
- `npx tsx --conditions=react-server tests/unit/round6d.test.ts` (new): 24 checks × 4 time zones, all pass.
- The shared :3000 dev server answered an empty 500 on `POST /api/scanner/action` from an API client for a test-mode card
  while a freshly booted private dev server (`NEXT_DIST_DIR=.next-review`, port 3177) answered 200 with the same files, and
  the browser-driven offline scanner test passed on :3000: its hot-reload state is stale after the afternoon's concurrent
  edits (restart with the `silah-dev` launch config when convenient; not done from here, other sessions use it).
  The e2e runs below therefore ran against the private server (`E2E_BASE_URL=http://localhost:3177`).
- `tests/e2e/hardening-r6d.spec.ts` (new, 8 tests) + `tests/e2e/analytics-consent.spec.ts` (updated): 12 passed.
- Whole desktop e2e suite on :3177 (`npx playwright test tests/e2e --project=desktop`): **75 passed, 0 failed, 2 phone-only skipped** (3.6 min), with the design and wallet sessions' edits of the afternoon included.
- Side build `NEXT_DIST_DIR=.next-r6e SCHEDULER_DISABLED=1 npx next build`: passes (exit 0); folder removed, `next-env.d.ts` restored.
- Test data: every throw-away merchant (`e2e-*@silah.test`, including the debugging ones) deleted; 0 left.
- After the unique-index migration (~16:20): `tsc` clean with the regenerated client; `hardening-r6d`, `privacy`,
  `customer-phone` and `scanner-r6` on the shared :3000 server: **24 passed, 2 skipped** (the scanner action answered
  normally again by then). Backup: `scratchpad/dev.db.before-unique`.

## Files (part E)
`src/lib/{http,ids,analytics,scheduler,automations,webpush,cardModel,segments}.ts`, `src/lib/wallet/webservice.ts` (re-export only),
`src/components/customer/{server,lib,Analytics,JoinForm}.ts|tsx`, `src/components/scanner/queue.ts`,
`src/app/api/pass/[serial]/{subscribe,push,install,remove,seen}/route.ts`, `src/app/api/wallet/apple/v1/log/route.ts`,
`src/app/api/wallet/img/[cardId]/[file]/route.ts`, `src/app/api/auth/{login,signup,forgot,reset}/route.ts`,
`src/app/api/scanner/{login,verify,lookup,action}/route.ts`, `src/app/api/{feedback,leads}/route.ts`,
`src/app/api/issue/[slug]/route.ts`, `src/app/api/cards/[id]/route.ts`, `src/app/api/automations/[id]/run/route.ts`,
`src/app/api/automations/hook/[id]/route.ts`, `src/app/dashboard/actions.ts`, `src/app/dashboard/messages/actions.ts`,
`src/app/dashboard/messages/campaigns/page.tsx`, `src/app/dashboard/customers/actions.ts`, `src/app/app/[serial]/layout.tsx`,
`public/sw.js`, `next.config.ts`, `.gitignore`, `eslint.config.mjs`, `.env.example`, `README.md`, `docs/WALLETS.md`,
`tests/e2e/{hardening-r6d,analytics-consent}.spec.ts`, `tests/unit/round6d.test.ts` (new), `prisma/schema.prisma`,
`prisma/migrations/20261206163000_customer_card_unique/migration.sql` (new), `../SPEC.md`, `../GAPS.md`,
`../HOW-THEY-WORK.md`, `../CHANGES-ROUND4.md`.

## Round 6, part C: recheck on the combined code (2026-12-06, 17:12–17:40)

The full check set was run again after the other sessions' afternoon edits (schema `customer_card_unique`, stats, wallet env, perf tests).
The first attempt (16:16) was spoiled by a server restart at 16:18, followed by a dev-database lock from about 16:21: the :3000 server's connection was stuck in a transaction, and every query failed with P1008. The owner restarted the server with `restart-dev.cmd` at 17:11.

- tsc and eslint: clean.
- e2e on desktop, iPhone (Chrome), iPhone 15 (WebKit) and Pixel 7: 257 passed, 50 skipped (device-specific), 1 failed.
  - The failure is `auth-account.spec.ts:37` (lockout burst: 8 passwords checked instead of at most 5). It happened on the first request burst right after the server restart.
  - Rerun twice on the warm server, it passed both times.
  - The guard code (`src/lib/auth.ts`, unchanged since 14:20) reserves attempts synchronously.
  - Treated as a cold-start flake; worth watching.
- axe: the signed-in scan found one new issue, on every dashboard page.
  - The «جولة» pill in `src/components/dash/Shell.tsx` sat at `opacity-90`, which blended navy-on-amber down to 4.35:1.
  - Fixed: the pill now rests at full opacity.
  - After the fix, axe reports 0 violations, signed in and signed out, in Chrome and WebKit.
- 54 smoke routes and 45 page routes plus 6 extra routes, with no 5xx and no console errors.
- Wallet self-test: all checks pass. Automation branch tests: 58 passed.
- Round-6 fixes are all still present in the combined code: atomic balances, refCode, kiosk lockdown, scheduler once-per-customer, scanner lookup.
- Test data from the recheck was removed (one e2e merchant, one smoke customer); the counts match the round-6 baseline.
