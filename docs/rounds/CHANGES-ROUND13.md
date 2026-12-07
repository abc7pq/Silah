# Round 13: manual subscriptions (2026-12-08)

The owner's model for launch: **no online payment**. Merchants try Silah free for 14 days. To continue, they send a
subscribe request from the dashboard. The owner calls back and takes payment privately, outside Silah, then activates
the account with a one-time code or a click on `/admin`. Merchants never see bank or transfer details. A public,
self-service SaaS with a payment provider comes later.

## 1. Evaluation: flaws in the plan flow before this round

| # | Severity | Flaw |
| --- | --- | --- |
| F1 | High | Any merchant could put themselves on any plan for free (Settings › «اختر هذه الباقة», `choosePlan`). QA finding H5. |
| F2 | High | The trial never ended. Once it expired, the merchant fell back to `plan`, which defaults to `business`, so they kept the top plan free forever. |
| F3 | High | There was no end date for a paid plan, so a subscription could not expire. |
| F4 | Medium | New leads were visible only on `/admin`: no alert. QA finding H3. |
| F5 | Medium | Admin «تغيير الباقة» set `trial = false` with no end date: an open-ended free subscription. Admin «تمديد التجربة» on a paying merchant put them back on trial, so their paid time was lost when that trial ended. |
| F6 | Low | Terms §5 and §6 described choosing a plan and automatic renewal. Neither exists. |

## 2. What was built

**Access states** (`src/lib/access.ts`, pure):

- **trial:** runs until `trialEndsAt`, with every Business feature.
- **paid:** runs until the new `Merchant.paidUntil`. `null` means activated with no end date, used for the showcase and partners.
- **grace:** the first 3 days after the trial or subscription ends. Everything still works, with a warning.
- **locked:** after the grace days.
  - The dashboard shows only `/billing`.
  - Staff and owner scanner sign-in is refused.
  - The scheduler drops the account's queued sends.
  - Automations, push rules and referral payouts stop, because the plan in force has no features.
  - The join page and `/api/issue` issue no new cards. Customers who already hold a card keep it (wallet and web card), and nothing is deleted.

**Enforcement:**

- `currentMerchant()` returns null for a locked account, so every dashboard action and API route refuses it without a check of its own.
- `requireMerchant()` redirects a locked account to `/billing`.
- `sessionMerchant()` is the only way in for a locked account, and only `/billing` and its two actions use it.
- `effectivePlan()` now comes from `planNow()`: Business during the trial and its grace days, the activated plan while paid, and `LOCKED_PLAN` (no features, all limits 0) once locked.

**Merchant side:**

- Settings › «الباقة والاشتراك» shows the account status (trial, subscribed until, or grace days left).
  - The plan cards now say «اطلب هذه الباقة». The button fills the request form: plan, 3, 6 or 12 months, phone, best time to call, and a note. The form shows an indicative price.
  - One open request per merchant: sending again updates it.
  - «لديك رمز تفعيل؟» redeems a code.
- A warning strip shows on every dashboard page and every screen size:
  - during the grace days;
  - 7 days before a paid end;
  - 3 days before a trial end.
- `/billing` (locked accounts): what stopped, reassurance that customers' cards and data are safe, live counts, the request form, the code form, and sign out.

**Owner side** (`/admin`):

- **New page `/admin/subscriptions`** (a nav badge counts new requests). It has three parts:
  - Requests, with status: new, contacted, paid or declined. Each has call and WhatsApp buttons, a private note, «دفع — فعّل الآن», and a code bound to that merchant.
  - Accounts ending within 7 days or ended in the last 10 days.
  - Activation codes: a general code, plus the list with revoke.
- **Merchant page › «الاشتراك»:**
  - activate after payment (months are added to the time left; «بلا انتهاء» is for special accounts);
  - send a code;
  - change the plan while keeping the end date;
  - end the subscription now (grace days, then locked).
  - Trial extension is now offered only to merchants still on trial (fixes F5).
- **Codes** (`SLH-XXXX-XXXX`):
  - 8 characters from 31, with no 0/O/1/I/L, so a code read over the phone can't become another valid one.
  - Only the SHA-256 hash is stored. The code is shown once, with a ready WhatsApp message.
  - Single use, claimed with one conditional write. It expires after 30 days and can be revoked.
  - A code bound to one account is refused elsewhere, with the same message as a wrong code.
  - 10 tries an hour per account.
  - Arabic-Indic digits, lower case, spaces and a missing prefix are all accepted.
