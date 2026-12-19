# Round 32: what a first café and its customers hit (2026-12-19)

Owner: «ابدأ» on round 32 of `docs/PLAN-2026-12-REVIEW2-FIXES.md` (plan v2 of review 2, `docs/REVIEW-2026-12-19B-FLOWS.md`),
with the approved defaults for M1 (refuse, no hidden card) and M6 (refuse a decrease).

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| M2 + L5 | One source for the starting balances: the issue route and the dashboard's `issueCard` take stamps, points **and the completed-card reward** from `initialState`, which now also applies the campaign link (`utm`) itself: its welcome value replaces the card's for stamps **and points** (the points link used to add), its validity applies, a membership not granted to self-joins stays «بانتظار التفعيل» (round 27 M1 kept). Link sources match case-insensitively. The join page strip previews the same state (a filled card shows as a reward) and says «هديتك» for points too | `app/src/lib/cardModel.ts` (`initialState`), `app/src/app/api/issue/[slug]/route.ts`, `app/src/app/dashboard/customers/actions.ts`, `app/src/app/join/[slug]/page.tsx` |
| M1 | A customer the merchant added or imported without any card, joining from a device that holds none: no hidden card and no profile exposure; the answer is «رقمك مسجّل لدى المتجر. اطلب من الموظف إصدار بطاقتك.» (409, nothing created). The CSV import preselects the active card and says why | `app/src/app/api/issue/[slug]/route.ts`, `app/src/components/customers/HeaderActions.tsx` |
| M6 | Lowering a stamp card's count below what a holder already has is refused (409 `stamp_count_locked`, the message names how many customers); raising stays allowed. The builder shows the reason (round 31 M7) | `app/src/app/api/cards/[id]/route.ts` |
| M21 + L39 + L41 + L24 | Referral payouts are not visits: excluded in the dashboard stats (`txLive`, `sqlTx`), the weekly summary and its short-home gate (which also skip undone operations now), and the staff report. The weekly «انضم N عملاء جدد» counts live cards of active programs only. The staff report now counts membership / multipass renewals (`adjust` rows from scanner devices) and leaves dashboard adjustments out | `app/src/components/dashboard/stats.ts`, `app/src/components/dashboard/weekly.ts`, `app/src/app/api/managers/report/route.ts` |
| L1 + L29 | `endOfRiyadhDayAfter(from, days)`: day-based validity (expiry «مدة», campaign link days, membership days at issue and at renewal) and activation codes end at 23:59:59 Riyadh of the printed day, like a fixed date. A not-granted membership keeps `expiresAt = now` | `app/src/lib/cardModel.ts`, `app/src/lib/subscriptions.ts` |
| L4 | Per-address join limits raised to 40 per card / 10 min and 100 across cards / hour (shop Wi-Fi, carrier addresses); every request still counts (a 409 must not become a cheap «is this number registered?» probe). A `[join:limit]` line goes to the journal when a limit fires | `app/src/lib/rateLimit.ts`, `app/src/app/api/issue/[slug]/route.ts` |
| L6 | An iPhone customer with a **web card** (`installedVia = "pwa"`) gets the «تفعيل الإشعارات» bar; before, the wallet-first rule hid it on every iPhone | `app/src/app/app/[serial]/page.tsx` |
| L7 | The rating box shows the server's reason; the daily limit answer («وصلنا تقييمك، غدًا», 429 `limited`) counts as sent | `app/src/components/customer/CardClient.tsx` |
| L11 | A paused card is no longer labelled «تجريبية» with a test count: the card list shows «موقوفة مؤقتًا: لا تُصدر بطاقات جديدة», the builder pane and the «بطاقتك جاهزة» modal say the same; only `inactive` is test mode | `app/src/app/dashboard/cards/page.tsx`, `app/src/components/dash/CardBuilder.tsx`, `app/src/components/builder/Modals.tsx` |
| L22 + M18 text | Scanner hints say what the code does: a removed card is restored by the customer from the phone that held it; an expired card «لا تقبل عمليات جديدة. رصيدها يظهر في ملف العميل» (no «مدّد الصلاحية» promise; the extend action is M18, after launch). The owner's button on the expired block reads «افتح ملف العميل» | `app/src/lib/scanner.ts`, `app/src/components/scanner/CardScreen.tsx` |

