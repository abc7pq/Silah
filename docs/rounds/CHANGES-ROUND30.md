# Round 30: the larger group of the flow review (2026-12-19)

Owner: «ابدأ» → plan `docs/PLAN-2026-12-REVIEW-LARGER.md` → «اعتمد» (with both suggestions: test cards lock the type;
undoing a referral-paid first visit is refused). Items from `docs/REVIEW-2026-12-19-FLOWS.md`: L5, L2, L8, M2, L7, M6,
M7. No database change.

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| L5 | The server refuses a kiosk operation on a card the kiosk screen does not offer (only stamp, multipass and membership with nothing to type): 403 «هذه البطاقة لا تُسجَّل من الكشك. اطلب من الموظف.» One shared list `KIOSK_CARD_TYPES` for the screen and the server | `app/src/config/cardTypes.ts`, `app/src/components/scanner/Kiosk.tsx`, `app/src/app/api/scanner/action/route.ts` |
| L2 | Card status moves only test → active and active ⇄ paused (`canMove`); never back to test. The status is read again under the round 26 lock (409 if it changed). A direct request used to go test → paused → active and skip the confirmed e-mail and the test wipe | `app/src/app/api/cards/[id]/status/route.ts` |
| L8 | A scheduled message waits for its wallet pass update at most 15 s (`WALLET_WAIT_MS`, `waitAtMost`), then the job goes on; the update stays queued and finishes by itself. Behind a long queue one message held every scheduled job for minutes | `app/src/lib/outbox.ts` |
| M2 | The card type cannot change once a card was issued from it (test cards count, owner): PUT answers 409 `type_locked`, and the builder's type step shows the other types disabled with «لا يمكن تغيير نوع البطاقة بعد إصدار أول بطاقة منها. أنشئ بطاقة جديدة بالنوع الآخر.» | `app/src/app/api/cards/[id]/route.ts`, `app/src/app/dashboard/cards/[id]/edit/page.tsx`, `app/src/components/dash/CardBuilder.tsx`, `app/src/components/builder/StepType.tsx`, `types.ts` |
| L7 | Undoing a first visit that paid the referral rewards is refused (409 «دُفعت على هذه الزيارة مكافأة إحالة…عدّل الرصيد يدويًا»), owner's choice. Before, the visit was undone and both rewards stayed. When the newcomer got a bonus the undo was already refused, with the misleading «تمت عملية أخرى بعدها»; with a referrer-only reward it went through | `app/src/app/api/scanner/reverse/route.ts` |
| M6 | A new Apple Wallet registration no longer turns a removed card back to active (another device through iCloud, an iPad). The customer restores it from the phone that held it; the new device gets the pass as voided | `app/src/app/api/wallet/apple/v1/devices/[device]/registrations/[passType]/[serial]/route.ts` |
| M7 | Joining on a weak network: the join page sends one random key per attempt (kept in the tab until it succeeds). If the answer was lost and «انضم» is pressed again, the server finds the card issued under that key for that phone and answers it with the device cookie, instead of «لا نعرض البطاقة هنا». The key is stored on the «إصدار البطاقة» row (`Transaction.requestId` `join:<key>`, already unique) and only for a card handed to this device, never one sent by SMS | `app/src/app/api/issue/[slug]/route.ts`, `app/src/components/customer/JoinForm.tsx` |

## 2. Not done

- Nothing left from the 2026-12-19 review after this round.
- L7 option B (undo takes the rewards back) was not chosen.

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint` clean; `tests/unit/round30.test.ts` 6/6 (the wallet wait: returns at the cap,
  the update keeps running and finishes, a failed update does not throw).
- New e2e `tests/e2e/round30.spec.ts`: L5 (kiosk on a points card 403, nothing written; on a stamp card 200), L2 (test →
  paused 400; active → test 400; the normal path), M2 (empty card can change type; with one test card 409 and the
  builder shows the other types disabled), L7 (referral first visit undo 409, balances unchanged; a plain visit undone),
  M6 (removed card stays removed after an Apple registration), M7 (same key from a new browser = same card and cookie;
  another key = the privacy answer; one card in the database).
- Server (copy `/opt/silah/r30`, secrets blanked, deleted afterwards): unit **14/14 files**.
  - First full run: 121 passed / 1 failed / 2 skipped / 2 did not run. The failure was this round's own L7 test: its
    device id «r30dev» is shorter than the 8 characters the undo accepts (404). Fixed; the 2 that did not run were the
    tests after it.
  - `round30.spec.ts` alone: **6/6, twice**.
  - Second full run: **124 passed / 0 failed / 2 skipped**. Its dev log showed one 500: round 29's own code test
    («L16: a code on an account with no end date») waited for the words «بلا تاريخ انتهاء», which the settings page
    already shows for such an account. It passed before the code was redeemed, and its cleanup deleted the code
    mid-redeem. Not a site bug, but the test proved nothing. Now it waits for the success line «تم تفعيل اشتراكك… بلا
    تاريخ انتهاء» and checks that the code was used by this account.
  - `round29.spec.ts` + `round30.spec.ts`: **12/12, twice**; dev log clean (only connections closed by the tests).
  - 0 `@silah.test` merchants left; this session's test files removed from the server.
- **Deployed 2026-12-19** (0d894e2, owner: «ارفع وانشر»). Live: `/`, `/login`, `/admin/login`, `/join/demo-stamp` 200;
  `/dashboard` 307; cross-site POST 403; `/api/health` ok (scheduler running); 0 warnings or errors.
