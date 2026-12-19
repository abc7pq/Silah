# Round 29: the small items of the flow review (2026-12-19)

Owner: «نبدا بالصغيرة بعدين نرجع لذي» = the copy and small items of `docs/REVIEW-2026-12-19-FLOWS.md` (L1, L9, L11,
L12, L14, L16) first, the larger group (M2, M6, M7, L2, L5, L7, L8) after.

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| L1 | Adding a customer (or issuing from the list) on a **paused** card issues nothing and says «موقوفة مؤقتًا. أعد تفعيلها…». Before, it was treated as a test card («فعّلها» / a test-marked card that is never wiped) | `app/src/app/dashboard/customers/actions.ts` (`issueCard`) |
| L9 | A promotion push that comes due while the account is locked or suspended **waits** (back in an hour, no attempt used) while it is within 2 days of its time, like a scheduled message. Before, it was marked done and lost | `app/src/lib/scheduler.ts` (`Postpone`, `runJob`, `runDueJobs`) |
| L11 | A customer's share link (`?ref=`) on a card with «التثبيت عبر رابط مشارك» off shows the refusal before the form, with no «دعاك فلان» and no welcome gift. Before, the form was filled and then refused | `app/src/app/join/[slug]/page.tsx` |
| L12 | `?ref=` on the join page and `/api/feedback` by serial count wrong guesses per address (`guardSerial`), like every other public serial lookup: they answered whether a code exists, with a first name | `app/src/lib/scanner.ts` (`findReferrer`), `app/src/app/api/feedback/route.ts` |
| L14 | The removed-card page and the «إزالة» confirmation say the card is restored **from this phone** (that is the only place a removed card comes back) | `app/src/components/customer/Removed.tsx`, `AppClient.tsx` |
| L16 | A campaign link's «أختام ترحيبية» **replace** the card's welcome stamps (as the builder says, «افتراضي البطاقة» = the card's), on the join page and at issue; they were added on top | `app/src/components/customer/lib.ts` (`utmBonus().own`), `app/src/app/join/[slug]/page.tsx`, `app/src/app/api/issue/[slug]/route.ts` |
| L16 | Two Apple Wallet registrations of one device at the same moment: the second answers 200, not 500 (Wallet retried it) | `app/src/app/api/wallet/apple/v1/devices/[device]/registrations/[passType]/[serial]/route.ts` |
| L16 | A customer CSV saved by Excel on Arabic Windows (Windows-1256) is read correctly; UTF-8 files as before | `app/src/components/customers/HeaderActions.tsx` (`decodeCsv`) |
| L16 | «إرسال الآن» clicked twice: the same message to the same audience within a minute is sent once (check and insert under one lock per card) | `app/src/app/dashboard/messages/actions.ts` |
| L16 | A subscription code redeemed on an account with no end date keeps it without an end (it used to turn into «3 months from now»); the message says «بلا تاريخ انتهاء» | `app/src/lib/subscriptions.ts` (`activate` `keepNoEnd`), `app/src/app/billing/actions.ts` |
| L16 | `utm.source` that is not text → 500 | already fixed in round 27 (M1) |

## 2. Not in this round

- The larger group: M2 (card type locked once customers exist), M6 (Apple re-registration revives a removed card), M7
  (join retry after a lost response), L2, L5, L7, L8.
- L14's first half (after a merchant deletes a card, its former customers on the same phone do not see the new card)
  needs a design choice; only the wording that promised too much was fixed.

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint` clean.
- New e2e `tests/e2e/round29.spec.ts`: L1 (paused card, real modal), L11 + L16 campaign stamps (1 / link 3 → 3 /
  default → 1; share link refused before the form, the shop's link still opens it), L16 Apple (3 registrations at once:
  no 500, one row), L16 double send (the real composer, then the same action twice more at once: one message), L16
  code on an account with no end date, L9 (a promotion push of a suspended account stays pending, no attempt used).
- Server (copy `/opt/silah/r29`, secrets blanked, deleted afterwards): unit **13/13 files**; full desktop e2e
  **113 passed / 1 failed / 2 skipped / 4 did not run**. The failure was this round's own test: its last check expected no
  `role="alert"` on the normal join page, which has others. Every L11 check before it passed. The 4 that did not run were
  the round29 tests after it (serial mode). After the fix: `round29.spec.ts` **6/6, twice**; 0 `@silah.test` merchants left.
- Later (round 30's test runs): the L16 code test was found to pass too early (it waited for words the settings page
  already shows). The test now waits for the success line and checks the code was used; the fix itself was right.
- **Deployed 2026-12-19** (a0de61d, owner: «ارفع وانشر»). Live: `/`, `/login`, `/admin/login`, `/join/demo-stamp` (also
  with an unknown `?ref=`) 200; `/dashboard` 307; cross-site POST 403; `/api/health` ok; 0 warnings or errors.
