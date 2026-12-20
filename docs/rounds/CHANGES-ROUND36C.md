# Round 36c: Latin-only credentials + a real gear icon (owner, 2026-12-20)

Owner (2026-12-20, with a screenshot of the sign-up password box): «الواحد يقدر يحط الباسوورد عربي ليش؟؟ حل هذي
المشكلة وكل شي نفسها بعد», then, with a screenshot of the dashboard sidebar: «ليش علامة الاعدادات كذا؟». Decision taken
in this round: **passwords and account e-mails are Latin only** (printable ASCII, no leading or trailing space), on every
path that creates or changes them; nothing is re-validated at login. The settings icon, a circle with eight rays that
read as a sun / brightness icon, is now a cog. No migration.

## 1. What was done

| Item | Change | Files |
| --- | --- | --- |
| **Rule** | New pure `src/lib/latin.ts`: `hasNonLatin`, `passwordCharsProblem` (→ «كلمة المرور بالحروف الإنجليزية والأرقام والرموز فقط، لا بالعربية» or «كلمة المرور لا تبدأ ولا تنتهي بمسافة»), `emailProblem` + `ACCOUNT_EMAIL_RE` (ASCII local part and dotted domain; → «البريد الإلكتروني بالحروف الإنجليزية فقط، مثال: …» or «البريد الإلكتروني غير صحيح، مثال: …»), `PASSWORD_HINT` («8 أحرف على الأقل، بحروف إنجليزية أو أرقام أو رموز، لا بالعربية»). `passwordProblem()` applies the character rule after its length check, so every caller (forms, routes, server actions) gets the same answer | `src/lib/latin.ts` (new), `src/lib/passwordPolicy.ts` |
| **Passwords: every creation / change path** | Sign-up route and form, reset route and form, the owner's «الإعدادات الشخصية» (new codes `error=latin` / `error=space`), the staff form and its server action, /admin «كلمة مرور جديدة» for the owner and for staff (new notices `pw_latin` / `pw_space`, red). The sign-up, reset and staff forms flag an Arabic letter **while typing** and clear the message as soon as the text is Latin again. Login, scanner login, kiosk exit and /admin login never validate a stored password | `api/auth/signup`, `api/auth/reset`, `dashboard/actions.ts`, `settings/personal/page.tsx`, `managers/actions.ts`, `ManagersClient.tsx`, `admin/(panel)/actions.ts`, `Pager.tsx`, `AuthForm.tsx`, `ResetForms.tsx` |
| **Account e-mails** | Sign-up (route + form, live hint), the staff form + action, /admin «حفظ» of a merchant: ASCII only. An EXISTING address is not re-validated: the login form checks presence only, the forgot route and form keep the old lenient shape check (a lookup), a staff row or a merchant saved with an unchanged e-mail passes. Customer e-mails (join form, customer profile) are unchanged on purpose | same files + `api/auth/forgot` |
| **Hints** | One constant `PASSWORD_HINT` under every new-password box (sign-up, reset, staff placeholder, /admin label, personal page); `lang="en"` on the sign-up / reset / admin boxes (not on boxes whose placeholder is Arabic) | as above |
| **Gear icon** | `Icon.tsx` `gear` redrawn as a cog (after Feather Icons, MIT, credited in the file header); used by the sidebar, the phone bar's «المزيد», the customers table / filter bar and the scanner menu | `src/components/Icon.tsx` |
| **Tests** | `tests/unit/latin-credentials.test.ts` (29 checks), `tests/unit/round14.test.ts` (an Arabic password is now refused), `tests/e2e/latin-credentials.spec.ts` (2 tests: API + live hints on sign-up, login not re-validated; reset link, personal page, staff form) | |
| **Docs** | README (credentials paragraph), SPEC §2, GLOSSARY-AR (the two sentences + the hint), CLAUDE.md owner decision, PROJECT-STATE | |

## 2. Not done / decisions left

- **The RFM segments page** («الإعدادات › شرائح العملاء», 9 cards with frequency / recency ranges): the owner asked
  what it is for. It edits the 9 bands that drive the customers list pills and filters, the dashboard section «شرائح
  العملاء» and the 9 «تغيّر شريحة RFM» automation blocks; the defaults already cover a café. Options for the owner in the
  closing message (hide the page and keep the defaults, or redesign it); nothing changed in this round.
- Customer e-mails stay as they were (a customer's address on the join form may hold any script; nothing is e-mailed
  to customers).
