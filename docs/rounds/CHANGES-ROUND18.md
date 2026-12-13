# Round 18: real e-mail (2026-12-13)

The owner wants Twilio for both e-mail and SMS, so e-mail goes through **Twilio SendGrid** (account made and
`silah.win` authenticated the same day: see `CLAUDE.md` §10). **Deployed 2026-12-13 (2783ea1; after-deploy checks green, 0 warnings).** It
**sends nothing until the API key is installed** on the server (`ssh -t silah bash /opt/silah/repo/deploy/set-sendgrid-key.sh`
after the deploy). Plan: `docs/PRODUCT-PLAN-2026-12.md` §11.3, decisions §11.4.

## 1. What was done

| # | Change | Where |
| --- | --- | --- |
| 1 | **E-mail sender.** `sendEmail()` posts to the SendGrid v3 API from `noreply@silah.win` («صِلة») when `SENDGRID_API_KEY` is set; otherwise it only logs (PC, the :3101 test server). Never throws, 10 s timeout. Every send is an `OutboxLog` row (channel `email`) whose body is a summary **without the link** (links carry single-use tokens). Click and open tracking are off, so SendGrid never rewrites the token links. Logs outside development show only `…` + the last 2 characters of the address | `lib/email.ts` |
| 2 | **Branded Arabic templates**: confirmation, password reset, staff invite. Right-to-left, brand v2 (teal header with the logo, gold button with teal text, sand page), table-based and inline-styled for Gmail / Outlook / Apple Mail, plain-text part, merchant-typed names escaped, «رسالة آلية من صِلة، لا تردّ عليها.» footer | `lib/emailTemplates.ts` |
| 3 | **Confirmation link at sign-up.** Sent after the response (`after()`), so sign-up is not slower. Token kind `verify` in `AuthToken` (only the SHA-256 stored, 72 hours, single use, a new link retires the old one). `/verify-email?token=` posts the token from the browser (a mail scanner that only fetches the link confirms nothing); a second click says «مؤكَّد من قبل» | `api/auth/signup`, `lib/auth.ts` (`createVerifyToken`, `consumeVerifyToken`), `api/auth/verify`, `app/verify-email`, `components/auth/VerifyEmail.tsx` |
| 4 | **Cards go live only after confirming** (decision 3). The first activation (inactive → active) answers 403 with the reason while the e-mail is unconfirmed; the dashboard keeps working. A paused card resumes without it. **Only while e-mail delivery is on**: nobody is asked to click a link that was never sent | `lib/email.ts` (`mustConfirmEmail`), `api/cards/[id]/status` |
| 5 | **Dashboard strip** «أكّد بريدك الإلكتروني لتستطيع تفعيل بطاقاتك…» with «أعد إرسال الرابط» (3 per account per hour) | `components/dash/ConfirmEmailStrip.tsx`, `dashboard/layout.tsx`, `api/auth/verify/resend` |
| 6 | **Password reset by e-mail again.** With delivery on, «نسيت كلمة المرور» sends the account a 30-minute link (suspended accounts get none) and the page and answer say so; still the same answer for any address, after the response, 3 per address per hour. With delivery off, the round 16 Telegram alert to the owner stays | `api/auth/forgot`, `forgot-password/page.tsx` |
| 7 | **Staff invite by e-mail too.** A new staff member also gets the invite e-mail (scanner link and their sign-in e-mail, never a password); the panel says «أرسلنا رسالة الدخول إلى بريد الموظف…» and keeps copy / WhatsApp | `dashboard/managers/actions.ts`, `ManagersClient.tsx` |
| 8 | **/admin: «تأكيده يدويًا»** on a merchant whose e-mail is unconfirmed (after checking the address another way); audited as «تأكيد البريد يدويًا». The confirmation date is shown | `admin/(panel)/actions.ts` (`markEmailVerified`), merchant page, audit labels |
| 9 | **Key install script**: asks for the key hidden, checks with SendGrid that it may send mail, stores `SENDGRID_API_KEY` in `.env.local`, restarts, sends a test e-mail (default to `hello@silah.win`, which forwards to the Silah inbox) | `deploy/set-sendgrid-key.sh` |
| 10 | Tests: `tests/unit/round18.test.ts` (12 checks: templates, escaping, no password); e2e «round 18: sign-up logs a confirmation e-mail without its link; the link confirms once». The test server and the e2e run now `unset SENDGRID_API_KEY` so a run never e-mails `@silah.test` addresses | `tests/`, `app/docs/DEPLOY.md` |

## 2. Not done, and why

| Item | Why | Next |
| --- | --- | --- |
| **The API key** | Keys go in on the server only, by the owner | Make a restricted key (Mail Send only), then `ssh -t silah bash /opt/silah/repo/deploy/set-sendgrid-key.sh` |
| ~~**Privacy policy text**~~ **done 2026-12-13** (owner: "Yes, add it"; `POLICY_VERSION` 2026-12-13) | The owner approves legal text. Proposed line for «مع من نشارك البيانات»: «نرسل رسائل الحساب (تأكيد البريد وإعادة تعيين كلمة المرور ودعوة الموظفين) عبر مزوّد خدمة بريد إلكتروني يعالج الاسم والبريد نيابةً عنا فقط ووفق تعليماتنا.» Generic, like the hosting line (rule 14) | Owner's yes, then add it and bump `POLICY_VERSION` |
| **Sign-up still says «هذا البريد مسجّل مسبقًا»** (enumeration, round 11 M6) | Decision 3 (the dashboard opens right after sign-up) cannot hide which e-mails exist: a new e-mail opens the dashboard, a taken one cannot. Hiding it means "check your e-mail" for everyone before the dashboard. Rate limit (20 per address per hour) stays | Owner's call; recommended: keep as is |
| Verify "Email Integration" on the «صلة» Verify service | Only needed for e-mail codes through Twilio Verify; this round sends links directly | Round 19, if e-mail codes are wanted |
| `Reply-To` | Replies to `noreply@silah.win` bounce (no route). `hello@silah.win` could be the Reply-To, but showing it is the owner's call | Owner's call |

## 3. Verification

- PC: `npx tsc --noEmit` and `npx eslint` clean; `tests/unit/round18.test.ts` 12/12.
- The three e-mails rendered and checked in a browser (logo, RTL, gold button, link fallback).
- Server (copy of the live checkout + this patch, `/tmp/r18-results.log`): unit 9/9 files (incl. round18 12/12); desktop e2e **86 passed / 0 failed / 2 skipped** (7.8 min, 2026-12-13, with the new round 18 spec); 0 `@silah.test` merchants left; the copy and the /tmp files deleted; live site 200, 0 warnings.
- **Key installed 2026-12-13:** restricted SendGrid key «silah-server» (Mail Send only) installed with `deploy/set-sendgrid-key.sh`; SendGrid accepted it and the test e-mail to hello@silah.win (202). Silah restarted; live pages 200, 0 warnings. E-mail is live.
