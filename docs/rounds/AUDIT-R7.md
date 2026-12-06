# Audit R7: second "evaluate, critique, reflect, improve" pass (2026-12-06, afternoon)

Companion to `REVIEW-2026-12-06.md` (the morning pass) and `REVIEW-R6.md` (the round 6 review). This pass ran while
another session was executing the round 6 list in the same folder, so it was deliberately aimed at what that work
could not see about itself: does the new atomic-balance code hold under real concurrency, what did three independent
read-only audits (tenant isolation, input robustness, query performance) still find, and which of those findings
could be fixed without touching the files that session was editing.

## 1. Evaluation

Baseline when this pass started (all against the shared dev server):

| Check | Result |
| --- | --- |
| `tsc --noEmit` | 2 errors, both in `src/app/api/auth/signup/route.ts`, mid-edit by the parallel session (missing imports) |
| `eslint .` | 2 errors + 2 warnings, same cause (`Actions` undefined in a component being edited) |
| Engine test | 58 / 58 |
| Desktop e2e | 64 passed, 2 skipped (the suite grew from 24 to 66 since the morning) |

Three audits ran in parallel (read-only, each over the whole `src/`):

| Audit | Findings | Already fixed by the parallel session while the audit ran | Fixed in this pass | Left open (below) |
| --- | --- | --- | --- | --- |
| Tenant isolation: every route handler and server action | 9 (1 high, 3 medium, 5 low) | #1 join-by-phone PII, #5 automation card lookup | #2 forwarded-host origin | #3, #4, #6, #7, #8, #9 |
| Input validation and robustness | ~40 (2 high, ~12 medium) | promotion dates, campaign paging, adjust field check, `jsonBody` adoption in auth routes | 2 high (unbounded loops), 5 unguarded `JSON.parse`, review-link scheme | card JSON schema, upload MIME/size, CSV import transaction, body-size limit |
| Query and render performance | 22 (6 high) | scheduler rule-evaluation query (in progress in `scheduler.ts`) | dashboard weekly summary (3 SQL counts instead of every customer), join page triple query | dashboard stats, customers list, scheduler loops, `LiveRefresh` |

**Verdict.** The round 6 "must" list is genuinely in the code: optimistic concurrency with `CustomerCard.version`,
separate referral codes, kiosk restrictions enforced server-side, trial self-extension gone, atomic login
reservation, session versioning, password reset, per-recipient scheduled pushes, FK indexes, lint at zero. The three
audits found no cross-tenant read or write in any dashboard or scanner handler. What they did find clusters in the
same places the round 6 reflection predicted: public endpoints and stored JSON trusted a little too much, and
"works for one user at a time" assumptions in the dashboard's data loading rather than in its writes.

## 2. Critique (what was still wrong, by severity)

1. **Two loops that could freeze the process (high).** `bonusUpdate` in `src/lib/scanner.ts` and the accrue step in
   `src/lib/automations.ts` converted a stamp amount into completed rewards with a `while (stamps >= total)` loop. The
   amount came from card settings (`welcomeStamps`, `referral.newcomer`) or an automation step (`amount`), neither
   bounded. A stored `1e15`, or `"1e400"` (Infinity) in a webhook-triggered automation, would never finish, and one
   request would stall every tenant on the single Node process.
2. **Request-controlled origin in shared artefacts (medium).** `origin()` in `src/lib/origin.ts` trusted
   `x-forwarded-host` and `x-forwarded-proto` from any request. That origin goes into the Google Wallet class of a card
   (homepage and callback URL for every holder) and into `webServiceURL` of every `.pkpass`, so without
   `NEXT_PUBLIC_APP_URL` a customer could repoint them for everyone.
3. **No test for the thing round 6 fixed (high, process).** The round 6 review wrote "nothing caught it because every
   test is sequential". The fix landed with a double-tap test (same `requestId`), but nothing fired distinct parallel
   operations at one card. A regression here is silent money loss.