- In Chrome a `type="email"` box converts an Arabic **domain** to its ASCII (punycode) form before the app sees it, so
  such an address is stored in ASCII and accepted; an Arabic local part is refused as intended (review LC-C-3).
- The platform owner's own `/admin` password (`npm run admin:setup`) is outside the rule.

## 3. Verification

### Adversarial review (Workflow: 3 lenses + a refuter each, 6 agents, ~10 min)

21 raw findings, 14 confirmed or partly, the rest confirmations of the change's guarantees («every hashing path is
guarded», «no login path re-validates», «no existing test uses a value the rule refuses», «the seed and the showcase are
unaffected»). Fixed before server run 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| LC-C-2 / R-2 / T-3 | low | The login form, the forgot route, the staff edit and /admin «حفظ» re-validated an EXISTING e-mail with the stricter rule (the task said existing credentials are not re-validated) | Login: presence only, live hint sign-up only; forgot route + form: the old lenient check; staff action / client and /admin skip the check when the e-mail is unchanged |
| LC-C-1 / R-1 / T-2 | low | The staff form's live error never cleared when the text became Latin again (and the e2e assertion shared a phrase between the two sentences) | `set()` clears the field's own error; the spec asserts the exact e-mail sentence and the clear-then-return cycle |
| LC-R-4 / C-5 | low | Four wordings for one idea; a trailing-space password was told «لا بالعربية»; the admin notice `pw_latin` was not red | Two codes everywhere (`latin` / `space`, `pw_latin` / `pw_space`), every notice built from the constants, both in the red list |
| LC-R-3 | nit | The hint read as a recipe («letters AND digits») and was a literal in two places | `PASSWORD_HINT` as a restriction, imported everywhere |
| LC-R-5 | nit | «.» appended after an example address | Dropped for the e-mail sentences |
| LC-R-6 | low | The cog is Feather's glyph; the file header said «original set» | Credit line in the header |
| LC-C-4 | nit | `lang="en"` on boxes with an Arabic placeholder (screen readers) | Removed there |
| LC-T-1 | low | The first `fill` on /signup and /reset-password could land before hydration | Retried in `toPass` |
| LC-R-8 | low | Docs: the owner decision was not in CLAUDE.md, no round report | This file, CLAUDE.md, PROJECT-STATE |

PC after the fixes: `npx tsc --noEmit` exit 0, `eslint` on the changed files exit 0, unit 29 / 29 and round14 45 / 45.

### Server run 1 (first draft; copy `/opt/silah/r36l`, 03:41Z)

Unit: all 22 files passed. Focused (latin-credentials, auth-account, permissions, design-rules, dashboard-polish):
**20 passed / 1 failed**, the failure in the new spec itself: on «الإعدادات الشخصية» `getByRole("alert")` matched two
elements (the page's error box and Next's route announcer, also `role="alert"`); the spec now picks the box by its text
and scopes the staff-form alerts to the dialog. Full suite: **156 passed / 1 failed (the same) / 2 skipped** (12.7 min);
0 `@silah.test`, showcase OK.

### Server run 2 (final code; copy `/opt/silah/r36l2`, 04:00–04:19Z)

Unit: all 22 files passed. Focused: **21 passed / 0 failed** (latin-credentials 2/2). Full suite: **157 passed / 0 failed / 2
skipped** (12.9 min). 0 `@silah.test` merchants, `showcase:check` OK. Copy, patch, keys and logs deleted; port 3101
free; the live checkout untouched (bd21e58).

## 4. Deploy

**Deployed 2026-12-20 (a9a71a0)** on the owner's «نعم، ارفع وانشر»: `deploy.sh` pulled bd21e58 → a9a71a0, `npm ci`, build, no
pending migrations, swap + restart, `local http 200`. Live checks: `/`, `/login`, `/signup`, `/admin/login`,
`/join/demo-stamp` 200; `/dashboard` and `/dashboard/settings/personal` 307 → /login; cross-site POST 403; a same-origin
sign-up with an Arabic password answers 400 «كلمة المرور بالحروف الإنجليزية…» and with an Arabic e-mail 400 «البريد
الإلكتروني بالحروف الإنجليزية فقط…» (no row created: `showcase:check` still 0 `@silah.test`); the sign-up HTML carries the
new hint; the client bundles carry the cog path and not the old eight-ray one; health ok; 4 services active; 0 warnings
and 0 errors in the journal; showcase OK.

## 5. Owner steps after the deploy (2 minutes)

1. silah.win/signup: type an Arabic word in «كلمة المرور»: the red sentence appears at once; type English: it goes.
2. The dashboard sidebar: the settings icon is a cog.