## 2. Not done

- The rest of plan v2: rounds 33–38 and the after-launch list.
- L3 (join preview validity) stays after launch: the preview strip now matches the balances but still leaves the
  validity out.

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint` clean; `tests/unit/round32.test.ts` **13/13** (end-of-day helper at 14:37 and
  23:30 Riyadh; welcome 10 on a 10-card → one reward; link replaces (stamps and points), case-insensitive; «افتراضي
  البطاقة»; autoRedeem; granted membership to the end of the day; pending membership stays `now` through a link).
- New e2e `tests/e2e/round32.spec.ts`: M2/L5 (10/10 → reward, join page «هديتك 10», points 50 vs link 5), M1 (customer
  row without a card → 409 with the text, 0 cards), M6 (6 → 409 `stamp_count_locked`, 9 and 12 → 200, 8 → 409),
  M21/L39 (referral first visit: 3 stamp rows, weekly visit count 1, through `tests/e2e/visits-probe.ts`), L1 (30-day
  card ends at 23:59:59 Riyadh), L4 (20 joins from one forwarded address all 200), L6 (iPhone UA + web card → the bar),
  L11 (paused note, no test count), L22 (lookup hint for a removed card).
- Adversarial review of the diff (3 reviewers + a verifier) before the server run: confirmed a blocker in the new M1 test
  (it read the response after disposing its request context), a real gap in M1 (a customer whose only program the
  merchant deleted, or whose first join broke between the two writes, would be refused forever from their own phone:
  now a profile the join form created and that holds no card is a fresh self-join whose typed details replace the stored
  ones; the refusal stays for profiles the merchant created from the dashboard or a CSV), the M1 wording («اطلب من
  المتجر», only the owner can issue), three more pickers labelling a paused card «تجريبية» (import, add customer, bulk
  issue, customer profile: now «موقوفة مؤقتًا» and not selectable), the M6 plural (project `arCount`), the weekly «انضم N»
  predicate (now exactly the dashboard's), and the preview strip not wrapping the referral gift. Refuted: the L6 scenario
  (the join form has no wallet switch) and the referral exclusion being too wide (it is what the review asked).
- Server, first run (copy `/opt/silah/r32`): unit **16/16 files**; focused 20 passed / 2 failed (the M1 test's dispose
  bug; a timing assertion in `scanner-counter` «< 5500 ms, got 6168» that passed in the full run); full **129 passed /
  1 failed (that M1 test) / 2 skipped / 5 did not run** (serial mode after it). `showcase:check` OK.
- Server, second run (copy `/opt/silah/r32b`, with the review fixes): unit **16/16 files**; full **123 passed / 2 failed
  / 2 skipped / 10 did not run**. Both failures were tests, not fixes: the new M1 test expected the typed name, but the
  default join form has no name field (the profile name becomes «عميل»); round 29's paused-card test selected an option
  the picker now disables. Both tests updated. Then `round29.spec.ts` + `round30.spec.ts` **12/12 twice** and
  `round32.spec.ts` **7/7 twice**; 0 `@silah.test` merchants left; `showcase:check` OK; copies and temp files deleted.
  (`scanner-counter`'s continuous-scan timing assertion flaked once in a focused phase under load, «< 5500 ms, got
  6168–7070»; it passed in both full runs.)
- **Deployed 2026-12-19** (cc098ae, owner: «ارفع و انشر»). Live: `/`, `/login`, `/admin/login`, `/join/demo-stamp`,
  `/join/demo-coupon`, `/scanner` 200; `/dashboard` 307; cross-site POST 403; `/api/health` ok; 0 warnings;
  `showcase:check` on the live checkout: showcase OK.