4. **Five settings pages crashed on bad JSON (medium).** `JSON.parse(m.settings || "{}")` with no guard on
   cards/settings, notifications, personal, RFM and services: one corrupted settings value and the merchant cannot
   open settings to fix it.
5. **Dashboard home loaded every customer twice (high, performance).** `weeklySummary` called `segmentRows` with no
   rules, which loads every customer with all cards and feedback plus every stamp transaction, only to count three
   rule sets. `dashboardStats` in the same render loads every customer card again, and every transaction in two
   periods. The join page ran its card query three times per visit (metadata, viewport, page).
6. **Dead security code (low).** `rateLimit.ts` still exported a per-account lockout (`LOCKOUT`, `recordFailure`,
   `lockStatus`, ...) that nothing called since the atomic `reserveLogin` guard replaced it. Two lockouts in one file
   invites the wrong one being wired next time.
7. **Review link without a scheme check (low).** `cfg.info.reviewLink` was rendered as an `href` as stored; every
   other stored link in the customer pages checks `https?://` first.

## 3. Pause and reflect

- **The pattern from round 6 held again: fix the data path, not the screen.** The join endpoint was hardened
  against reading other people's cards, but the welcome-bonus amount it reads from card settings was still
  unbounded. Validation at the one place a value enters (the builder save) is not enough when the same JSON can be
  imported, seeded or edited by hand; the consumer has to be safe too. The O(1) arithmetic replaces the loop so there
  is no "large amount" case left to bound, and the cap is a second line.
- **Concurrency tests are cheap and found a non-bug worth knowing.** The first run of the new mixed burst returned
  eleven empty 500s. The cause was not the app: the parallel session saved a broken edit mid-run and the dev server
  recompiled between requests. Against a production build the same bursts (20 and 40 operations) returned 200 for
  every request with the balance exactly matching the log. Lesson recorded in the README: run the suite against the
  side build (`E2E_BASE_URL`) when another session owns the dev server.
- **Two sessions auditing the same code converge fast.** Several findings of the three audits were fixed by the
  parallel session within minutes of being reported here (join PII, promotion dates, paging, `jsonBody`). That is
  good for the product and a reason to keep this pass to files that session had not touched for over an hour,
  checking modification times before every edit. No edit of this pass collided.
- **Measure before claiming a performance win.** The aggregate rewrite looked obviously better and was initially much worse on SQLite; the benchmark and the per-query profile, not the design, decided the final shape. Both scripts stay in `tests/perf/` for the next change.
- **One shared SQLite file is the real bottleneck of this way of working.** During this pass the dev server, another session's Playwright run and a benchmark seed all wrote to `prisma/dev.db`; a writer that died mid-transaction left a hot journal and every query from every session failed with Prisma P1008 for over 20 minutes. Verification moved to a copy of the file (`DATABASE_URL=file:…/dev.db`), which is how the perf scripts should be run from now on.
- **What matters most for a real merchant is unchanged from round 6:** exact balances under a lunch rush (now
  tested), nobody able to lock them out or freeze the server (loops fixed), and a dashboard that stays fast as
  customers grow (started: weekly summary; the rest is listed below with the exact queries).

## 4. Changes in this pass

