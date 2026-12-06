# Round 8: evaluate, critique, reflect, improve (2026-12-06, evening)

Companion to `AUDIT-R7.md` (afternoon) and `REVIEW-2026-12-06.md` (morning). This round ran alone in the folder: no other
session was editing, so for the first time since round 5 every file was free to change and every check could run on the
shared dev server. Method: the full verification set first, then four independent read-only audits over different areas
(security and input, performance and background jobs, correctness and code quality, documentation / accessibility / Arabic
copy), a browser walk of 46 routes at desktop and phone width, a reflection on what matters, then the fixes in four
parallel streams with strict per-file ownership, then the whole verification set again.

## 1. Evaluation (before any change)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npx eslint .` | 0 problems |
| Engine test (`tests/automations/branches.test.ts`) | 58 / 58 |
| Unit test (`tests/unit/round6d.test.ts`) | 27 / 27 |
| Desktop e2e | 75 passed, 2 skipped (phone-only) — 2.1 min |
| Phone e2e (iPhone Chrome, iPhone 15 WebKit, Pixel 7) | 183 passed, 48 skipped by design — 4.3 min |
| Side production build (`NEXT_DIST_DIR=.next-review SCHEDULER_DISABLED=1`) | passes, 60 static pages, no scheduler started inside the build |
| Wallet self-test (`npm run wallet:selftest`) | all checks passed |
| Prisma | 10 migrations, schema up to date |
| Route sweep, signed in as the demo owner (46 URLs) | 40 × 200, 6 redirects as designed, 2 × 404 for unknown slugs, 0 client error pages |
| Browser walk at 375 px (dashboard, cards, customers, join, card, scanner) | renders, 0 console errors |
| `npm audit --omit=dev` | 4 high, all through the Prisma CLI's own dependencies (`deepmerge-ts`, `effect`), build-time only; the fix is the breaking Prisma 7 upgrade |
| Dev cache `app/.next` | 2.1 GB (grows with every Turbopack session; safe to delete when the server is stopped) |

**Verdict.** The product runs, every automated check is green and the previous rounds' fixes are in the code. What the
audits found is therefore not "broken" but "wrong at the edges": dates that depend on the server's clock, a scheduler that
is correct for one merchant at a time, public endpoints that trust stored JSON, and a handful of accessibility and copy
slips. None of it shows up in the demo; all of it would show up with real merchants.

## 2. Critique, by severity

**Correctness a cashier or customer would hit**

1. **A card expired 21 hours early.** `expiry.date = "2026-03-10"` became `new Date("2026-03-10")` = midnight UTC =
   03:00 Riyadh, so a card printed «صالحة حتى 10/03/2026» was refused by the scanner from 03:00 on the 10th
   (`cardModel.ts initialState`, used by `applyScan` and `scanner.blockFor`).
2. **Printed dates used the host's time zone.** `fmtDate` built day / month / year with `getDate()` etc., and it runs on
   the server for passes, scanner messages and renewal messages: a UTC host printed «10/03» for a renewal made at 00:30
   Riyadh on the 11th.
3. **Occasion windows used the UTC date for "today"** (`hijri.nextOccurrence`): between 00:00 and 03:00 Riyadh an occasion
   whose window ended yesterday was still "current", and on 1 January 00:30 Riyadh the Gregorian year was still the old one.
4. **The pass said «2 ختم».** `PASS_TXT.ar.stamps(2)` produced "2 ختم"; every other count helper says «ختمان».
5. **Welcome stamps ignored «صرف تلقائي»** and were uncapped: a link with `welcomeStamps: 1e15` gave a card 10¹⁴ rewards,
   while the same amount as a referral bonus was capped at 1,000 (`scanner.bonusUpdate`).
6. **The daily stamp limit counted referral payouts**, so an automatic bonus used up the cashier's `maxPerDay` budget.
7. **A removed card's expiry marked the customer "expired"** in filters and counts even when another card was active
   (`segments.ts`, JS and SQL twins alike).
