# Round 14: fixes from the external QA report (2026-12-08)

The source is the owner's QA and break-testing report of 2026-12-08: 5 high, 16 medium and 25 low findings, tested live on
silah.win. Each finding was checked against the code and the production database before any fix (the owner's rule:
"reflect before improving").

## 1. Evaluation

| Finding | Verdict | Notes |
| --- | --- | --- |
| **R1** Marketing push reaches customers who declined marketing | **Real, high** | Audience rules required consent for SMS and e-mail but not for push. Push rules and automations did not check it either. |
| **H2** Public card page shows full phone (and enumeration) | **Partly real** | Guessing serials is already prevented: `serialGuard.ts` counts misses per IP, and after 40 misses even real serials answer 404. The tester repeated one *valid* serial. The full phone and e-mail on `/app/<serial>/details` were real. |
| **H3** Credentials in the URL before JS loads | **Real** | Login, signup, reset, scanner, kiosk, admin, join, lead and staff forms had no `method`. |
| **M1** Card API accepts invalid values | **Partly real** | Stamp count, stamps per visit, reward value, type and name were already clamped on the server (the tester saw 200 and assumed raw storage; production holds stampCount 30, perVisit 1). Real: colours accepted any 32 characters (`red;}</style><script>…` is stored on the QA card) and `https` images from any site. |
| **R8** Unknown scanner action counted as «add» | **Real** | |
| **R7** Webhooks accept `http://` and internal addresses | **Real** | Harmless today (delivery is log-only); fixed before delivery ships. Delete had no confirmation. |
| **R6** Self-referral counted | **Real** | No same-device check. |
| **R9** Google install counted on fetching the save link | **Real** | Same as the 2026-12-07 QA H4. |
| **H1** Card takeover with only a phone number | **Not as described** | The tester cleared localStorage, but the device's cards live in an httpOnly cookie, so the server saw the same device. A really different device gets «أرسلنا رابط بطاقتك في رسالة نصية…» and no card. The remaining gap is the old one: SMS is log-only. |
| **H4** Anyone can lock a merchant out | **Mostly not** | The lockout is per e-mail **and client address** (`reserveLogin`), so a guesser elsewhere only locks themselves. The tester tested from the same address. The e-mail-wide ceiling is 50 failures per 15 min (about 10 addresses). |
| M2, M4, M5, M7, M8, R2, R3, R4 | Real, small | |
| M3, M6, R5 (e-mail verification, contact/CR, unfinished features) | Owner decisions / providers | See §3. |

## 2. What was done

- **R1 marketing consent on every channel.**
  - `withChannelRules` adds `marketing = true` for push too (manual, scheduled and promotion pushes).
  - `enqueueRuleSends` loads only consenting customers.
  - Automation send steps (push, SMS, e-mail) skip with «العميل لم يوافق على الرسائل التسويقية».
  - The composer shows «N عملاء مستبعدون لأنهم لم يوافقوا…» (`/api/messages/segment-count` returns `noConsent`).
  - Card updates (stamp added, reward ready) are pass updates, not messages, and still reach everyone.
- **H2** The card details page masks the phone (`+966 50 *** 0001`) and the e-mail (`n•••@gmail.com`): `maskEmail` in `lib/phone.ts`.
- **H3** `method="post"` on 21 JavaScript-driven forms. Search forms keep GET.
- **M1**
  - Colours must be hex (`#rgb`, `#rrggbb`, `#rrggbbaa`); anything else is dropped and the default applies.
  - Images must be uploads (raster data URLs) or our own `/samples` paths. Any `scheme:` link, `https` included, is refused with «ارفع الصورة من جهازك…». Production had no card using an outside image.
  - Stamps per visit are capped at the card's stamp count, on the server and in the builder (M8).
- **R8** `/api/scanner/action` answers 400 for anything other than `add` or `redeem`.
- **R7**
  - `lib/publicHttps.ts`: https only, no user:password, and no localhost, `*.local`/`*.internal` names or private, loopback, link-local (incl. 169.254.169.254), CGNAT, multicast or ULA addresses. IPv4-mapped IPv6 is included.
  - Used by webhooks and the automation HTTP step.
  - Deleting a webhook now asks first (`components/ui/ConfirmSubmit.tsx`).
  - When real delivery ships, the sender must also resolve DNS and re-check the address (noted in the file).
