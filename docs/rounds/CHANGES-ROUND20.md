# Round 20: one plan with every feature, no «قريبًا» left (2026-12-13)

The owner approved `docs/PLAN-2026-12-ONE-PLAN.md` (version 2) on 2026-12-13 ("اعتمد الخطة وتأكد ان كل شي تمام ومعدل
ومحسن"), with the recommendations in its §6. Decision 7 there (show `hello@silah.win` on the site) was left to the owner:
it is not shown, so the contact config stays empty.

## 1. What was done

**One plan** (`src/config/plans.ts`):
- «الباقة الكاملة»: every feature, 69.99 SAR a month or 499.99 SAR a year (≈ 41.67 a month, 40% saving). The price is
  final: nothing is added on top, and no page mentions tax.
- No limits are shown anywhere. `FAIR_USE` = 1000 cards / scanner logins / locations, a runaway guard only. Apple and
  Google show at most 10 locations on a pass (unchanged).
- `getPlan()` returns the one plan for any stored id (start / grow / business / full), so nothing breaks before or after
  the migration.
- A locked account still gets nothing (`LOCKED_PLAN`); its message is now «حسابك متوقف حاليًا. اشترك من الإعدادات ←
  الاشتراك…».

**Screens**:
- **Landing pricing:** one card with a monthly / yearly switch, the list of everything included, and «تدير سلسلة كبيرة؟
  تواصل معنا». The FAQ gains «كم السعر؟», and plan mentions are gone from the feature bullets and FAQ answers.
- **Settings › الاشتراك:** the one plan, monthly / yearly. «اطلب الاشتراك» asks for a month or a year only, and shows
  the amount.
- **Locked page:** same form.
- **Sign-up:** "14 days with every feature"; old `?plan=` links are ignored.
- **Dashboard:** no «في باقة …» or upgrade prompts (cards, locations, staff, auto / custom push, ROI texts, help).
  Menu item «الاشتراك».
- **`/admin`:**
  - activation, codes and requests carry the length only;
  - the plan column and «تغيير الباقة» are gone;
  - new «حذف الحساب»: type the merchant's e-mail, wallet passes are voided first, then the merchant and everything it
    owns is deleted, audited as `delete`.

**No «قريبًا» left**:
- «واجهة API» removed.
- The language button and «English قريبًا» removed.
- «رفع الصورة: قريبًا» removed.
- «حذف الحساب: قريبًا» is now a real «اطلب حذف حسابي». It stores `settings.deleteRequestedAt` (once a day at most) and
  sends the owner a Telegram alert; `/admin` shows the request on the merchant's page.

**Terms** (`/terms` §5–6):
- the one plan and its prices, final;
- fair use ("«بلا حدود» تعني الاستخدام المعتاد…");
- the grace days read from `GRACE_DAYS`;
- no tax sentence; "فاتورة" instead of "فاتورة ضريبية".

Data protection no longer says "Business plan". `POLICY_VERSION` → `2026-12-13c`.

**Leftovers removed**:
- the `Webhook`, `Automation`, `AutomationRun`, `Campaign` and `InboxMessage` models and their code (daily prune, customer
  export / erasure, seeds);
- the `http` / `meta` outbox channels;
- the "API" device label.

**Migration** `20261213180000_one_plan` (applied by `deploy.sh`):
- every `plan` → `full`, and the default is now `full`;
- drops the five empty tables (all 0 rows on 2026-12-13).

`Merchant.apiKey` (0 keys) is dropped by the next migration, `20261213181000_drop_api_key`, deployed right after this one:
the previous build's Prisma client still selects that column until the restart, so dropping it in the same migration
would fail requests for a few seconds.

## 1b. Deployed 2026-12-13

- Owner: "يالله تم". d8041f5 (round 20 + migration `20261213180000_one_plan`), then cba1c5a (`20261213181000_drop_api_key`).
- **Database afterwards:**
  - every merchant on `full`, with `full` as the default;
  - the 5 old tables and `apiKey` are gone;
  - Supabase advisors: only the "RLS enabled, no policy" INFO notes, now 25 tables.
- **Live checks:**
  - /, /login, /signup, /admin/login, /join/demo-stamp, /forgot-password, /verify-email, /privacy, /terms and
    /data-protection all answer 200; /dashboard 307; a cross-site POST gets 403;
  - the landing page shows «الباقة الكاملة», 69.99 and 499.99, «كم السعر؟», and no «قريبًا» or old plan names;
  - /terms carries the prices, «الاستخدام العادل» and version 2026-12-13c, and no tax mention;
  - 0 warnings in the journal; 0 `@silah.test` merchants.

## 1c. Public support address (2026-12-13, after the deploy)

The owner chose **`support@silah.win`** instead of showing `hello@silah.win` (decision 7 of the plan): one public address,
clear in meaning. "سوها support وانشر".
- Cloudflare Email Routing: new rule `support@silah.win` → the Silah-only Gmail inbox (Active). The `hello@silah.win`
  rule was then deleted (owner: "خلنا نحذف hello"): support@ is the only address that receives mail; the key script's
  test e-mail now defaults to support@.
- `src/config/contact.ts`: the e-mail defaults to `support@silah.win` (`NEXT_PUBLIC_CONTACT_EMAIL` still wins; a
  `NEXT_PUBLIC_*` change needs a rebuild). The landing «تواصل معنا» block shows it as a mail link next to «اطلب
  مكالمة» (the call-back form stays).
- Legal pages: `ContactRef` in `privacy/LegalDoc.tsx` reads «البريد support@silah.win أو صفحة التواصل». Used in
  /terms (3 places), /privacy and /data-protection. Not a change of terms, so `POLICY_VERSION` stays 2026-12-13c.
- `src/lib/email.ts`: every account e-mail carries `reply_to` = the support address, so a merchant's reply reaches
  the inbox instead of `noreply@`.
- Still empty in the contact config: WhatsApp, phone, CR, VAT, hours.

## 2. Not done, and why

- **The duplicate-phone join keeps writing its `card-link` row in the send log.** That row is also the rate-limit record
  that stops someone from probing phone numbers. Nothing tells the customer an SMS was sent (since round 16), so it
  stays.
- **The no-op `automation_trigger` scheduler case stays.** A job of that kind left in the queue ends as done instead of
  failing.
- **Online payments:** not in scope (owner: manual subscriptions stay).

## 3. Verification

- **PC:**
  - `tsc` and `eslint` clean;
  - unit `access` 37/37, `round18` 12/12, `round19` 14/14;
  - landing pricing checked in the browser (monthly and yearly, no console errors).
- **Server:** unit and the full desktop e2e on a copy of the live checkout plus this patch. Results:
  **unit 10/10 files, e2e 92 passed / 0 failed / 2 skipped** (8.6 min), 0 `@silah.test` merchants
  left. A first run had 11 failures for one reason: the test server read the REAL SendGrid / Twilio / Telegram keys from
  `.env.local`, because `unset` does not stop Next from loading them (cards waited for e-mail confirmation, SMS was
  "configured"). That run sent sign-up e-mails to `@silah.test` addresses (undeliverable) and owner Telegram alerts
  (test leads, subscribe requests, a deletion request). The procedure now blanks them (`VAR=`): `app/docs/DEPLOY.md`
  and CLAUDE.md §9. Earlier runs since 2026-12-08 used `unset` too, so their Telegram alerts likely reached the owner.
- **Tests:**
  - `plans.spec.ts` was rewritten for the one plan: prices on the landing page, settings and terms; a request for a
    year or a month; locked account and activation code; a paid account with an old plan id has every feature and no
    lock; the delete request.
  - `permissions.spec.ts`: a paid account sets per-staff permissions.
  - `hardening-r6d.spec.ts`: the prune test no longer seeds automation runs.