8. **Feedback said «شكرًا لتقييمك!» even when the POST failed**, and the button could be tapped twice (`CardClient.tsx`).
9. **One browser could hold one card's push subscription.** `PushSubscription.endpoint` was globally unique and the
   subscribe route *moved* it, so a customer with cards from merchants A and B who enabled push on B silently unsubscribed
   A, while A's `pushOptIn` stayed true and A kept sending into the void.
10. **«مشاركة بالرابط» could be switched off in the builder and nothing enforced it.**

**Robustness of the background work (what breaks at 5,000 customers, not at 50)**

11. **One `try` around the whole scheduler tick**: an exception in any enqueue step (a bad promotion, a Prisma error in
    one merchant's rule evaluation) aborted the tick before the due jobs ran, so one merchant's failure stopped every
    merchant's pushes, every minute.
12. **No overlap guard**: `setInterval` kept firing and each tick chained onto the previous one, so a 10-minute tick left
    ten queued ticks that then ran back to back.
13. **Rule evaluation aligned for every merchant**: `lastRuleEvalAt` was set for all merchants on the boot tick, so every
    15th tick evaluated every merchant serially (all cards, customers, customer cards with their `extra` JSON, 60 days of
    transactions and feedback each) before any job ran.
14. **Jobs inserted one by one** (`enqueueRuleSends`, `enqueueAutomationTriggers`): a daily automation for 5,000 customers
    meant 5,000 single fsync'd inserts inside one tick, while `enqueuePushFanOut` already batched correctly.
15. **Stamp-pass refresh unbounded and serial**: every expired holder of every stamp card, `walletSync` awaited one by one
    (APNs up to 10 s, Google 2 × 15 s), bypassing the sync queue.
16. **`pushRules` feedback × cards loop**: O(F × C) per merchant per evaluation (1,000 feedback × 7,500 cards = 7.5 M
    iterations).
17. **SQLite in rollback-journal mode**: every short write of a `push_send` job (about nine per job) blocked every reader,
    including the customer card's poll and the dashboard.
18. **The customer card re-rendered the whole route every 8 s** (`router.refresh()`: about nine queries per open card);
    200 open cards ≈ 225 queries per second against the same file.
19. **Prunes without an index**: `WalletSyncLog`, `OutboxLog` and finished `ScheduledJob` rows were pruned by `createdAt` /
    `doneAt` with no matching index; the per-merchant scheduled-jobs list had no merchant-leading composite index.
20. **The feedback page loaded every feedback row** with its customer, no `take`.

**Security and input (no high finding; every authenticated query is tenant-scoped)**

21. **Card JSON stored as sent**: `PUT /api/cards/{id}` with `{"info":{"msgStamp":5}}` made `configFromRow` throw, which
    500'd the merchant's own join page, scanner, passes and card list; no size cap either.
22. **Images handed to sharp unchecked**: any `data:` payload under 450 KB, no MIME or pixel limit, on a public route.
23. **Wallet preflight readable by any merchant**, live mode unthrottled, origin probe to a request-controlled host.
24. **CSV import** without a transaction, per-row types unchecked, and the server-action body limit (1 MB) below the
    client's 2 MB.
25. **Fifteen handlers parsed bodies with `req.json().catch(() => ({}))`** and then read `b.x`: a body of `null` or `5`
    was a 500.
26. Cookie-authenticated mutations relied on `SameSite=Lax` alone (only the auth routes checked `Origin`); the outbox log
    wrote phone numbers and the card-link SMS body (with the bearer serial) to stdout; automation graphs had no size cap.

**Accessibility, copy, documentation**

27. The kiosk's three overlays had no focus management (no focus move, no Tab trap, no Escape) and the confirmation had no
    live region; six form controls had no programmatic name; one filter state was colour-only.
28. Copy: tanween after lam written with the mark in five places («مسجّلًا», «فعلًا», «أولًا», «مثلًا»), a kasra on a word's
    last letter («بثوانٍ»), «تنبيهات» for customer pushes, «الهاتف» for the phone link, «الكاشير» for the staff member in
    the builder (the dashboard says «الموظف»), an English page title («Webhooks»), «2 ثانية» in the kiosk.
29. Docs: GAPS still described the navy / amber / Inter brand, said 52 templates and 6 chips (code: 118 and 8 + «الكل»),
    SCREENS pointed at a route that does not exist, the app README omitted four routes, FEATURES contradicted SPEC on
    seven rows with no note, five paths still pointed at the pre-reorganisation layout, the primary colour had two English
    names, 55 icons were 56.
30. Dead exports (`fmtHijriDayMonth`, `fieldInputType`, `expiringStamps`, `SEG_TONE`, `PILL_GROUPS`); the Riyadh clock
    implemented four times and the stamp plural five times (all agreeing today); no `npm test`.

## 3. Pause and reflect

- **"Correct on the demo" and "correct in Riyadh" are different tests.** The three date bugs share one cause: `new Date`
  and `getDate` on a server whose zone nobody pinned. Round 6 fixed happy hours and daily limits with `riyadhClock`; this
  round routes the remaining three callers through the same helper and adds a unit test that re-runs under UTC, UTC+14 and
  Los Angeles. The rule is now simple: no `getDate()` / `getHours()` on the server, ever.
- **The scheduler was written for one merchant.** Every finding in §2 items 11–16 is the same assumption: the tick is
  short, so order, overlap and isolation do not matter. They matter the moment one merchant has 5,000 customers. The fix is
  not a rewrite but three guards (per-step try, busy flag, due jobs first) plus a stagger and two batch helpers.
- **Data paths before screens, again.** Round 7 said it and it held: the card JSON validator at the API is worth more than
  any number of UI checks, because the same JSON arrives from the builder, the import, the seed and a hand-written PUT.
- **One browser, one endpoint, many merchants** is a fact of Web Push that the schema did not model. Making the row per
  card is a schema change, which is why it waited; with the folder to ourselves it was the right moment.
- **Parallel streams with per-file ownership worked again** (four streams, zero overwrites), and the cost is visible in
  the report: each stream's "Needs from others" was routed by hand. The reusable lesson stays in the project memory.
- **What still matters most for a real merchant** (unchanged from rounds 6 and 7): exact balances under a rush (tested),
  nobody able to freeze the server or lock them out (bonus caps, validator, scheduler isolation), and a dashboard that
  stays fast as customers grow (dashboard home done in round 7; the customers list is still the one page that loads every
  customer — a job of its own, listed in §6).

## 4. Changes

### A. Card model, scanner, dates (this session)

| Change | Files |
| --- | --- |
| `endOfRiyadhDay()`: a dated expiry is the last instant of that Riyadh day; `initialState` uses it | `src/lib/cardModel.ts` |
| `fmtDate` / `fmtDayMonth` print the Riyadh calendar day (`riyadhClock`) on every host | `src/lib/cardModel.ts` |
| `nextOccurrence` takes "today" from the Riyadh calendar (`isoDay`) | `src/lib/hijri.ts` |
| Pass text: `stamps(n)` → `stampsPhrase` («ختمان»), `days(n)` → `arCount` («يوم واحد») | `src/lib/cardModel.ts` |
| Welcome stamps: capped at 1,000 and honouring `autoRedeem`, same arithmetic as `bonusUpdate` | `src/lib/cardModel.ts` |
| `msgStamp` coerced with `String()` when read (a stored number no longer throws) | `src/lib/cardModel.ts` |
| Multipass grid `filled` capped like `total`; reward points rounded to 2 dp | `src/lib/cardModel.ts` |
| Daily stamp limit ignores referral payouts (`note NOT IN REFERRAL_NOTES`) | `src/lib/scanner.ts` |
| `cardStatus: "expired"` ignores removed cards, in the JS rows and the SQL twin | `src/lib/segments.ts` |
| Dead exports removed: `fmtHijriDayMonth` (+ its formatter), `fieldInputType`, `expiringStamps`, `SEG_TONE`, `PILL_GROUPS` | `src/lib/hijri.ts`, `src/lib/cardModel.ts`, `src/lib/rfm.ts`, `src/lib/segments.ts` |
| Unit test: expiry end of day, Riyadh-printed dates, occasion "today", pass plurals, welcome-stamp rule — run under 3 time zones | `tests/unit/round8-model.test.ts` (new, 51 checks) |
| `npm test` / `test:unit` / `test:e2e`; the unit runner executes the engine test and every `tests/unit/*.test.ts` | `package.json`, `scripts/test-unit.mjs` (new) |

### B. Schema (this session, before the streams started)

| Change | Files |
| --- | --- |
| `PushSubscription`: `endpoint @unique` → `@@unique([customerCardId, endpoint])` + `@@index([endpoint])` (one browser, many cards) | `prisma/schema.prisma`, migration `20261206190000_r8_push_per_card_indexes` |
| Indexes: `ScheduledJob(merchantId, status, runAt)`, `ScheduledJob(status, doneAt)`, `OutboxLog(createdAt)`, `WalletSyncLog(createdAt)` | same migration |
| Redundant `PushSubscription(customerCardId)` index dropped | migration `20261206190500_r8_drop_push_card_idx` |

Both migrations are hand-written (`prisma migrate dev` refuses non-interactive shells); `migrate deploy` + `generate` +
`migrate diff --from-migrations … --to-schema-datamodel` report "No difference detected".

### C. Customer card and push (stream 1)

| Change | Files |
| --- | --- |
| Subscribe upserts by `(customerCardId, endpoint)`; a second merchant's card no longer steals the first's subscription | `src/app/api/pass/[serial]/subscribe/route.ts` |
| A gone endpoint (404 / 410 / 401 / 403) is deleted for every card at once, then every affected card with no device left gets `pushOptIn = false` in one query | `src/lib/webpush.ts` |
| `GET /api/pass/{serial}/version` → `{ v }` (one query on the unique `code`); the card polls it every 8 s, calls `router.refresh()` only on change, backs off to 30 s after 2 minutes idle, resets on `visibilitychange` | `src/app/api/pass/[serial]/version/route.ts` (new), `src/components/customer/server.ts`, `src/components/customer/CardClient.tsx`, `src/app/app/[serial]/page.tsx`, `details/page.tsx` |
| Feedback: button disabled while sending, network and HTTP failures show «تعذّر إرسال التقييم، حاول مرة أخرى.» in a live region and do not mark as sent | `src/components/customer/CardClient.tsx` |
| Service-worker cache: `/_next/static/` entries that belong to no cached page are deleted after each visit (per-page asset lists under `/__silah-assets/…`; the union keeps two cards or the details page working offline) | `src/components/customer/CardClient.tsx` |
| «مشاركة بالرابط» off: the share block is hidden (and no referral code is minted); a join carrying `ref` answers 403 «المشاركة بالرابط غير مفعّلة لهذه البطاقة» | `src/app/app/[serial]/details/page.tsx`, `src/app/api/issue/[slug]/route.ts` |
| e2e: one endpoint on two merchants' cards, version token changes after a stamp, share toggle enforced | `tests/e2e/round8-customer.spec.ts` (new) |

### D. Scheduler and background work (stream 2)

| Change | Files |
| --- | --- |
| **Due jobs first.** The tick now runs (a) jobs and (b) automation runs before the enqueue steps (e) promotions, (f) triggers, (c) rules, (d) scheduled pushes, (g) stamp refresh, (h) prune. A job enqueued on a tick therefore runs on the next tick (≤ 60 s later) instead of the same one; a slow enqueue step can no longer delay due pushes | `src/lib/scheduler.ts` (header comment documents the order) |
| **Every step isolated.** `runSteps()` wraps each step in its own try/catch; failures land in `TickResult.stepErrors[]` (and a joined `error` for the dashboard); a failing merchant inside the rules step is isolated too (`c:rules:<merchantId>`) | `src/lib/scheduler.ts` |
| **Overlap guard.** A global tick (interval, boot, plain `tick()`) that finds one in flight joins it and returns the same promise; merchant-scoped manual ticks («شغّل الآن») still chain. The marker is cleared inside the promise's own `finally` (a microtask-later clear returned a stale result — caught by the unit test) | `src/lib/scheduler.ts` |
| **Rule evaluation staggered.** Each merchant is evaluated in its own 15-minute slot (`hash(merchantId) % 15 min`) instead of all merchants back to back; the customer-card query selects the 17 fields the evaluation needs (no `extra` JSON, no tokens) | `src/lib/scheduler.ts`, `src/lib/pushRules.ts` |
| **Batched job inserts.** `createJobsDeduped()` (pre-check existing `dedupeKey`s in chunks of 500 → one `createMany` → per-row fallback on a unique violation) now serves rule sends, the push fan-out, promotion pushes (was `findUnique` + `create` per promotion every minute) and automation triggers: N inserts become ⌈N / 500⌉ statements | `src/lib/scheduler.ts` |
| **Stamp-pass refresh paged.** 100 holders per card per tick with an id cursor, synced through the wallet queue (`queueWalletSync`) instead of awaited one by one; a forced manual tick still awaits its page so the wallet-lifecycle e2e stays deterministic | `src/lib/scheduler.ts` |
| **Feedback × cards loop → map.** The O(F × C) loop and the referrer `find` use a `Map<customerId, …>` built once (same results, status filter kept) | `src/lib/pushRules.ts` |
| **SQLite WAL + busy timeout.** `db.ts` runs `PRAGMA journal_mode=WAL` and `busy_timeout=5000` once per client (`$queryRawUnsafe`: `$executeRawUnsafe` refuses a PRAGMA that returns rows); readers are no longer blocked by the scheduler's short writes. The mode is persistent on the file (`dev.db-wal` / `dev.db-shm` appear beside it; both are git-ignored) | `src/lib/db.ts` |
| **Wallet sync queue.** O(1) dedupe (`pending` map), one retry after 30 s for transient failures (status 0 / 5xx / 429 or a thrown error; never for 4xx; 410 / BadDeviceToken deletion unchanged), `syncCardHolders` and `voidWalletPasses` go through the queue (voids at the front), drops beyond the 5,000 cap are counted and warned | `src/lib/wallet/sync.ts` |
| **Outbox log masked** outside development (`channel:status | …last two chars | source`, no body — the join SMS body carried the bearer serial); the wallet message is queued only on a push job's first attempt | `src/lib/outbox.ts`, `src/lib/scheduler.ts` |
| Feedback page: newest 200 rows with «يُعرض آخر 200 تقييم.» when truncated | `src/app/dashboard/customers/feedback/page.tsx` |
| Unit test through a `tick({ steps })` seam: overlap guard, per-step isolation, the dedupe + createMany + fallback helper, error truncation | `tests/unit/round8-scheduler.test.ts` (new, 37 checks) |

### E. Input validation and security (stream 3)

| Change | Files |
| --- | --- |
| **Card JSON sanitised on save.** `serializeConfig(body)` is schema-driven: known keys only (unknown dropped, absent keys stay absent so partial rows round-trip), strings bounded per field (labels 120, messages 500, terms 4,000 / 50 lines, URLs 2,000, analytics script 8,000), numbers finite and clamped (counts 1–30 / 1–1,000 / 0–1e9, percent 0–100, days 0–36,500), enums fall back to the model default, arrays capped (tiers / rewards / links / UTM links 20, terms 50, locations 50, happy-hour days 7). Images (`logo`, `pushIcon`, `stripImage`, `stampIconOn` / `Off`): an icon-library name, a `/public` path without `..`, an `https://` URL, or a `data:image/(png|jpeg|webp);base64` whose first bytes match the magic number; SVG, a mislabelled PNG, `http:` or `javascript:` → 400 «الشعار: الصيغة غير مدعومة …». Whole-config cap 600,000 characters with the five image fields excluded (each is bounded at 450 K on its own). A `CardInputError` is a 400 with an Arabic message; `POST /api/cards` with an empty or null body → 400 «أرسل إعدادات البطاقة» | `src/lib/cardApi.ts`, `src/app/api/cards/route.ts`, `src/app/api/cards/[id]/route.ts` |
| **sharp bounded.** Every `sharp()` call uses `{ limitInputPixels: 25e6, failOn: "error", animated: false }`; `loadImage` accepts only png / jpeg / webp data URLs with matching magic bytes and checks remote bytes the same way (`/public` files stay trusted) | `src/lib/wallet/images.ts` |
| **Wallet preflight gated.** Live mode limited to 3 runs per 10 minutes per merchant; the origin probe uses `NEXT_PUBLIC_APP_URL` only (unset → «لم يُضبط NEXT_PUBLIC_APP_URL», reach check skipped) and never the request host; certificate subject / issuer / expiry, issuer id, service-account e-mail and missing-variable names are shown only to `WALLET_ADMIN_EMAILS` (`isWalletAdmin`, `redactPreflight` → `restricted: true`); the wallets settings page applies the same gate to its detail lists and the panel shows a one-line hint | `src/lib/wallet/preflight.ts`, `src/app/api/wallet/admin/route.ts`, `src/app/dashboard/settings/wallets/page.tsx`, `src/components/dash/WalletPreflight.tsx`, `app/.env.example`, `app/docs/WALLETS.md` |
| **CSRF guard for every API mutation.** `src/proxy.ts` (Next 16's middleware file) refuses a `POST` / `PUT` / `PATCH` / `DELETE` to `/api/*` whose `Origin` names another site (403 «طلب غير مسموح من موقع آخر.»); exempt because third parties call them: `/api/wallet/*` (Apple web service, Google callback), `/api/automations/hook/*` (inbound webhooks, token-checked), `/api/scheduler/tick` (cron, secret-checked). Non-browser clients send no `Origin` and pass; `SameSite=Lax` remains the first line | `src/proxy.ts` (new) |
| **CSV import** validates an array of objects with bounded cells, caps at 5,000 rows with a clear message, creates in `db.$transaction` chunks of 200 (a failed chunk stops the import with the row span in the error), returns `created / updated / skipped / errors[]`; the server-action body limit is 3 MB so the 2 MB client limit is real | `src/app/dashboard/customers/actions.ts`, `next.config.ts` |
| **`jsonBody()` in 13 handlers + the Apple registration route** (a `null` or primitive body was a 500); the tick handler also guards a primitive `fastForward` | `api/cards/*`, `api/cards/[id]/{status,promotions}`, `api/automations/*`, `api/onboarding`, `api/scanner/{action,recent,reverse}`, `api/scheduler/tick`, `api/wallet/admin`, `api/wallet/apple/v1/…` |
| Automation graph capped: 200 nodes, 400 edges, config strings 2,000, nested values dropped, ids bounded | `src/components/automations/model.ts` |
| Anonymous feedback by card id requires the device cookie (`silah_cards`, set by `/seen`) to contain the card's serial, else 403; the serial branch is unchanged | `src/app/api/feedback/route.ts` |
| e2e: coercion + join page 200, full-config round-trip deep-equal, image refusals, null / primitive bodies on six routes, CSRF 403 (GET and exempt paths unaffected, own origin passes), preflight × 4 in parallel → `[200, 200, 200, 429]` + redaction | `tests/e2e/hardening-r8.spec.ts` (new) |

### F. Accessibility, copy, docs (this session)

| Change | Files |
| --- | --- |
| Kiosk: «اختر البطاقة» is a real dialog (`PickDialog`), the card dialog and the exit prompt use `useDialog` (focus moves in, Tab stays, Esc closes — not while an add is in flight); the confirmation message is a `role="status"` region; «انتظر 2 ثانية» → «انتظر ثانيتين» | `src/components/scanner/Kiosk.tsx` |
| Programmatic names: promotion name / description, address search, membership tier (`htmlFor`), coupon value, bulk-issue card select (`htmlFor`), automation JSON textarea | `promotions/page.tsx`, `MapPicker.tsx`, `StepSettings.tsx`, `CustomerTable.tsx`, `AutomationList.tsx` |
| Active-filter dot gets an sr-only «(مرشّحات نشطة)» | `src/components/customers/FilterBar.tsx` |
| Copy: «مسجّلا» ×2, «فعلا», «أولا», «مثلا» (stream 3, `preflight.ts`), «بثوان», «إشعارات ذكية», «الجوال», «الموظف» ×3 in the builder, «استلمها عند الكاشير», «روابط Webhook», `aria-label="رمز QR"` | `forgot/route.ts`, `ResetForms.tsx`, `wallets/page.tsx`, `Illustrations.tsx`, `customer/lib.ts`, `StepSettings.tsx`, `StepInfo.tsx`, `industries-sa.ts`, `webhooks/page.tsx`, `barcodeCore.tsx` |
| Docs: brand v2 in GAPS, 118 templates / 8 chips in GAPS and README, the templates route in SCREENS, four routes added to the README table, a "planning snapshot" note on FEATURES, five moved paths, "Gulf teal" in SPEC, 56 icons, round-6 leftovers and dashboard-loading rows updated | `docs/GAPS.md`, `docs/SCREENS.md`, `docs/SPEC.md`, `docs/FEATURES.md`, `app/README.md` |
| `WALLET_ADMIN_EMAILS` documented | `app/.env.example` |

## 5. Verification (after)

The dev server was restarted once (new Prisma client, new `src/proxy.ts`); every check below ran against it, with no
other session in the folder.

| Check | Before | After |
| --- | --- | --- |
| `npx tsc --noEmit` | clean | clean |
| `npx eslint .` | 0 problems | 0 problems |
| Unit tests (`npm run test:unit`) | 58 + 27 | 58 + 27 + **51** (round8-model, ×3 time zones) + **37** (round8-scheduler), 0 failed |
| Desktop e2e | 75 passed, 2 skipped | **84 passed**, 2 skipped, 0 failed (2.2 min; +9 from `hardening-r8` and `round8-customer`) |
| Phone e2e (3 projects) | 183 passed, 48 skipped | 183 passed, 75 skipped (the 9 new tests are desktop-only), 0 failed (5.0 min) |
| Side production build | passes | passes, `ƒ Proxy (Middleware)` registered, no scheduler inside the build |
| Prisma | 10 migrations | 12 migrations, `migrate diff` against the schema: "No difference detected" |
| Route sweep, 38 URLs signed in | all 200 | all 200; `/api/pass/{serial}/version` → `{ v }` with `Cache-Control: no-store`, 404 for an unknown serial |
| CSRF (curl) | — | cross-site `POST /api/cards` → **403**; same-origin without a session → 401; exempt hook path with a foreign origin → 401 (token check, not the guard); `GET` with a foreign origin → 200 |
| Null body | 500 | `POST /api/cards` with `null` → 400 «أرسل إعدادات البطاقة» |
| SQLite | rollback journal | `PRAGMA journal_mode` → `wal` |
| Customer card in the pane, 10 s | a full RSC re-render every 8 s | one `GET …/version` every 8 s, no re-render while `v` is unchanged |
| Wallets settings page as the demo owner (not in `WALLET_ADMIN_EMAILS`) | certificate subject / issuer / expiry and service-account e-mail shown | status badges only; «جاهزية الربط» shows the per-item state with the restriction hint |
| Throw-away test merchants after the runs | 0 | 0 |
| Dev-server log after both e2e runs | — | 4 `Error: aborted (ECONNRESET)` lines, all inside the lockout tests (request bursts that Playwright aborts); the server kept serving, every later request 200 |

Not verified in the browser by hand: the kiosk dialogs' focus behaviour (covered by the kiosk e2e tests, which pass, and
by the shared `useDialog` hook the landing overlays already use) and the feedback failure path (no way to force a failed
POST from the pane; the code path is a plain `!r?.ok` branch). Before / after screenshots were not added to `compare/`:
the visible changes of this round are one hint line, two dialog roles and copy.

## 6. Still open, with owners

**Fix next (a job of its own each, not a pass):**
- **Customers list in SQL** (`src/components/customers/query.ts`, `segments.ts`): still loads every customer with cards
  and feedback and filters, counts the pills and pages in JS (300–800 ms and 10–15 MB per view at 5,000 customers). The
  interim win noted in AUDIT-R7 — apply the pill / drawer rules through `segmentWhere` as a SQL pre-filter before
  `segmentRows` — is still the cheapest first step; the full version has to keep the pill counts equal to the rows shown.
- **One Riyadh-clock module.** `riyadhClock` / `riyadhParts`, `riyadhDayStart` ×2, `sameRiyadhDate` / `sameRiyadhDay`,
  `isoDay` / `riyadhDateKey` live in `cardModel`, `scanner`, `pushRules` and `hijri` and agree today; the same for the
  stamp plural (now four, all correct) and `maskPhone` ×2 with different output under one name. A `src/lib/riyadh.ts` +
  one plural helper, with the round 8 unit test extended, is the safe way to do it.
- **Birthday parsing disagrees between the filter pill and the auto-push** (`segments.parseBirthday` accepts 31/02 and
  maps 29/02 to 1 March; `pushRules.parseBirthday` validates per month and uses 28/02). Pick one and share it.
- **Tests that still do not exist:** unit tests for `applyScan` across the 8 types (happy hours, `maxPerDay`,
  milestones), `passView`, `stampLife`, `undoSnapshot`, `hijriToDate`, `digits`, `phone`, `permissions`,
  `limits.gateCardConfig`, `validateConfig`, `configFromRow` legacy migration, and a `matchRule` ↔ `segmentWhere`
  equivalence check for every rule that claims `exact: true`. The round 8 harness (`npm run test:unit`) is the place.
- **Scheduler, smaller:** (f) trigger scan runs a `contains` LIKE over every merchant's automations every minute (gate to
  the catch-up window); `Customer` paging by id under the `(merchantId, phone)` index sorts per page
  (`@@index([merchantId, id])` when it grows); `ScannerApp.loadRecent` fails silently (a small «تعذّر تحميل آخر
  العمليات» would help); `Recent.tsx` shows operation times in the device's zone while every rule is Riyadh.
