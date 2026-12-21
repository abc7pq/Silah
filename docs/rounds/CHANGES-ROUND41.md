# Round 41: the third defect hunt (owner: «ابدأ بحث جديد بعدسات جديدة», 2026-12-21)

A third hunt after round 40 went live, with seven lenses neither earlier hunt used: accessibility and RTL, time and
calendars, performance at growth, the authorization matrix route by route, data lifecycle, wallet protocol conformance,
and hostile or unusual input. Each finding was refuted by an independent agent: **42 findings, 35 confirmed, 7 partly,
0 refuted**, written up for the owner in `docs/REVIEW-2026-12-21C-HUNT.md` (Arabic). Everything is fixed here (CLAUDE.md
rule 18). No migration.

The fixes were written by six agents in parallel, each owning a disjoint set of files (UI and accessibility; lists,
segments and search; jobs, sync and erasure; auth and admin; customers and money; wallet protocol). Their cross-file
leftovers were closed by the main session. The adversarial review then looked especially for seams between the agents.

## 1. What was done (ids as in the hunt report)

| Id | Change | Main files |
| --- | --- | --- |
| A11Y-1 | The join button colour comes from real contrast: `readableAccent(bg)` keeps the merchant's hue and darkens it until white text reads at 4.5:1 (gold `#D9A441` → `#94702C`) | `components/ui/color.ts`, `join/[slug]/page.tsx` |
| A11Y-2 | Web-card labels use `mutedOn(text, bg)` (4.6:1) instead of opacity, like the Apple pass; the join header too | `customer/Pass.tsx`, join page |
| A11Y-3 | A non-blocking contrast line under the builder's colours (text on the card background and on the strip) with «استخدم لونًا مقروءًا للنص» | `builder/StepDesign.tsx`, `ui/color.ts` |
| A11Y-4 | English cards: «Name», «Valid until», «No expiry» from the card language, `lang="en"` on the pass roots, Arabic parts kept `lang="ar"` | `customer/Pass.tsx`, join page, details page |
| A11Y-5 | Builder errors tied to their fields (`aria-invalid`, `aria-describedby`, shared `errId` / `errA11y`), focus moves to the first invalid field after a refused step; `Err` announces only when `live` | `builder/ui.tsx`, `StepInfo.tsx`, `StepSettings.tsx`, `PromotionModal.tsx`, `dash/CardBuilder.tsx` |
| A11Y-6 | Kiosk: a keyboard / assistive click opens the exit password prompt (a pointer still needs the long press), the error overlay stays a button with an inner alert, the exit-password error is announced | `scanner/Kiosk.tsx` |
| A11Y-7 | The join photo field's error is tied to the input and announced | `customer/JoinForm.tsx` |
| TIME-1 | Stamp life ends at the end of the Riyadh day the card prints | `lib/cardModel.ts` |
| TIME-2 | A membership awaiting activation sends no expiry events and shows «بانتظار التفعيل» on the profile and the scanner | `lib/pushRules.ts`, scheduler select, profile, `scanner/CardScreen.tsx` |
| TIME-3 | The Ramadan preset ends the day before 1 Shawwal (29-day Ramadans 1448–1450) | `lib/hijri.ts` |
| TIME-4 | Trials end at the end of a Riyadh day (sign-up and /admin extension); days left are Riyadh calendar days | signup route, admin actions, `lib/access.ts` |
| TIME-5 | Age groups on the Riyadh calendar with month and day, and from `Customer.birthday` too | `dashboard/stats.ts` |
| PERF-1 | The customers list filters, counts and pages in SQL where the rules are exact; full rows only for the page shown; custom-field keys and source options read in the database | `customers/query.ts`, `lib/segments.ts`, customers page |
| PERF-2 | The export groups cards by customer once | export route |
| PERF-3 | Card-scoped sum rules are exact SQL (the weekly «close to a reward» is a COUNT) | `lib/segments.ts` |
| PERF-4 | Erasures are one set-based statement each; wallet passes are voided only after the delete commits | `lib/scheduler.ts`, `customers/[id]/data.ts` |
| PERF-5 | Wallet fan-outs are fed to the queue in pages, never dropped; a scan sync goes to the front | `lib/wallet/sync.ts` |
| PERF-6 | Due jobs are picked fairly per merchant (`row_number() OVER (PARTITION BY merchantId)`) | `lib/scheduler.ts` |
| PERF-7 | The import and the bulk issue create cards in chunks under one lock per chunk | `dashboard/customers/actions.ts` |
| LC-1 | «استعادة البطاقة» on the customer profile for a removed card; a single issue says the card was removed (not «يملك مسبقًا»); the bulk issue and the import count removed cards apart | customers actions, profile, `CustomerTable.tsx` |
| LC-2 | The nightly prune deletes only an unconfirmed account that is completely empty (no card, customer, staff, location or subscribe request), after the trial and its grace days; each deletion is an `AdminAudit` row «حذف تلقائي لحساب فارغ» | `lib/scheduler.ts`, admin audit page |
| LC-3 | A scheduled message held more than 48 h while the account is stopped ends «لم تُرسل» | `lib/scheduler.ts`, `lib/sendGuard.ts` |
| LC-4 | Deleting a card deletes its holders' send-log rows | `api/cards/[id]/route.ts` |
| LC-5 | A locked account's passes keep their locations; activation and unsuspend re-sync the holders | `wallet/locations.ts`, `lib/subscriptions.ts`, admin actions |
| AUTHZ-1 | E-mail, password and 2FA changes retire outstanding reset / confirmation links (`retireAuthTokens`) | `lib/auth.ts`, admin actions, dashboard actions |
| AUTHZ-2 | A kiosk session is never the owner | `lib/auth.ts` |
| AUTHZ-3 | No kiosk is started (or exited into a scanner session) from a dashboard opened from /admin; the genuine signed marker is checked | kiosk and verify routes |
| AUTHZ-4 | A kiosk reads an empty «آخر العمليات» | recent route |
| INPUT-1 | Money fields read «12,5» as 12.5, «1,200» as 1200 and refuse an ambiguous comma; the scanner shows the value it will send («سيُسجَّل / سيُخصم / سيُشحن 12.50 ر.س») | `lib/digits.ts`, `scanner/CardScreen.tsx` |
| INPUT-2 | Excel scientific phones are refused with their own line; a `+` only first; dashboard phones stored like the join route | `components/customers/phoneInput.ts`, customers actions, `HeaderActions.tsx` |
| INPUT-3 | `noLinks()` removes anything shaped like a domain or an e-mail, applied to the name in the confirmation and reset e-mails | `lib/emailTemplates.ts` |
| INPUT-4 | `{customerFirstName}` keeps compound names («عبد الله», «أبو بكر»), and «عميل» becomes «عميلنا»; the kiosk greeting too | `lib/phone.ts`, `messages/audience.ts`, Kiosk |
| INPUT-5 | `arabicFold()` (أ/إ/آ/ٱ→ا, ة→ه, ى→ي, ؤ→و, ئ→ي, tatweel, diacritics) in the dashboard search, name rules and the scanner search (SQL `translate`, the 10 most recent matching cards) | `lib/phone.ts`, `lib/scanner.ts`, `customers/query.ts`, `lib/segments.ts` |
| INPUT-6 | Grapheme-safe length caps in the wallet payloads and the icon letter | `lib/wallet/text.ts`, `apple.ts`, `google.ts`, `images.ts` |
| INPUT-7 | The two builder digit fields keep Arabic-keyboard digits (`digitFilters.ts`); `parseMultiRewards` reads them too | `builder/digitFilters.ts`, `StepInfo.tsx`, `cardModel.ts` |
| INPUT-8 | `cleanName` removes invisible fillers and treats a name with no letter or digit as empty; applied to card, business and staff names | `lib/phone.ts`, `cardApi.ts`, signup, managers actions |
| WALLETPROTO-1 | Google's «del» callback clears the «google» word; the state comes back from the remaining evidence | Google callback route, `wallet/state.ts`, `google.ts` |
| WALLETPROTO-2 | A repeated identical wallet message still changes the Apple field (an invisible mark toggles), so the lock-screen note shows | `wallet/sync.ts`, `wallet/content.ts` |
| WALLETPROTO-3 | Google hero URLs are signed (HMAC under the session secret); a valid signature skips the serial guard and has a wide per-address ceiling; a missing or foreign card answers 404, never an empty grid | `google.ts`, image route |
| WALLETPROTO-4 | Before each Google message the object keeps at most its newest 8 messages | `google.ts` |
| WALLETPROTO-5 | The Apple «passesUpdatedSince» tag is conservative (`min(last, now − 5 s)`) | registrations route |
| WALLETPROTO-6 | A Code 128 pass carries a QR fallback, so Apple Watch shows a barcode | `apple.ts` |