| Change | Files |
| --- | --- |
| **Concurrency e2e test**: 10 parallel adds (exactly 10 stamps, one reward, `version` 10, no `CARD_BUSY`), 6 parallel redeems of one reward (exactly one succeeds, the rest refused by the business rule), and a 20-operation mixed burst with the invariant stamps + 10·(available + redeemed) = stamps written. Non-JSON replies are reported with their status. | `tests/e2e/concurrency.spec.ts` (new) |
| **Bonus loops → arithmetic + cap**: `bonusUpdate` computes completed rewards with a division and caps a grant at `BONUS_MAX` (1000); the automation accrue step does the same with a 1,000,000 cap. | `src/lib/scanner.ts`, `src/lib/automations.ts` |
| **Forwarded host only behind a declared proxy**: `origin()` honours `x-forwarded-host` / `x-forwarded-proto` only when `TRUSTED_PROXY_HOPS` is set (the same switch the rate limiter uses); otherwise the request `Host`. `NEXT_PUBLIC_APP_URL` still wins when set. | `src/lib/origin.ts` |
| **Safe JSON for stored objects**: new `jsonObject()` helper; the five settings pages use it (notifications keeps its defaults by spreading). | `src/lib/jsonObject.ts` (new), `src/app/dashboard/cards/settings/page.tsx`, `src/app/dashboard/settings/{notifications,personal,rfm,services}/page.tsx` |
| **dashboardStats in aggregates** (continuation, approved by the user): every number of the dashboard home comes from counts, sums and GROUP BY (Prisma, plus six small raw SQLite queries for the Riyadh time buckets, the referred/new revenue split, top spenders, RFM segments as one CASE, and ages from the `extra` JSON via `json_extract`) instead of loading every transaction of the period twice and every customer card with its customer. `tests/perf/compare-stats.ts` proves the output identical to the legacy copy for every merchant / period / card filter (0 mismatches over 42 cases, one merchant holding 100,000 transactions; tied entries of the two top-5 lists excepted, whose order was arbitrary before and is now fixed). **The first version of this rewrite was 5–14× slower than the legacy loader** on `tests/perf/bench-stats.ts` (5,000 customers, 100,000 transactions: 21.5 s vs 1.6 s for 12 months). Profiling every query showed one nested Prisma relation filter (`customer.count` over `cards.some.transactions.some`) taking 23 s, and eight separate aggregate scans of the same transactions. The final version makes ONE grouped pass per period (bucket × isNew × referred × kind × staff × visit) and counts distinct visitors with a plain `COUNT(DISTINCT)`: 12 months 0.60 s vs 1.68 s legacy, today 0.16 s vs 0.74 s, 7 days 0.18 s vs 0.14 s, 4 weeks 0.28 s vs 0.18 s (short ranges pay the fixed cost of ~30 small queries; long ranges and large merchants win, and the server no longer holds every transaction row in memory). Raw SUM columns are CAST to REAL because Prisma types a raw result column from its first row. | `src/components/dashboard/stats.ts`, `tests/perf/legacy-stats.ts`, `tests/perf/compare-stats.ts`, `tests/perf/bench-stats.ts` |
| **Customers list**: saved-filter rules parsed once per request instead of once per customer row. The SQL rewrite of the list itself is NOT done (see §6). | `src/components/customers/query.ts` |
| **Weekly summary in SQL**: the three insight counts use `countSegment` (SQL counts for these rules) instead of loading every customer; stamp cards are selected with only the columns `configFromRow` needs. | `src/components/dashboard/weekly.ts` |
| **Join page: one query per request** (`React.cache` around `load`). | `src/app/join/[slug]/page.tsx` |
| **Review link scheme check** (`https?://` like the other stored links). | `src/app/app/[serial]/page.tsx` |
| **Dead lockout helpers removed** from the rate limiter (39 lines); the two message helpers keep their own constants with a note that they must match `LOGIN_GUARD`. | `src/lib/rateLimit.ts` |
| Test fix | the S4 staff-report test builds a second request context; it now follows `E2E_BASE_URL` instead of port 3000. | `tests/e2e/scanner-r6.spec.ts` |
| Docs | README: proxy trust rule, bonus cap, `E2E_BASE_URL`, the concurrency test. GAPS: dashboard data loading row. This file. | `app/README.md`, `GAPS.md`, `AUDIT-R7.md` |

## 5. Verification