- **Security, low:** the scanner lookup still tells a manager whether a serial exists at another business (kept: the
  «هذه البطاقة لمتجر آخر» banner is useful at the counter; the cross-tenant query answers only "exists"); the manager
  e-mail uniqueness message reveals that an address is in use at another tenant (`@@unique([merchantId, email])` would
  need merchant disambiguation at scanner login); the Apple log endpoint accepts rows for any serial (protocol-mandated,
  rate limited); sign-up still answers 409 for a registered e-mail (UX trade-off, 20/h per address).
- **Images over 450 K are still dropped silently** on save (the builder relies on that contract); a 400 with a message
  would be clearer.
- **`npm audit`:** 4 high advisories through the Prisma CLI's own dependencies (build-time only); the fix is Prisma 7, a
  breaking upgrade that also wants `prisma.config.ts` instead of `package.json#prisma`. Moving `prisma` to
  `devDependencies` would make `npm audit --omit=dev` clean but `prisma migrate deploy` on the server then needs the
  CLI installed another way.
- **Dev cache:** `app/.next` is 2.1 GB; delete it when the server is stopped (`restart-dev.cmd` recreates it).

**Owner decisions:** ~~`git init`~~ — done right after this round: the folder is now the repository https://github.com/abc7pq/Silah
(public, branch `main`, first commit = the state described here; `docs/reference/screens/` is excluded from the public repo); the checked-in `.env` carries the placeholder `AUTH_SECRET` (production refuses to start with it, by design);
`choosePlan` lets any owner pick any plan without payment; the Arabic brand name of the primary colour stays
«أزرق الخليج» while the English docs now say "Gulf teal" consistently — rename one or the other; contact details and
real prices are still the owner's to supply.