- **Activation rules:**
  - Months are added from the end of the time the merchant already has, so paying during the trial keeps its remaining days.
  - Months are counted as calendar months on the Riyadh clock, ending at the last instant of that day.
  - The write is guarded on the values it read, so two activations at once can't lose one.
- **Owner alerts on Telegram** (`src/lib/notifyOwner.ts`):
  - What triggers one: a new lead, a new or updated subscribe request, a redeemed code.
  - When: after the response (`after()`), with a 5-second timeout. An alert never fails a request.
  - Setup: off until `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set. `/admin/subscriptions` says when they are missing. Setup steps: `app/docs/DEPLOY.md` › "Owner alerts".
- **Admin counts:**
  - «مشتركون» now counts only running subscriptions.
  - «انتهت» covers both ended trials and ended subscriptions.
  - Status labels use the access states.

**Copy:**

- Terms §5 and §6 now describe the request → activation flow, the 3 grace days, and no automatic renewal.
- The feature-lock message now says «اطلبها من الإعدادات ← الباقة والاشتراك».

**Database:** migration `20261208120000_subscriptions`. Additive only:

- `Merchant.paidUntil`;
- the `SubscriptionRequest` and `ActivationCode` tables, with RLS on and no policies.

No data update is needed. The only production merchant, the showcase, has `trial = false` and `paidUntil = null`, which means active with no end date.

### Found while testing on the server

- **Staff list buttons dead from 00:00 to 03:00 Riyadh (pre-existing).** The staff list formatted dates with the host clock: UTC on the server, Riyadh in the browser. In those hours the two disagreed, React threw a hydration error, and the click on «تعديل» was lost.
  - Fixed by using the Riyadh calendar day there, in the scanner's date helper, on the promotions list (a promotion starting at 00:00 Riyadh showed the day before) and in `arDate`.
- **Test fixtures.** The engine and perf tests created merchants with a trial and no end date, which now counts as over. They now start a running trial.

## 3. Not done / open

- **Final prices.** Prices are still the placeholders in `src/config/plans.ts`, marked «سعر مبدئي».
- **The owner's Telegram bot.** It needs creating and its two values put on the server. About 5 minutes; see DEPLOY.md.
- **VAT invoices for manual payments.** Handled by the owner outside Silah; check with an accountant.
- **Terms version.** The terms text changed, but `POLICY_VERSION` was not bumped: the terms are still drafts awaiting legal review.
- **Requests and locked accounts.** Nothing stops a locked merchant from sending a request. That is intended: it is the way back.
- **Resumed automation runs.** A run already parked in a wait when the account locks resumes later only if its step checks the plan. Sends from `runJob` are dropped.

## 4. Verification

- `npx tsc --noEmit` and `npx eslint .`: clean.
- Unit tests:
  - `tests/unit/access.test.ts`: 38 checks covering states, the trial with no end date, plan in force, Riyadh month arithmetic, codes, request validation and prices.
  - `tests/unit/admin.test.ts`: 27 checks, with the status labels updated.
- End-to-end, `tests/e2e/plans.spec.ts`. Run on the server after the deploy: `plans.spec.ts` + `permissions.spec.ts` 9/9 passed; the full desktop suite **85 passed / 0 failed / 2 skipped** (2026-12-08).
  - The plan-page test now sends a request instead of switching plans.
  - A new test covers grace strip → locked → `/billing`, the API, scanner sign-in and join refusing, a code bound to another account refused, the account's own code activating Grow for 3 months, and a reused code refused.
- **Browser, on this PC, against a throw-away local Postgres** (fresh cluster on port 55432 with all migrations applied, side dev server on :3102; never production). Each flow was checked by hand:
  1. Sign-up → trial.
  2. «اطلب هذه الباقة» fills the form → request sent → it appears on `/admin/subscriptions`.
  3. Code made from the request.
  4. Trial pushed 4 days into the past → every dashboard page goes to `/billing`. `POST /api/cards` answers 401.
  5. Code typed as «hn82 td43» → Grow until 08/12/2027 → back on `/dashboard`. The request is closed as paid and the code is marked used.
  6. Subscription ended yesterday → grace strip and status shown.
  7. Admin «تفعيل الآن».
  8. Locked → the join page and `/api/issue` both refuse.
  9. Mobile `/billing` layout.
  10. No console or server errors.
- The local database, the side build and the throw-away admin credentials were deleted afterwards.