Tests: six unit files `tests/unit/round41-{a,b,c,d1,d2,e}.test.ts` (245 checks), `access.test.ts` updated to the calendar
days, and `tests/e2e/round41.spec.ts` (5 tests: AUTHZ-1 token retirement through the settings page; INPUT-5 folded search,
AUTHZ-4 empty kiosk history and AUTHZ-2 kiosk cannot pause; LC-1 restore from the profile; LC-3 a held message older
than 48 h ends skipped while a recent one waits; WALLETPROTO-3 a wrong signature is a 404). Updated: `round31.spec`
(an unknown serial is a 404), `round34.spec` (a deleted card's log rows are deleted), `round36.spec` (the kiosk may not
pause; the owner pauses).

## 2. Not done

Nothing is deferred. One check needs a live object: WALLETPROTO-4 assumes Google returns messages oldest first and
accepts a PATCH of `messages`. The code never fails a send on it (the message call is best effort), and the first real
Android customer's object will show it: add 11 messages, read the object back, expect at most 9 with the newest last.
It is on the owner phone checks list (CLAUDE.md §10). The dashboard `NumberInput` still drops a comma while typing, but it
shows the result in the field (nothing silent); the silent case was the scanner's plain field, fixed above.

## 3. Verification

PC: `npx tsc --noEmit` and `npx eslint src tests` clean; `npm run test:unit` **all 32 files passed**.