- **R6** A referral is ignored when this device already holds the referrer's card, or when the referrer is the same customer.
- **R9** Opening the Google save link records intent only (`googleSavedAt`). «في Google Wallet» is set only by Google's signed save callback.
- **M4** Join form and `/api/issue`: a Saudi number must be `5XXXXXXXX`, the same rule as the lead form.
- **M7** Leads: name 2–60, business 80, city 40 on the server and as `maxLength` on the form.
  - The «المدينة» field is full width in the «تواصل معنا» variant (L2).
  - The phone hint and error now agree (L1).
- **M8** Number fields no longer let a rejected key (such as «-») replace the selection first. «-5» over «1» gave «15».
- **R2** Promotions show «مجدول» before they start and «انتهى» after they end, and dates include the year.
- **R3** A refused promotion now explains why and keeps what was typed.
- **R4** The wallet readiness checks, the install command and the docs path are shown only to `WALLET_ADMIN_EMAILS`. Merchants see the status badges.
- **M5** The builder warns when the card name, offer text or description names a different stamp count (`lib/countMentions.ts`), e.g. «القهوة العاشرة» on a 6-stamp card.
- **M2** `lib/passwordPolicy.ts`: 8+ characters and not common, repeated, a keyboard or digit run, or the e-mail's own name. Used at:
  - sign-up, reset and the owner's password change;
  - staff passwords;
  - admin «set password».

## 3. Not done / open

- **Real SMS** (true card recovery on a new device, the real H1 gap) and **e-mail verification (M3)** need providers.
- **Contact e-mail and CR number** on the privacy pages (M6, R5). The join consent link and listing every collected field are still to do.
- **R5** «واجهة API» is listed on the Business plan but not ready. The owner decides: remove it or mark it «قريبًا».
  → **Owner chose «قريبًا» (2026-12-08)**: shown beside it on every plan list.
- **Low / UX list not done this round:**
  - join form inline errors and layout shift;
  - birthday year;
  - landing vs demo card;
  - logged-in header;
  - signup phone field;
  - stats label;
  - HTTP codes;
  - signup rate limit;
  - HSTS `includeSubDomains` (Caddy, on the server);
  - CSV export dates in UTC, staff phone format and location messages;
  - unknown template variables;
  - automation wording;
  - inbox empty state.
- **QA test data** is still in production (`silah.qa.*@example.com` merchants, their cards, customers, staff, location, promotion and leads). Deleting it needs the owner's written yes.
  → **Deleted 2026-12-08 with the owner's yes** (after a fresh backup; 1 wallet pass voided first): 2 merchants with
  8 cards, 15 customers, 12 customer cards, 23 transactions, 33 consents, staff, location, promotion, automations,
  and all 10 QA leads.
- **The Google save callback** is set on every class but no callback has been logged in production yet. One real save on an Android phone will confirm that installs are now counted.

## 4. Verification

- `npx tsc --noEmit` and `npx eslint .`: clean.
- Unit tests, all 8 files on the server: `tests/unit/round14.test.ts` has 38 checks:
  - webhook addresses, including IPv4-mapped IPv6;
  - passwords;
  - stamp-count texts;
  - masking;
  - consent on all channels.
- End-to-end on the VPS: the uncommitted changes were copied to `/opt/silah/r14`, with a private server on :3101 and the desktop suite run there.
  - Full run: **84 passed / 1 failed / 2 skipped**. The failure was `wallet.spec.ts` expecting the readiness panel, which R4 now hides from merchants. The test now checks that a merchant sees the badges but no readiness checks and no install command; rerun: 1 passed.
  - Afterwards: the :3101 server, the copy and the throw-away wallet keys were removed, and 0 `@silah.test` merchants remain.
  - Note: two reruns of the wallet spec were first started without `E2E_BASE_URL`, so they ran against the production app on :3000 (same database as always). One left its test merchant (no cards, no customers), which was deleted; the journal shows 0 warnings.
- Tests updated:
  - `hardening-r8` (outside image links refused, colours);
  - `branches.test.ts` (fixture customers consent to marketing);
  - `wallet.spec.ts` (readiness panel hidden from merchants).
