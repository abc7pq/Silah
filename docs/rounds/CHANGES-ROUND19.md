# Round 19: phone confirmation and two-step sign-in (2026-12-13)

Plan: `docs/PRODUCT-PLAN-2026-12.md` §11.3; decisions §11.4 (4: 2FA optional for business owners, authenticator app or
SMS, backup codes, owner reset on `/admin`; 5: SMS only for phone confirmation and 2FA). Twilio side made the same day:
Verify service «صلة» in the owner's main account (`CLAUDE.md` §10). **Deployed 2026-12-13** after the owner's yes (migration applied to production first; advisors: only the usual INFO notes). SMS stays hidden until the Twilio key is installed.

## 1. What was done

| # | Change | Where |
| --- | --- | --- |
| 1 | **Migration** `20261213120000_two_factor`: six new `Merchant` columns with defaults (`phoneVerifiedAt`, `twoFactor`, `totpSecret`, `totpLastStep`, `backupCodes`, `twoFactorVersion`). Additive only, safe while the old build serves | `prisma/` |
| 2 | **SMS sender** through Twilio Verify (Twilio holds and checks the code, picks the sender, blocks SMS-pumping). Arabic (`Locale=ar`), Saudi mobiles only, 10 s timeout, never throws, `OutboxLog` row without the code. Without the four `TWILIO_*` values every SMS option is hidden | `lib/sms.ts` |
| 3 | **Two-step sign-in**: after the password, no session is opened; a signed 10-minute challenge cookie (tied to `sessionVersion` and `twoFactorVersion`) leads to the code step. Accepts an authenticator code (each accepted once: `totpLastStep`), an SMS code, or a backup code (used up with a conditional write, so two racing requests cannot both pass). 10 wrong codes per account per 15 minutes end the challenge | `lib/twoFactor.ts`, `api/auth/login`, `api/auth/login/2fa`, `api/auth/login/2fa/sms` |
| 4 | **Code step on /login**: code field, «تذكّر هذا الجهاز 30 يومًا» (on by default), «استخدم رمزًا احتياطيًا», «أرسل الرمز مرة أخرى» for SMS, what to do if the phone and the codes are lost. Signing in with a backup code opens the settings with how many are left | `components/auth/TwoFactorStep.tsx`, `AuthForm.tsx` |
| 5 | **«الأمان» in «الإعدادات الشخصية»**: confirm the phone by SMS; turn on with an authenticator app (QR + key, then a code and the password) or with SMS (confirmed Saudi mobile + password); 10 backup codes shown once (copy button); new backup codes; turn off (password; ends other sessions). The authenticator shows the account as «صلة» (Arabic first) | `components/dashboard/SecuritySection.tsx`, `api/account/[action]` |
| 6 | Secrets: the authenticator secret is stored AES-256-GCM sealed (key derived from `AUTH_SECRET`); backup codes only as salted SHA-256; the setup secret waits in a sealed 15-minute cookie, not the database | `lib/twoFactorCore.ts`, `lib/auth.ts` (`purposeKey`) |
| 7 | **No way around it**: the scanner's owner login refuses a password alone when 2FA is on (open it from the signed-in dashboard); a password reset link no longer signs a 2FA account in (it goes to /login, then the code); changing the phone that receives SMS sign-in codes is refused until SMS 2FA is off; a changed phone loses its confirmation | `api/scanner/login`, `api/auth/reset`, `ResetForms.tsx`, `dashboard/actions.ts` |
| 8 | «تسجيل الخروج من كل الأجهزة الأخرى» and the admin «إنهاء كل الجلسات» also forget remembered devices (`twoFactorVersion`) | `dashboard/actions.ts`, `admin/(panel)/actions.ts` |
| 9 | **/admin**: the merchant page shows «الجوال مؤكَّد» and «التحقق بخطوتين» with «إيقافه (إعادة ضبط)» (audited as «إيقاف التحقق بخطوتين»), for an owner who lost the phone and the codes, after checking who is asking | admin merchant page, `resetTwoFactor` |
| 10 | **Key script** `deploy/set-twilio-keys.sh`: Account SID, API key SID + hidden secret, Verify SID; checked with Twilio; stored; restart; optional test SMS | `deploy/`, `app/docs/DEPLOY.md` › SMS codes |
| 11 | Tests: `tests/unit/round19.test.ts` (14 checks); e2e `two-factor.spec.ts` (setup with wrong code / password, sealed secret, code step in the UI, backup code once, replay of a used backup code, remembered device, scanner owner login refused, turn off ends the old challenge; SMS hidden without Twilio; cross-site refused). Test servers unset the Twilio secret | `tests/` |

## 2. Not done, and why

| Item | Why | Next |
| --- | --- | --- |
| **Twilio API key** | Keys go in on the server only, by the owner | Create the API key, then `ssh -t silah bash /opt/silah/repo/deploy/set-twilio-keys.sh` |
| ~~**Privacy policy line for SMS**~~ **done 2026-12-13** (owner: "Yes, add it"; `POLICY_VERSION` 2026-12-13b) | Legal text needs the owner's yes. Proposed (generic, rule 14): «نرسل رموز التحقق إلى جوال صاحب الحساب (تأكيد الرقم والدخول بخطوتين) عبر مزوّد خدمة رسائل نصية يعالج رقم الجوال نيابةً عنا فقط ووفق تعليماتنا.» | Owner's yes, then add it and bump `POLICY_VERSION` |
| Phone confirmation **at sign-up** | Decision 3 opens the dashboard right after sign-up; confirming in «الأمان» keeps sign-up one step. The plan's "at sign-up" becomes "from the settings" | Owner's call |
| SMS-only sign-in, SMS to customers | Owner decision 5: no | — |
| English locale ("Silah" in English messages) | The dashboard is Arabic only; every SMS goes out with `Locale=ar` | When an English dashboard exists |

## 3. Verification

- PC: `npx tsc --noEmit` and `npx eslint` clean on every changed file; `tests/unit/round19.test.ts` 14/14.
- Migration `20261213120000_two_factor` applied to production 2026-12-13 (owner: "Yes"); Supabase advisors: only the usual "RLS enabled, no policy" INFO notes.
- Server, copy of the live checkout + this patch: unit 10/10 files; full desktop e2e 87 passed / 1 failed / 2 skipped. The failure was the new spec itself (the first-run onboarding window covered the button; then its alert selector also matched Next's route announcer); both fixed in the test, and the auth specs re-run: two-factor + auth-account + lockout **13/13 passed**. 0 `@silah.test` merchants left; the copy deleted.
- **Key installed 2026-12-13:** restricted Twilio key «silah-server» in the owner's main account, Verify only (service read, verification create, verification-check create), installed with `deploy/set-twilio-keys.sh`; Twilio answered with the service name «صلة» and the test code was sent. Silah restarted; live pages 200, 0 warnings. SMS is live.