### Adversarial review (Workflow: 4 lenses + a refuter each; 8 agents)

26 findings, 20 confirmed, 6 partly, 0 refuted, **all fixed**:

| Id | What was wrong | Fix |
| --- | --- | --- |
| SQL-1 / R41-REG-2 (medium) | the folded name search took an arbitrary 200 customers before ordering, so a common name could hide today's regular | one SQL over the merchant's cards ordered by last visit, the 10 most recent |
| R41-REG-1 (medium) | end-of-day trials with the old `ceil` counter said 15 days for a fresh 14-day trial | days left are Riyadh calendar days, at least 1 while running |
| R41-SEC-1 (partly) | a signed hero URL skipped every rate limit, and a signed URL is not a secret | a wide per-address ceiling (600 a minute) stays on the signed path |
| UI-1 (medium) | a refused promotion save became silent to a screen reader once `Err` stopped being an alert | the save message is `role="alert"` |
| R41-TEST-1 / TEST-2 (medium) | some unit checks tested copies; no e2e for the database paths | the StepInfo filters live in `digitFilters.ts` and the test imports them; `round41.spec.ts` added |
| SQL-2 | source filter options listed values no row matches | one value per customer, the one the rows carry |
| UI-2 | a dangling `aria-describedby`; `Num` never got its error id | ids wired |
| UI-3, UI-4 | Arabic barcode labels read with an English voice; the card name still used opacity | `lang="ar"` on the barcode area; the muted colour |
| UI-5 / R41-REG-6 | the Excel line showed with an unrelated «تفعيل» link | its own line in the import dialog |
| UI-6 / R41-REG-5 | the prune audit row showed the raw word «prune» | «حذف تلقائي لحساب فارغ» |
| UI-7 | the bulk issue counted removed cards as held | counted apart with a restore sentence |
| UI-8 (partly) | a double tap on restore replaced the success text | the success text stays |
| UI-9, UI-10, UI-11 | button label, money format and verb of the preview, kiosk exit name | worded to what each does |
| R41-REG-3 (partly) | the deletion sentence said 14 days and any account without a card | «يُحذف الحساب تلقائيًا بعد انتهاء التجربة بـ 3 أيام إن لم يُؤكَّد البريد وبقي بلا بطاقات ولا عملاء.» |
| R41-REG-4 (partly) | the kiosk guards trusted the marker cookie's presence | the genuine signed marker (`impersonatedMerchantId`) |
| R41-SEC-2 (partly) | the hero key had no production guard for a missing secret | throws in production like `auth.ts` |
| R41-TEST-3, TEST-4 | a stale comment; the perf reference kept the old age rule | updated |
| DOC-1 (partly) | the round's docs | this report and the docs listed below |

