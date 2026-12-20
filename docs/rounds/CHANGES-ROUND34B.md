# Round 34b: the quick group of the external QA report (2026-12-20)

Owner: «ابيك تبدأ بس ابيك تشوف هذا التقرير» + an external QA report of 2026-12-20 (13 findings SIL-01…SIL-13 and a test
footprint left in production). The report was verified first (`docs/REVIEW-2026-12-20-QA.md`, Arabic: a verdict per
finding, a 6-agent Workflow on the code and one read-only database query), then this round took the confirmed items
that need no owner decision. The two decisions (SIL-02 prepaid «بانتظار الشراء», SIL-10 demo joins) and the footprint
clean-up are listed in that file §2–§3 and wait for the owner. No migration.

## 1. What was fixed

| QA # | Fix | Files |
| --- | --- | --- |
| SIL-05 (**confirmed live**) | Four redirects were built from `req.url`, whose origin behind the proxy is the listen address: the merchant logout answered `Location: https://localhost:3000/login` (the browser then shows «can't connect»), and the scanner logout and the Apple / Google `wallet_error` fallbacks had the same bug. All four now use `origin()` (`NEXT_PUBLIC_APP_URL`, else the forwarded host), the helper every other redirect already used | `app/src/app/api/auth/logout/route.ts`, `app/src/app/api/scanner/logout/route.ts`, `app/src/app/api/pass/[serial]/apple/route.ts`, `…/google/route.ts` |
| SIL-08 | «اعرض التقارير الآن» (`?full=1`, the short home of a merchant under 10 visits) was lost by every period chip and by the custom range: the period bar rebuilt the URL without it and the gate came back. `PeriodBar` now gets `full` and keeps `&full=1` on every link and on the custom push | `app/src/components/dashboard/PeriodBar.tsx`, `app/src/app/dashboard/page.tsx` |
| SIL-06 | The builder's «تفعيل» validated the bare config, while the server (`POST …/status`) and the card list validate with the merchant's name standing in for an empty card-level «اسم النشاط»: a card the list could activate was refused in the builder with «لا يمكن تفعيل البطاقة قبل إكمال الحقول المطلوبة» and no visible missing field. The builder now applies the same fallback, and the «اسم النشاط» section says «إن تركته فارغًا يظهر اسم نشاطك «…» على البطاقة» while the field is empty | `app/src/components/dash/CardBuilder.tsx`, `app/src/components/builder/StepInfo.tsx` |
| SIL-09 | Five gift templates baked a fixed amount into the strip line and the join headline («رصيد هدية 500 ر.س», «قدّم لمن تحب هدية: رصيد هدية 500 ر.س من …», honey 300, furniture 1000, camping 500), while the real balance is whatever the merchant loads: a 50-riyal gift was shown under a «500 ر.س» headline. The texts now name no amount (`GIFT_DETAILS`: «بطاقة هدية من {brandName}: يُخصم رصيدها من مشترياتك حتى ينتهي.»; the SA entries' `desc` / `reward` rewritten); the default `giftBalance` of each template is unchanged. The showcase `demo-gift` row in production is not a template and was not touched | `app/src/config/templates.ts`, `app/src/config/industries-sa.ts` |
| SIL-03 | A referral link opened on the device that holds the inviter's card promised «دعاك … ستحصل على …», while the issue route silently drops the referrer in that case (no self-referral; QA 2026-12-08 R6). The join page now reads the device cookie and shows «رابط الدعوة هذا لبطاقتك أنت: لا تُحتسب الإحالة من الجوال نفسه، وتُحتسب عندما يفتح صديقك الرابط من جواله.» instead of the promise. The rule itself is unchanged (by design) | `app/src/app/join/[slug]/page.tsx` |
| SIL-04 | The dashboard tiles count **per card** («زيارات العملاء الجدد» = first visit on a card; a customer with two cards is new on each once) while their hints said «للعميل». Hints rewritten to say so. The three visit predicates (dashboard SQL, short-home / weekly Prisma query, rules engine) are now one: `VISIT_KINDS` + `VISIT_TX_WHERE()` in `pushRules.ts`, used by `weekly.ts` (which did not count a gift / coupon redeem with a purchase as a visit, hence the QA's 6 vs 7) and `stats.ts` | `app/src/components/dashboard/DashBody.tsx`, `app/src/lib/pushRules.ts`, `app/src/components/dashboard/weekly.ts`, `stats.ts` |
| footprint | `npm run showcase:check` also prints the showcase merchant's customers, customer cards and the cards joined in the last 7 days (read-only, never an error): «جرّبها» visitors become real customers of the showcase and were invisible until the QA pointed at them | `app/scripts/showcase-check.ts` |

## 2. Not done (owner decisions or later rounds; `docs/REVIEW-2026-12-20-QA.md` §2–§4)

- **SIL-02** a prepaid (multipass) card issues the full package at self-join: owner decision; proposed «بانتظار الشراء»
  marker with round 35 M3 / round 36.
- **SIL-10** demo joins on the landing cards are unlabelled and never cleaned: owner decision (label + phone-only form +
  retention, suggested 7 days).
- **The footprint** in production (the QA merchant and its 3 customers; «Silah QA demo» and «Silah QA referral» on the
  showcase; a `demo-membership` card «A» of 2026-12-19 18:12Z of unknown origin): deletion through `/admin` with the owner
  signed in (rule 2), steps in the review §3.
- SIL-01 (device cookie), SIL-12, SIL-13: by design, no change.
- The rest of plan v2: rounds 35–38.

## 3. Verification

PC: `npx tsc --noEmit` clean, `npx eslint` clean on every changed file, `tests/unit/round34b.test.ts` 28/28 (gift
templates without amounts, one visit predicate, the builder gate equals the server's).

### 3a. Adversarial review of the diff (Workflow: 3 lenses + 1 verifier, run in parallel with server run 1)

Ten findings from the three lenses (correctness, regressions/tests, project rules/copy/docs), all **confirmed** by the
verifier (four were the same medium item seen from three lenses):

| # | Severity | Finding | Done |
| --- | --- | --- | --- |
| R34B-1 | medium | On the inviter's own device with the referral trigger «عند إصدار البطاقة», the join page showed the new «لا تُحتسب الإحالة» note **and** still previewed the newcomer bonus («هديتك عند الانضمام» + the strip), which the issue route never writes | `refPays` (= referrer, not shared-off, **not self-referral**, on issue, stamp card) now gates both; the SIL-03 e2e gained an on-issue block (no gift on the inviter's device, the gift on the friend's) |
| R34B-3 | low | The two generic gift templates kept «رصيد هدية 500 / 200 ر.س» in `settings.rewardName` / `rewardTiers[0].name` (dormant: no gift-card UI reads it today) | `rewardName` of a gift row is «رصيد هدية»; the unit loop checks `rewardName` and the tier name too (33 checks) |
| T2 | low | The SIL-05 test asserted `Location = ${BASE}/login` **and** «not localhost:3000», contradictory under the default base | second assertion dropped |
| T3 / R34B-2 | low | The owner-facing review §2 promised two pieces not built: the real name shown instead of the placeholder + a fixed reason under «تفعيل» (SIL-06), and a `selfReferral` flag in the issue response (SIL-03) | Built the persistent reason line under «تفعيل» («قبل التفعيل أكمل: …», `data-testid="activate-blocked"`); amended §2 items 3 and 5 to what shipped (the issue-route flag has no consumer; the same-customer and SMS drops stay silent by design) |
| R34B-4 | low | `CLAUDE.md` §10 and `PROJECT-STATE.md` enumerate `showcase:check`'s printout without the new counts line | both lines extended |

Checked and found correct by the reviewers: `origin()` on the :3101 server and in production; `isSameOriginRequest`
still first in both logout routes; `full` on all five period links and the custom push; the builder fallback equals the
server's and the list's exactly; `VISIT_TX_WHERE()` equals the raw-SQL clause in `stats.ts` (one kinds list, two
spellings of the redeem clause, unavoidable with `$queryRaw`); all five gift templates covered by the unit loop, default
balances intact; the SA gift `msg` / `done` / `terms` carry no amount; `showcase-check` counts are informational only.

### 3b. Server runs (copy `/opt/silah/r34b`, patch of the PC diff, :3101 with blanked secrets, deleted afterwards)

| Run | Code | Unit | Focused e2e | Full e2e (desktop) | After |
| --- | --- | --- | --- | --- | --- |
| 1 | the round before the review fixes | all 19 files green (round34b 28/28) | 28 / 0 (round34b, dashboard-polish, dashboard-new-merchant, referral-gift, round32, auth-account) | **144 passed / 0 failed** (11.4 min) | 0 `@silah.test`, showcase OK; the new line read «showcase customers: 6 · customer cards: 13 · joined in the last 7 days: 10» (the QA footprint, review §3) |
| 2 | final code (review fixes) | all 19 files green (round34b **33/33**) | **23 / 0** (round34b with the on-issue block, referral-gift, round31, round29, dashboard-new-merchant) | **140 passed / 1 failed / 3 did not run** (11.4 min): round34.spec M12 read «sending» where it expected «sent» (serial spec, so its 3 later tests did not run) | 0 `@silah.test`, showcase OK |
| 3 | final code | skipped | round34 + round34b **8 / 0**, then round34 alone **4 / 0** | not run | 0 `@silah.test`, showcase OK |
| 4 | final code + the test-only change below | skipped | round34, round34b, round28 **9 / 0** | not run | 0 `@silah.test`, showcase OK; copies, :3101, wallet keys and the /tmp scripts and logs deleted |

**The run-2 failure** is a timing flake of round 34's spec, not a round 34b regression (nothing in this round touches the
scheduler; the same spec passed in run 1 and twice in run 3). Cause: the test tick route is global, so in the full suite
another worker's tick can claim the due message («sending») a moment before this test's tick and still be sending it
when the test reads the row once. Fix (test only, `tests/e2e/round34.spec.ts`): the three terminal-status reads after a
tick (`sent`, `skipped`, `skipped`) now poll for up to 20 s with `expect.poll`.

## 4. Deployed 2026-12-20 (39bde5d, owner: «نعم، ارفع وانشر»)

`deploy.sh`: pull e5ee072 → 39bde5d, build, no pending migrations, swap, active, local http 200 in 0.12 s. Live: `/`,
`/login`, `/admin/login`, `/join/demo-stamp`, `/join/demo-gift` 200; `/dashboard` 307 → `/login`; **`POST /api/auth/logout`
→ 303 `Location: https://silah.win/login` and `/api/scanner/logout` → `https://silah.win/scanner`** (SIL-05 gone);
cross-site POST 403; `/api/health` ok, scheduler running; services active; 0 warnings; `showcase:check` OK on the live
checkout (6 customers / 13 cards before the clean-up).

## 5. Owner steps

The two decisions (SIL-02, SIL-10) and the footprint clean-up through `/admin`: `docs/REVIEW-2026-12-20-QA.md` §2–§3.
