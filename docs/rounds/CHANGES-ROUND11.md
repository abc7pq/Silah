# Round 11: whole-project review — evaluation, critique, fixes (2026-12-07)

Companion to `CHANGES-ROUND10.md`. The owner asked to evaluate and critique everything in the project, reflect, then
improve it. Method: the production server, database advisors, live pages (desktop and 375 px), the toolchain, and two
independent read-only code reviews run in parallel: one for security (every API route and server action), one for the
business logic after the move from SQLite to Postgres (races SQLite's single writer used to hide). Every finding below
was read back in the code before it was fixed or recorded.

## 1. Evaluation

| Area | Result |
| --- | --- |
| Production | `silah`, `caddy`, `fail2ban`, backup timer active; 0 restarts since the last deploy; 0 app warnings in 24 h; disk 27 %, RAM 0.7 / 3.8 GB; no pending OS updates; TLS valid |
| 5xx in Caddy's log (24 h) | 47: 43 from the old in-place build (17:36 UTC, round 9) + 4 bots that opened WebSockets on the bare IP and hung up (23:33 UTC). None from the app |
| Journal noise | «Server Reference ID did not match» — bots probing for the React2Shell server-action exploit with `Next-Action: x`; Next refuses them. Harmless |
| Backups | 03:00 UTC dump `silah-2026-12-07.sql.gz` written; the PC's 10:00 copy fetched it and checked its SHA-256 |
| Supabase advisors | security: only "RLS on, no policy" (intentional, round 9); performance: 4 indexes not used yet (tables nearly empty) |
| Pages | home 46 KB gzip, join 9 KB; TTFB ~0.4 s from Riyadh; HSTS, CSP `frame-ancestors`, nosniff, DENY, Referrer-Policy, Permissions-Policy present; 0 console errors |
| Toolchain | `tsc` clean, `eslint .` clean; `npm outdated`: Prisma 7 (major, its own round), small Tailwind / fflate / html5-qrcode patches |

## 2. Critique — what was wrong, by severity

| # | Severity | Finding | Done |
| --- | --- | --- | --- |
| 1 | **High** | **A merchant's Google Tag Manager container ran its own JavaScript on silah.win.** GTM "Custom HTML" tags are arbitrary JS; the join page shares the origin with `/dashboard` and `/scanner`, so a container could act as any signed-in visitor (another merchant, a manager): export customers, add a scanner login. | GTM support removed (`lib/analytics.ts`, `Analytics.tsx`, builder field). Stored ids stay in settings but are never loaded. GA4 / Meta / TikTok load fixed vendor scripts |
| 2 | **High (dev PC)** | **The PC's `npm run dev` ran a second scheduler against production**, with *different* VAPID keys — and a 401/403 from a push service deleted the subscription. One send from the PC could have wiped real customers' notification subscriptions. (It ran for 2 minutes this round during a preview: 0 jobs, nothing sent.) | `SCHEDULER_DISABLED=1` in this PC's `.env.local`; 401/403 now count as ordinary failures (removed after 5 in a row), only 404/410 mean "gone" |
| 3 | Medium | Card serials (~40 bits) are the cards' bearer key; wrong guesses were free and the details page shows phone / e-mail / birthday | `lib/serialGuard.ts`: every public lookup by serial counts misses per address; 40 misses in 15 min → "not found" for that address, existing serials included |
| 4 | Medium | Per-address limits keyed IPv6 clients by full /128 (a /64 = 2^64 fresh keys) | `clientIp` keys IPv6 by /64 (`ipv6Prefix64`, checked offline with 7 address forms) |
| 5 | Medium | An automation accrue/redeem that lost a race logged "fail" **and continued**: the next node could push «أضفنا لبطاقتك هدية» for a gift that was never added. Stamp accrual also ignored `autoRedeem` | The step re-reads and retries like the scanner (`WRITE_TRIES`); if it never writes, the path ends. Stamp accrual honours `autoRedeem` |
| 6 | Medium | Card writes used Prisma's 2 s pool wait on a 5-connection pool shared with a ~27-query dashboard → a tap could 500 under load | `maxWait 5 s / timeout 10 s`; P2024 / P2028 become «أعد المحاولة» (CardBusyError — safe, the requestId makes a retry idempotent) |
| 7 | Low-Med | `/api/pass/{serial}/push` and `/subscribe` wrote `extra` from the copy read at request start → could erase a scan's undo info or the Google callback's keys | Both use `patchCardExtra()` (guarded read-modify-write) |
| 8 | Low | Activating a card wiped test balances without bumping `version` → a scan read before the wipe could write its stale balance onto the live card | `version: { increment: 1 }` in the wipe |
| 9 | Low | Money and points not rounded: three 33.33 purchases at 5 % = 4.9995, shown as 5.00, redeeming 5 refused | Every balance / points / totalSpend result rounded to 2 decimals; comparisons use the rounded value |
| 10 | Low | Daily limit: the tap counted referral payouts, the card screen did not → refused tap on a card that showed no limit | The route uses `stampsToday()` / the same referral exclusion |
| 11 | Low | Double click on «إصدار بطاقة» or a duplicate manager e-mail → unhandled P2002 → 500 | Caught: the card counts as already issued / the e-mail clash message. Card + «issue» row now commit together |
| 12 | Low | CSRF exemption covered all of `/api/wallet/*`, including `/api/wallet/admin` (dashboard session) | Narrowed to `/api/wallet/(apple\|google)/` |
| 13 | Low (visual) | Brand v2's colour swap wrote `rgba(14, 59, 67,.2)` *with spaces* inside 13 Tailwind arbitrary classes in 9 files; Tailwind splits on spaces, so those shadows / glows silently vanished (landing phone mock-ups, wallet pass previews, scanner, builder) | Fixed, plus an ESLint rule (`no-restricted-syntax`) that fails on a space inside an arbitrary value — proven on a probe file |
| 14 | Low (UX) | On a phone the first screen showed the free-card offer twice (top promo bar + floating bar over the hero's buttons) | The floating bar waits until the promo bar has scrolled away |

## 3. Reflection

- **The serious problems were at the seams, not in the core.** The rule engine, version-guarded writes, scheduler claims
  and webhook signatures held up under a hostile read. What failed were places where two *contexts* meet: a merchant's
  tag container meeting the platform's origin; a developer PC meeting the production database; a colour swap meeting
  Tailwind's tokenizer; SQLite assumptions meeting Postgres. Round 9 moved the database and rounds 4–6 added wallets —
  each move created a seam nobody re-reviewed from the other side.
- **"Everything connected" has a cost.** The owner asked for local, GitHub and VPS on one database and one issuer. That
  is convenient, and it is exactly how finding #2 happened. The development database stays the most valuable missing
  piece: with it, the PC can run the scheduler, the e2e suite and real pushes without any of these guards mattering.
- **Lint rules beat memory.** The spaced-rgba bug survived a brand round with screenshots because a missing shadow does
  not look broken. A rule that fails the build is the only fix that stays fixed.

## 4. Not done / recorded

- **Automation idempotency on a re-run:** a job re-run after a crash or an expired lease would create a new run and could
  accrue twice. Needs a requestId keyed on the job (not the run). Rare now that the VPS is the only scheduler.
- **`maxCards` / plan limits can be exceeded by one** under two simultaneous requests (count then insert, no row lock).
- **Global in-process `card-write` lock** serializes all card writes in the process (~25 writes/s ceiling). Fine at
  current scale; drop it once concurrency tests on Postgres show the version guard alone is enough.
- **Security, low:** sign-up answers 409 for a registered e-mail (enumeration); manager e-mails are unique across all
  merchants (one merchant can learn another's staff address); typing a customer's phone on the join page restores a
  removed card; logout clears the cookie but the stateless token stays valid for 30 days unless the password changes;
  `WALLET_ADMIN_EMAILS` trusts an unverified sign-up e-mail (unset today). `choosePlan` switches plans without payment
  (no billing yet — by design until checkout exists).
- **Prisma 7** (also clears the 4 high `npm audit` advisories in the CLI chain), a **development database**, **alerting**
  (owner chose to skip for now), **Apple certificate**, **Google publishing review** (pending).

## 5. Verification

| Check | Result |
| --- | --- |
| `npx tsc --noEmit`, `npx eslint .` (PC) | clean; the new lint rule fails a probe file with both spaced forms and passes the fixed code |
| IPv6 keying (offline, `tsx`) | 7 address forms → expected /64; two addresses in one /64 → one key; IPv4 and `::ffff:` unchanged |
| Landing at 375 px (PC dev server, 2 min) | the floating bar hides while the promo bar is on screen and appears after; its shadow computes to `rgba(14,59,67,.4) 0 12px 30px` |
| Deploy (`/opt/silah/deploy.sh`, 6b5fbe9) | build passed (60 static pages), no migrations, swap + restart, local 200 |
| `npm run test:unit` (server) | all 4 files passed: engine 58, round6d 27, round8-model 51, round8-scheduler 37 |
| Desktop e2e (server, :3101, Playwright Chromium) | **77 passed, 3 failed, 6 not run** (7.8 min). `analytics-consent`: one assertion still expected «Google Tag Manager» in the banner → updated (re-ask now shown with TikTok; a stored GTM id must not appear) → **4 / 4 passed**. `customer-phone` and `scanner-owner` need the demo seed (an active `demo-stamp` customer card, the demo cashier login), which was removed from production after round 9 — environment, not code; the 6 not run are the serial follow-ons of these files |
| Live after deploy | `/`, `/join/demo-stamp`, `/login` 200; unknown serial → 404 on the page and the version API; cross-site POST to `/api/wallet/admin` → 403; Google callback still exempt (405 to GET); fixed shadow classes served; 0 warnings in the journal |
| Leftovers | 0 `@silah.test` merchants; production still 1 merchant, 1 customer card; `.next-review` and `/tmp/wallet-dev.env` removed |

**Suite made self-contained (same day):** `customer-phone.spec.ts` now signs up a throw-away owner and builds the seed's
coffee stamp card (same template and join-form fields) plus one customer card; `scanner-owner.spec.ts` makes its
"other merchant" and cashier the same way. The first re-run exposed a mixed-case test tag (`otherA`): sign-up stores
e-mails lower-cased, so the lookup and the cleanup missed the row and one test merchant was left behind (swept by its
exact address). `uniqueEmail()` now lower-cases every tag.

| Final run | Result |
| --- | --- |
| Full desktop e2e on the server (7da687b) | **84 passed, 0 failed, 2 skipped** (phone-only), 7.4 min |
| Afterwards | 0 `@silah.test` merchants; production 1 merchant / 1 customer card; `:3101` stopped, `.next-review` and `/tmp/wallet-dev.env` removed |
