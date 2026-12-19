# Round 27: quick fixes from the flow review (2026-12-19)

Owner: «صلحها ودور على تفاصيل في الوورك فلو عندنا اخطاء» → review `docs/REVIEW-2026-12-19-FLOWS.md` (the first fix,
`loadPass` / `findPass`, deployed as 498133f) → «ابدأ الجولة السريعة» = the quick group of that file's suggested order.

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| H1 | A message scheduled for one customer is no longer sent at once as well: only the scheduler sends it, at its time | `app/src/app/dashboard/customers/actions.ts` (`sendCustomerPush`) |
| M1 | A campaign (UTM) link's validity no longer grants a membership the merchant did not give to self-joins (`selfJoinValue` off: it stays «بانتظار التفعيل»). `utm.source` is read as a string (no 500 on a crafted body) | `app/src/app/api/issue/[slug]/route.ts` |
| M3 | A «before» rule set to 0 days («فورًا», e.g. the birthday greeting) now goes out: on the day, at 10:00 Riyadh (`DAY_SEND_HOUR`), like every day-based «before». Before, it was never sent. 0 days «after» is unchanged (at once) | `app/src/lib/pushRules.ts` (`ruleDueAt`, `dueRules`) |
| M4 | Using a coupon needs «صرف المكافآت» (server, scanner screen); the kiosk cannot use coupons. Undoing a coupon already needed it | `app/src/app/api/scanner/action/route.ts`, `app/src/components/scanner/CardScreen.tsx` |
| M8 | Two quick «إضافة» clicks, or two customers saved with the same phone at once, answer «يوجد عميل بنفس رقم الجوال» instead of a generic failure | `app/src/app/dashboard/customers/actions.ts` (`addCustomerAction`, `updateCustomer`) |
| M9 | Phone confirmation and authenticator setup accept codes typed in Arabic digits («١٢٣٤٥٦») and spaces, like the sign-in step | `app/src/app/api/account/[action]/route.ts` |
| L3 | An empty card save (PUT) is refused (400) instead of resetting the card to «بطاقة جديدة» | `app/src/app/api/cards/[id]/route.ts` |
| L4 | Promotion dates **and push times** are read on the Riyadh clock (`parseRiyadhLocal`). Bigger than the review said: a promotion push set for 09:00 went out at 12:00 Riyadh, a start date began at 03:00 and an end date ran 3 hours late | `app/src/lib/cardModel.ts`, `app/src/lib/cardApi.ts`, `app/src/lib/scheduler.ts` |
| L6 | The kiosk cannot undo an operation (403) | `app/src/app/api/scanner/reverse/route.ts` |
| L10 | Removing a card bumps its `version`, so an operation read just before cannot write onto the removed card | `app/src/app/api/pass/[serial]/remove/route.ts` |
| L13 | A card / account deleted mid-request is "not found" (no 500) in the Apple pass routes, the device registrations list, the join page and the scanner lookup (`findById`) | `app/src/lib/wallet/apple.ts`, `app/src/app/api/wallet/apple/v1/**`, `app/src/app/join/[slug]/page.tsx`, `app/src/lib/scanner.ts` |
| L15 | `http://167.235.253.163` redirects to `https://silah.win` instead of serving the app unencrypted | `deploy/Caddyfile` (applied on the server at deploy) |

Existing promotions: their stored push times are read again on the Riyadh clock, so a push already queued for the old
(UTC) time is replaced by one at the intended time. Production has no promotions from real merchants yet.

## 2. Not in this round (still in the review file)

- M5 needs the owner's decision (stop a suspended merchant's sends?).
- The larger group: M2 (card type locked once customers exist), M6 (Apple re-registration revives a removed card),
  M7 (join retry after a lost response), L2, L5, L7, L8.
- Copy and small items: L1, L9, L11, L12, L14, L16.

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint .` clean.
- `app/tests/unit/round27.test.ts` (10 checks): Riyadh-clock parsing (date only, 09:00, 23:59:59, a string with its own
  zone, junk), and birthday rules (0 days sent on the day at 10:00, not before 10:00, not the next day; 2 days before
  sent, never after the day).
- `app/tests/e2e/round27.spec.ts`: authenticator confirmed with Arabic digits; membership by UTM link without and with
  `selfJoinValue`; earn-only staff refused on a coupon (403, `denied: redeem`, card not used); empty PUT 400 with the
  card unchanged; removing bumps the version.
- `app/tests/e2e/hardening-r8.spec.ts`: the empty / primitive PUT now expects 400 and an unchanged card (it used to
  expect the reset).
- Not covered by a test: H1 (a server action on the customer page; verified by reading the scheduler path), L6, L13,
  L15 (checked live after deploy).
- Server, on a copy of the checkout, secrets blanked: see §4.

## 4. Server results

On a copy of the checkout (`/opt/silah/r27`, deleted afterwards), secrets blanked with `VAR=`:
- unit: **12 of 12** files passed (round27 10/10);
- round27 + permissions specs: 7/7;
- full desktop e2e: **110 passed / 1 failed / 2 skipped**. The failure was `hardening-r8` «a null / primitive body…»,
  which asserted that `PUT` with the body `7` answers 200: exactly the L3 reset. The test now expects 400 for `7`,
  `null` and `{}` and checks the card name is unchanged;
- after that change, `hardening-r8` + `round27` twice: **9/9 each**;
- 0 `@silah.test` merchants left; the :3101 server stopped. Dev-log errors were only aborted test connections and
  the e2e's own Apple log line.
- **Deployed 2026-12-19** (9950ba2, owner: «ارفع وانشر»). `deploy/Caddyfile` copied to `/etc/caddy/Caddyfile`
  (old one kept as `Caddyfile.bak-r27`), `caddy validate` → valid, `systemctl reload caddy`.
- Live after deploy: `/`, `/login`, `/admin/login`, `/join/demo-stamp` 200; `/dashboard` 307; cross-site POST 403;
  `/api/health` ok (database, scheduler running); `http://167.235.253.163/join/demo-stamp` → 301
  `https://silah.win/join/demo-stamp`; 0 warnings or errors in the journal; silah, caddy, backup and watch timers active.
