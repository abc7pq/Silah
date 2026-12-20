# Round 37: admin + account (owner: «ابدأ», 2026-12-20)

The «الإدارة والحسابات» group of the approved fix plan (`docs/PLAN-2026-12-REVIEW2-FIXES.md` §3, round 37; findings in
`docs/REVIEW-2026-12-19B-FLOWS.md`): M15 + L28, L30, L26, L31, L34 (decision 6), L35 (decision 8). No migration.

## 1. What was done

| Item | Change | Files |
| --- | --- | --- |
| **M15 + L28** (/admin «تعديل البيانات» saved the phone as typed and kept «مؤكَّد» on a changed phone or e-mail) | The rules live in a pure plan, `planMerchantEdit` (new `src/lib/adminEdit.ts`), so the unit test covers them: the phone goes through `storedPhone()` («05…» → «+9665…», a value that cannot be a number is refused with «رقم الجوال غير صحيح…»); a changed phone drops `phoneVerifiedAt` and is **refused while two-step sign-in is by SMS** (notice `phone_2fa`: «…أوقف التحقق بخطوتين من «إيقافه (إعادة ضبط)» أولًا ثم غيّر الرقم»); a changed e-mail drops `emailVerifiedAt` (the admin has «تأكيده يدويًا»); an unchanged e-mail is never re-validated. The audit detail names what changed, never the values. Hints under both fields; the done notice says what is no longer confirmed | `lib/adminEdit.ts` (new), `admin/(panel)/actions.ts`, `admin/(panel)/merchants/[id]/page.tsx`, `components/admin/Pager.tsx` |
| **L30** (the admin login refused an authenticator code in Arabic-Indic digits and burned attempts) | `verifyTotp` normalises Arabic-Indic and Persian digits itself, so the admin login and the merchant's code step share it; the merchant path uses the same `latinDigits`; the admin form's `pattern` is gone | `lib/totp.ts`, `lib/twoFactor.ts`, `api/admin/login/route.ts`, `components/admin/LoginForm.tsx` |
| **L26** (SMS two-step sign-in while no SMS can go: «أرسلنا رمزًا» and a resend that fails for ever) | When the challenge is SMS and the send came back `unavailable` (or the number is no longer usable), the step says «الرسائل النصية غير متاحة لحسابك الآن، فلم نرسل رمزًا. أدخل أحد رموزك الاحتياطية للدخول.», opens the backup-code field at once and shows neither «أرسل الرمز مرة أخرى» nor a way back to the SMS code. `limited` and `failed` keep their sentences (a resend can work there) | `components/auth/TwoFactorStep.tsx` |
| **L31** (admin sign-out left a «فتح لوحة التاجر كأنك هو» session alive for up to 2 hours) | `endAdminSession` also runs `stopImpersonation()` when the marker cookie is present, and only then: a merchant signed in on their own in the same browser is untouched | `lib/admin.ts` |
| **L34** (decision 6: a suspended merchant still issued cards from its join links) | `joinClosed(m)` = suspended or locked (`lib/access.ts`), used by the join page and `/api/issue` in the new-card block, with the same sentence as a locked account (`JOIN_LOCKED`). The returning-customer path above it still answers, so existing holders keep their cards; the admin page's suspended line says so | `lib/access.ts`, `api/issue/[slug]/route.ts`, `join/[slug]/page.tsx`, `admin/(panel)/merchants/[id]/page.tsx` |
| **L35** (decision 8: «حذف الحساب» kept the merchant's e-mail for ever in the admin log) | The delete audit row keeps the id, `maskEmail(e-mail)` («o•••@example.com»), the card, customer and voided-pass counts | `admin/(panel)/actions.ts` |
| **Tests** | `tests/unit/round37.test.ts` (31 checks: the edit plan, Arabic / Persian digits in `verifyTotp`, `joinClosed`, `maskEmail`); `tests/e2e/round37.spec.ts` (3 tests: L34, L31, L26; M15 / L28 / L30 / L35 need the admin sign-in, so the unit file covers them) | |
| **Docs** | `app/docs/DEPLOY.md` (admin area paragraph), `app/README.md` (lock line), `docs/GAPS.md`, `docs/PROJECT-STATE.md`, `CLAUDE.md` | |

## 2. Not done

- Round 38 (the deploy script: `.next.old` kept until `/api/health` answers, `npm ci` only when the lock file changed,
  watchdog alerts for `scheduler: disabled` and the Apple certificate 60 days ahead) is server-only and needs the owner
  present (plan §3).
- The after-launch list of the plan (M11, M18, L2, L3, L14, L40) is unchanged.
- The two QA decisions (SIL-02, SIL-10) and the QA footprint clean-up stay with the owner.

## 3. Verification

PC before the review: `npx tsc --noEmit` exit 0, `npx eslint .` exit 0, `tests/unit/round37.test.ts` 31 / 31, `admin.test` 27 / 27,
`round19.test` 14 / 14.

### Adversarial review (Workflow: 3 lenses + a refuter each, 6 agents, ~8 min)

13 findings (4 correctness, 4 regressions / tests, 5 rules / security / copy): 9 confirmed, 3 partly, 1 cosmetic; three
lenses found the same first one. Fixed before server run 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| R37-1 (×3) | medium | `planMerchantEdit` compared the normalised input with the **raw** stored phone: a legacy row saved as «05…» (the very M15 case) counted as a phone change on a name-only save (confirmation dropped, «edited_reset», or `phone_2fa` on an SMS account) | Both sides in stored form (`storedPhone(cur.phone) ?? cur.phone`); the save repairs the legacy row silently; 4 unit checks with a legacy row |
| R37-REG-1 | medium | L31 acted on the mere **presence** of the marker cookie: impersonate → close the tab without «العودة» → the owner signs in to another merchant in the same profile within 2 h → the admin sign-out would end that real session. The round's own test pinned the behaviour with a forged marker | The sign-out verifies the marker (signature, expiry, live admin session) before the admin cookie goes; `loginMerchant` deletes any marker, so a real sign-in ends a stale one; the e2e now asserts a forged marker is ignored and a real sign-in clears a stale one; the genuine path is the owner's step (§5) |
| R37-4 | low | `/api/issue` of a suspended merchant still queued a card-link SMS row for a holder on a foreign device (a suspended merchant sends nothing, round 28) and answered the privacy 409 instead of `JOIN_LOCKED` for a non-holder over the SMS quota | The account is read once before the returning-customer block; every non-holder answer of a closed account is `JOIN_LOCKED`, nothing is logged; the same-device hand-back stays; e2e asserts 0 `card-link` rows |
| R37-3 / SEC-2 | low | The paragraph the admin reads before «تأكيد الإيقاف» did not mention the join links | «…وتتوقف روابط الانضمام عن إصدار بطاقات جديدة. بطاقات العملاء الحالية ومحافظهم تبقى تعمل.» |
| R37-SEC-3 | low | «+9665…» inside RTL text put the plus on the wrong side | `<bdi dir="ltr">` |
| R37-2 | partly | The spec imported a `"use client"` component for one sentence (Next imports in the Playwright runner: works today, fragile) | `smsDown` / `SMS_DOWN_TEXT` / `Challenge` live in pure `lib/twoFactorText.ts`; the component and the spec import it |
| R37-SEC-4 | partly (pre-existing) | Other audit rows about a deleted account kept its staff names («staff سارة») | `deleteMerchant` blanks the `detail` of that account's `staff` / `password` rows (the suspension reason is admin-authored and stays) |
| R37-TEST-1 | low | Two `planMerchantEdit` branches unpinned (clearing the phone of an SMS account; `bad_phone` before `phone_2fa`) | Added |
| R37-NIT-1 | nit | A lost space in `JOIN_LOCKED =` | Restored |
| R37-SEC-5 | partly | «رقم الجوال غير صحيح، مثل 05X XXX XXXX» reads as an example of a wrong number | Left: the same shape in four existing places; a rewording is a one-pass copy change for later |

PC after the fixes: `tsc` exit 0, `eslint` exit 0, `round37.test.ts` **37 / 37**, `round19.test` 14 / 14, the spec lists 3 tests.

### Server run 1 (first draft, before the review fixes; copy `/opt/silah/r37`, 17:50–18:11Z)

Unit: all 23 files passed (round37 31 / 31). Focused (round37, two-factor, round28, round29, round32, auth-account, lockout,
latin-credentials, design-rules): **39 passed / 0 failed** (4.8 min). Full suite: **169 passed / 0 failed / 2 skipped**
(14.6 min). 0 `@silah.test` merchants, `showcase:check` OK. (The L31 test of this draft asserted the behaviour the review
then rejected, R37-REG-1 above.)

### Server run 2 (final code; copy `/opt/silah/r37b`, 18:12–18:34Z)

Unit: all 23 files passed (round37 **37 / 37**). Focused (the same nine specs): **39 passed / 0 failed** (4.9 min). Full
suite: **169 passed / 0 failed / 2 skipped** (14.8 min). 0 `@silah.test` merchants, `showcase:check` OK (showcase 6
customers / 13 cards, the QA footprint still to clean). Copy, patch, keys and logs deleted; port 3101 free; the live
checkout untouched (2f259dd).

## 4. Deploy

**Deployed 2026-12-20 (ae6ec62)** on the owner's «نعم، ارفع وانشر». No migration; a plain `deploy.sh` run (build id ricxx9g9vq6qAwEMX4wl1, `local http 200`).

Live checks after the deploy: `/`, `/login`, `/admin/login`, `/join/demo-stamp` 200; `/dashboard` 307; a cross-site POST to `/api/issue/demo-stamp` 403; `/api/health` `{"ok":true,"db":true,"scheduler":"running"}`; `silah`, `caddy`, `silah-backup.timer`, `silah-watch.timer` active; 0 warnings and 0 errors in the journal; `npm run showcase:check` OK (8 demo cards, `demo-coupon` by days, showcase merchant trial=false paidUntil=null, 0 `@silah.test`).

## 5. Owner steps after the deploy (3 minutes, your /admin sign-in)

1. /admin › a merchant › «فتح لوحة التاجر كأنك هو» → in the same browser open /admin in another tab and press «خروج» →
   reload the dashboard tab: it asks to sign in (the impersonated session ended with the admin sign-out).
2. /admin › a merchant › «تعديل البيانات»: type the phone as «05…» and save → the row shows «+9665…»; the notice says what
   is no longer confirmed when you changed the phone or the e-mail.
3. /admin/login: type the authenticator code with an Arabic keyboard (٠–٩): it signs in.