Final numbers (production side build on port 3100, 16:00 build):

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean apart from the parallel session's in-progress `signup/route.ts` |
| `eslint` on every file changed here | 0 problems |
| Engine test | 58 / 58 |
| Burst probe (20 and 40 mixed parallel operations on one card) | every reply 200, balances exact, 0 server errors |
| Desktop e2e against port 3100 | 69 passed, 2 skipped, 6 failed: 3 are production-mode gates (`/api/scheduler/tick` answers 404 without its secret; loopback push endpoints are accepted only outside production), 1 was a test that hard-wired port 3000 (fixed: it follows `E2E_BASE_URL`, passes), 1 is a phone-spelling test the parallel session wrote two minutes after the build for work still in progress, 1 (join with someone else's phone) passed on re-run |
| Settings pages with corrupt `Merchant.settings` | all five answer 200 (merchant created and removed for the check) |
| Dashboard home, five settings pages, join page on the build | 200, home in 74 ms with «ملخص الأسبوع» present |

The method:

- `tsc --noEmit` and `eslint` on every changed file: clean (the only remaining `tsc` errors are the parallel
  session's in-progress `signup/route.ts`).
- Engine test: 58 / 58.
- Production side build (`NEXT_DIST_DIR=.next-perf`) started on port 3100 with a throw-away `AUTH_SECRET`; the mixed
  burst probe: 20 operations in 308 ms and 40 operations, every reply 200, balances exact, no server errors.
- Desktop e2e suite against port 3100 via `E2E_BASE_URL` (the port-3000 dev server was stuck on a stale compile error
  from the parallel session's instrumentation import and cannot be restarted from here).
- Throw-away merchants created by the probe were deleted (`burst-*@silah.test`).

## 6. Still open, with owners

**Fix next (not done here because the parallel session is in those files, or the change is larger than a pass):**
- `dashboardStats` (`src/components/dashboard/stats.ts`): replace the two `findMany` of every transaction in the
  period with `groupBy`/`aggregate` per kind and per manager, and the full customer-card load with counts
  (`groupBy` on `installedVia`, `pushOptIn`, referral). The hourly chart needs a per-hour `groupBy` or a raw query.
- Customers list (`src/components/customers/query.ts`): still loads every customer row (`segmentRows`) and filters, counts the pills and pages in JS. A SQL version means re-expressing the segment engine's per-customer semantics (sums across a customer's cards, RFM from visits and last visit, search over name / e-mail / phone / serial, Arabic collation sort) in `segmentWhere`, and keeping the pill counts equal to the rows shown when a pill is clicked. That is a job of its own, not a pass; the export and bulk actions share the same rows.
- Scheduler (`src/lib/scheduler.ts`): bound the stamp-pass refresh per tick, `createMany` for jobs, and
  `pushRules.ts` feedback × cards loop (index feedback by customer first).
- `LiveRefresh` (customer card) refreshes every 8 s with about 5 queries; use a longer interval or a lightweight
  "changed since" endpoint.
- Card JSON (`src/lib/cardApi.ts`): a schema for `design` / `settings` / `info` (numbers bounded, strings and arrays
  capped, images MIME-checked); today non-string `info.msgStamp` crashes `configFromRow` for that card everywhere.
- CSV import in one transaction with a `serverActions.bodySizeLimit` that matches the 2 MB client limit.
- Wallet admin preflight (`/api/wallet/admin`): platform-wide report readable by any merchant, live mode unthrottled,
  and the origin probe fetches a request-controlled host when `NEXT_PUBLIC_APP_URL` is unset.
- Low: `codeProblem` reveals whether a serial exists at another merchant; the manager e-mail uniqueness message
  reveals cross-tenant staff addresses; anonymous feedback by raw card id runs the merchant's automations.

**Owner decisions (unchanged):** `git init`; `choosePlan` lets any owner pick any plan without payment (intended
until billing exists, but it makes every plan gate advisory); the checked-in `.env` still carries the placeholder
`AUTH_SECRET`, so `npm start` needs a real one.