### Server run 1 (the agents' code, before the review fixes; copy `/opt/silah/r41`, 07:58–08:23Z)

Unit **all 32 files passed**; wallet selftest ✓; preflight apple READY · google READY; focused 65 / 1 / 2 skipped; full
**168 / 2 / 2 skipped** (4 did not run); 0 `@silah.test`; showcase OK. The two failures: `round36.spec` M13 paused the
program from the kiosk tablet's own session, which AUTHZ-2 now refuses on purpose (the spec now asserts the refusal and
pauses as the owner); `landing.spec` «جرّبها» dialog, the flake round 39 also saw once (nothing in this round touches the
landing page; run 2 includes the spec).

### Server run 2 (final code + `round41.spec`; copy `/opt/silah/r41b`, 08:23–08:55Z)

Unit **all 32 files passed**; selftest ✓; preflight READY / READY; focused (incl. `round41`, `landing`, `round28`) 68 / 2;
full **169 / 2 / 2 skipped** (8 did not run: the rest of the two serial files); `landing.spec` passed; 0 `@silah.test`;
showcase OK. Both failures were test defects, not product bugs: `round36.spec` M13 also re-activated the program from the
kiosk session (refused by AUTHZ-2; now done as the owner), and the new AUTHZ-1 test signed up a merchant that was not
onboarded, so the onboarding window covered the settings form (now marked onboarded, LC-1 too).

### Server run 3 (the two spec fixes; copy `/opt/silah/r41c`, 08:58–09:02Z)

Unit all 32 files passed; selftest ✓; preflight READY / READY; `round36.spec` + `round41.spec` **10 / 0**; 0
`@silah.test`; showcase OK. Every copy and /tmp file deleted, the live checkout untouched (9fa4bbb + docs f9d9816).

## 4. Deploy

**Deployed 2026-12-21 (530064c)** on the owner's «ارفع و انشر», one run of the installed root script: no `NOTE`
(`deploy/` untouched), `npm ci` skipped, build ok, no pending migration, health ok, no `== ROLLBACK`, no leftovers
(`.next.old`, `.next.failed`, `.node_modules.old` absent). Live: `/`, `/login`, `/admin/login`, `/join/demo-stamp` 200;
`/dashboard` 307; cross-site POST 403; `/api/health` `ok:true`, scheduler running; a 5 MB POST 413; 0 warnings in the
journal; the four services active; `showcase:check` OK, 0 `@silah.test` merchants.

## 5. Owner steps after the deploy

None. The «استعادة البطاقة» button is new behaviour on the customer profile. Customers still restore a removed card
themselves only from their original phone, and the merchant can now do it at the counter after checking the person. Say
so if you do not want that button.
