# Round 17: finish honesty (2026-12-12)

The owner took all 5 recommended answers in `docs/PRODUCT-PLAN-2026-12.md` §11.4 on 2026-12-12, including "round 17:
yes". This round removes the last things that claimed more than Silah does (§11.1 C3, C4). After it, only real e-mail
(round 18) and phone confirmation + 2FA through Twilio (round 19) are planned.

## 1. Evaluation

| # | Where | What the merchant or customer saw | What really happened | Severity |
| --- | --- | --- | --- | --- |
| B9 | Builder › «أختام / نقاط عيد الميلاد» | A number of birthday stamps or points | Never granted anywhere | Medium |
| B9 | «أتمتة الإشعارات» › عيد الميلاد | "Greeting with a gift" | Only the push is sent; any gift is the merchant's to give | Low |
| B9 | Landing page | «هدية عيد الميلاد», "greeting with a stamp or discount gift" | Same: a push, no stamp or discount is added | Medium (public claim) |
| B12 | Promotion form | Image **required** (960×252), custom fields, per-customer and total usage limits | Customers never see the image or fields; limits are never checked | Medium |
| B12 | Promotions list | «العملاء», «مرات الاستخدام», «الإيرادات» columns | Never updated: always 0 | Low |
| B15 | Membership type | "Duration, **levels** and perks"; custom push trigger «ترقية مستوى العضوية» | One level only; the trigger never fires | Low |
| §6 | After joining | Silah's own «تفعيل الإشعارات؟» page with «لا شكرًا» | An extra step before the browser's own prompt (owner asked to remove it) | Owner request |

**One change from the plan (B15):** the plan said "no new membership cards". Checking the code showed the membership
type works as a timed, single-level membership that staff renew from the scanner (gyms, nurseries, padel, tahfeez
templates use it). Only the "levels" claim and the upgrade trigger were fake. This round removes those and **keeps the
type**. If the owner still wants it hidden, that is a one-line change in `src/config/cardTypes.ts`.

## 2. What was done

- **Birthday (B9):** the builder's birthday stamps / points field is removed (`birthdayStamps` stays in the model so
  stored cards parse; the API still accepts it and nothing reads it). The birthday preset says it is a greeting and
  that a gift mentioned in it is given at the visit. Landing: «تهنئة عيد الميلاد», "a lock-screen greeting a few days
  before, mentioning the gift the customer collects at the visit", «نص التهنئة والهدية تحددهما أنت», and «وتهنئة في عيد
  ميلاده».
- **Promotions (B12):** the form has name, a description marked «لك فقط، لا يظهر للعميل», dates and the start / end
  pushes. Image, custom fields and limits are removed, and the server no longer requires an image. The preview shows
  what the customer really gets (both notifications on one lock screen) and says the offer is applied at the counter.
  The list drops the three always-zero columns and the image thumbnail. Stored promotions keep their old config keys.
- **Membership (B15):** type description and landing bullet no longer mention levels; the «ترقية مستوى العضوية»
  custom-push trigger is removed (0 rules used it).
- **Notifications step (§6):** the join form no longer goes to `/app/{serial}/push`. For a web card it asks the browser
  for notifications inside the same tap (browsers only show the prompt after a user action), then opens the card. For a
  wallet card (iPhone → Apple, Android → Google, when the server has that wallet) it opens the card with the wallet
  hand-off, as before, with no prompt. If the browser refuses or cannot, the card keeps the «تفعيل الإشعارات» bar.
  `/app/{serial}/push` redirects to the card so old links work. `NotificationPreview` gained an `also` list.

Files: `JoinForm.tsx`, `AppClient.tsx` (exports `enablePush` / `pushSupported`; `PushChoice` removed),
`app/[serial]/push/page.tsx` (redirect), `PromotionModal.tsx`, `promotions/page.tsx`, `api/cards/[id]/promotions`,
`StepSettings.tsx`, `cardModel.ts`, `pushRules.ts`, `cardTypes.ts`, `Showcase.tsx`, `app/page.tsx`, `WalletPass.tsx`,
`tests/e2e/customer-phone.spec.ts`; README, SPEC, GAPS, FEATURES, SCREENS.

## 3. Not done / open

- Rounds 18 (real e-mail, Resend) and 19 (Twilio Verify: phone confirmation + optional 2FA) need the owner's accounts:
  a Resend account with DNS access for silah.win, and a Twilio account (upgraded) with a Verify service and a
  registered Saudi sender name.
- The privacy policy must name the e-mail and SMS processors before rounds 18–19 go live (owner approves the text).

## 4. Verification

- PC: `npx tsc --noEmit` and `npx eslint src tests next.config.ts` clean.
- Local browser (test merchant `review3-2026-12-12@silah.test`, deleted on the server afterwards: 0 test merchants
  left, 1 merchant and 3 customer cards in production): builder settings without the birthday field; promotion form
  without image, custom fields or limits; Ramadan preset saved with no image; the list without the zero columns; the
  preview with both notifications; a join on the web card opened `/app/{serial}` directly with the «تفعيل الإشعارات»
  bar (the test browser refused the permission by itself, and the flow did not hang); `/app/x/push?via=apple` → 307 to
  `/app/x?new=1&via=apple`; the landing shows the new birthday and membership wording.
- Server (copy of the live checkout + this round's patch in `/opt/silah/r17`, private server on :3101, Telegram unset):
  unit tests all 9 files passed (0 failed); desktop e2e **85 passed / 0 failed / 2 skipped** (7.5 min). Afterwards:
  :3101 stopped, the copy and temp files removed.
