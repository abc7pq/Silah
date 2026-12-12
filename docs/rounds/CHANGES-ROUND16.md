# Round 16: honesty — remove what only pretended to work (2026-12-12)

Source: the owner's product review of 2026-12-12 ("some features are not working, it is too much"). The full review,
the market research and the 3-round plan are in [`docs/PRODUCT-PLAN-2026-12.md`](../PRODUCT-PLAN-2026-12.md). The owner
approved the direction and asked for round 16 ("Yes, start round 16").

## 1. Evaluation

Each item was checked hands-on in the local app (throw-away merchants `review-…@silah.test` and `review2-…@silah.test`,
both deleted) and in the code. "Severity" is how much it hurts a real merchant.

| # | Item | Severity | Verdict |
| --- | --- | --- | --- |
| B1 | «نسيت كلمة المرور» promised an e-mail; nothing was sent | High | Real |
| B2 | Join page, phone already registered: "we sent your card link by SMS"; nothing was sent | High | Real |
| B3 | الرسائل opened on an inbox that could never receive anything | Medium | Real |
| B4 | Campaigns: a fake provider with a fake SMS / e-mail balance, log-only | Medium | Real |
| B5 | Settings › الخدمات: "connect" buttons that only flipped a flag | Medium | Real |
| B6 | Settings › Webhooks: events were never sent | Medium | Real |
| B7 | Settings › التكاملات: an API key with no API | Low | Real |
| B8 | Settings › الإشعارات (weekly report): nothing read the toggles | Low | Real |
| B10 | Every sign-up got an «توصيل البطاقة» automation made only of log-only e-mail / SMS steps | Medium | Real |
| B11 | Automation editor: 9 of 20 triggers never fired, 4 of 10 actions log-only | Medium | Real |
| B13 | Staff «إرسال بيانات الدخول بالبريد» only logged | Low | Real |
| B14 | Ignored settings: personal country / language / time zone / currency / date format, card «رابط بعد التثبيت», card-settings birthday rule | Low | Real |
| B16 | Builder: «متابعة» skipped the settings step | — | **Not a bug**: a tab click during the slow draft save (PC → Frankfurt) had already moved to settings. The same timing exposed a real gap: a second click while the draft was being created could create a second card |
| — | Builder hint said the marketing box is «محددة مسبقًا» (pre-ticked) | Low (PDPL) | The box was never pre-ticked; only the hint was wrong |
| B15 | Membership card type half-built | — | **Moved to round 17**: the showcase merchant's landing demo card is a membership card, and card types are the owner's decision 3 |

Production data check before removing anything: 0 automations, 0 automation runs, 0 webhooks, 0 campaigns, 0 inbox
messages, 0 open jobs.

## 2. What was done

- **Removed pages** (code, routes and their server actions): inbox, campaigns, automation list and editor (+ the
  `/api/automations/*` routes, including the inbound hook and its proxy exemption), settings › integrations, services,
  webhooks, notifications, cards › settings. Every old address redirects to the closest real page (`next.config.ts`).
  About 3,400 lines removed.
- **Navigation:** the rail has 7 items (no «الأتمتة»); «الرسائل» opens «إرسال إشعار» and stays lit on all three message
  tabs; Messages has 3 tabs, Settings 4 (الباقة، الإعدادات الشخصية، المحافظ الرقمية، RFM), Cards 3; the account menu
  lost «إشعاراتي»; the dashboard 404 links were updated.
- **Automation engine kept** (`lib/automations.ts`, `components/automations/model.ts`, the scheduler parts, the
  tables): nothing in production uses it and no merchant can create a flow, so it is inert. Dropping it (and its tables)
  is a later decision with a migration.
- **No default automation at sign-up** (B10).
- **Password reset (B1) now works without an e-mail provider:** the request alerts the platform owner on Telegram with
  the merchant, the phone and the `/admin/merchants/{id}` address; the owner makes a single-use link there
  («رابط إعادة التعيين») and sends it to the account's own phone or e-mail. The page and the answer say so («سنتواصل معك
  على جوالك أو بريدك المسجّل»). The answer is still identical for unknown e-mails, and still limited (10 per address,
  3 alerts per e-mail per hour). No token is created until the owner makes the link.
- **Returning phone on the join page (B2):** no longer claims an SMS was sent; it points to the phone that holds the card
  or the cashier's search. The SMS is still queued in the log so it goes out once a provider exists.
- **Staff login (B13):** the e-mail switch became a login message (scanner link, e-mail; never the password) shown after
  adding a staff member, with «نسخ الرسالة» and «إرسال عبر واتساب» (`wa.me` to the staff phone).
- **Ignored fields removed (B14):** five personal settings, the builder's «رابط بعد التثبيت» (and its validation, so an old
  stored value can never block saving with an invisible error).
- **Builder:** a guard so a double «متابعة» / tab click during draft creation creates one card, not two; the marketing
  consent hint now says the box starts empty (PDPL).
- **Copy:** help chat, send-log and scheduled-panel texts no longer mention «الخدمات», automations or campaigns; the
  push-only send log no longer explains e-mail / SMS / HTTP / Meta.
- **Tests:** `plans.spec` checks that the old automation and integrations addresses redirect; `hardening-r8` uses the
  Google wallet callback as the exempt path; the reset e2e no longer waits for a token the route no longer creates.
- **Test runs never alert the owner:** the documented :3101 e2e server unsets `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`
  (DEPLOY.md).

## 3. Not done / open

- Round 17 (simplify): templates → ~12, card types → 5 (incl. B15), builder basic / advanced, automatic number / date
  format, one promotion form (B12), push merged into «إرسال رسالة» + «الرسائل التلقائية», a real birthday gift (B9),
  the notifications pre-screen replaced by wallet-first (owner's request 2026-12-12).
- Round 18: e-mail provider (password reset by e-mail), Google Wallet verified on Android, WhatsApp provider (owner).
- Dropping the automation engine and the `Automation`, `AutomationRun`, `Campaign`, `InboxMessage`, `Webhook` tables.

## 4. Verification

- PC: `npx tsc --noEmit` and `npx eslint .`: clean.
- Local browser (dev server): rail and tabs, all 10 old addresses redirect to the right page, sign-up creates no
  automation, staff invite with copy / WhatsApp, the new reset answer, personal settings without the removed fields.
- Server (copy of the live checkout + this round's patch in `/opt/silah/r16`, private server on :3101, Telegram unset):
  unit tests all 9 files passed (engine 58, access 38, admin 27, maps-link 37, round14 38, round15 26, round6d 27,
  round8-model 51, round8-scheduler 37; 0 failed); desktop e2e **85 passed / 0 failed / 2 skipped** (7.5 min).
  Afterwards: :3101 stopped, the copy and temp files removed, 0 `@silah.test` merchants.
