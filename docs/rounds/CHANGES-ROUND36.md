# Round 36: scanner + kiosk (plan v2, review 2 findings M13, L23, M14, L20, L21, L25)

Owner: «ابدأ» (2026-12-20) after round 35. The «الماسح والكشك» round of `docs/PLAN-2026-12-REVIEW2-FIXES.md` §3
(findings from `docs/REVIEW-2026-12-19B-FLOWS.md`): the customer-facing kiosk accepts the code printed under the
barcode and speaks to the customer; the kiosk screen opens only when the server says this device is a kiosk; the
continuous-scan cooldown compares what the camera actually read; wrong passwords on the shop tablet never lock the
owner out of /login; a queued offline operation never slips under the card's latest row. No migration.

## 1. What was fixed

| Finding | Fix | Files |
| --- | --- | --- |
| **M13** (the kiosk refused the code printed under the barcode) | Since round 17C every pass carries a 12-character scan code (letters and digits) and the kiosk told the customer to type «رقم البطاقة» but accepted 12 digits only. New pure `kioskTypedCode()`: the scan code in any case, with dashes or spaces, Arabic-Indic digits allowed, **or** the legacy 12-digit serial; anything else (a name, a phone, a partial code) is refused with «أدخل رمز البطاقة كاملًا» and the kiosk never searches. The box lost `inputMode="numeric"`, gained `autoCapitalize="characters"`, placeholder «أو أدخل رمز بطاقتك», label «رمز البطاقة». The scan-code shape moved to `src/lib/scanCode.ts` (no `node:crypto`, so the client kiosk can import it; `lib/ids.ts` re-exports) | `src/lib/kiosk.ts` (new), `src/lib/scanCode.ts` (new), `src/lib/ids.ts`, `components/scanner/Kiosk.tsx` |
| **L23** (the kiosk read the cashier's hints to the customer) | A blocked card showed `block.hint` («أوقف المالك هذا البرنامج. استأنفه من لوحة التحكم…», «فعّلها من تبويب «صرف»…») to the customer at the tablet. `kioskBlockText(block)` gives the customer's sentence per `block.code`: paused, removed, pending membership («تبدأ عضويتك بعد تفعيلها عند الموظف»), expired, used coupon; every one ends «يُرجى مراجعة الموظف» | `src/lib/kiosk.ts`, `Kiosk.tsx` |
| **M14** (the kiosk screen could run without a kiosk session) | The setup screen saved «active» locally **before** the server answered; a failed `POST /api/scanner/kiosk` (network, 5xx) plus a reload opened the customer-facing screen over the owner's normal session, and the customer could leave it to the dashboard. Now the setup saves only the delay, `startKiosk(delay)` writes «active» after the server said yes, and on load the SERVER session alone decides (`kioskSession`); a stale local flag is overwritten, never trusted | `components/scanner/ScannerApp.tsx`, `Kiosk.tsx` |
| **L20** (the post-confirmation cooldown never matched) | After a confirmed stamp in «مسح متواصل» the code kept for the 4-second cooldown was the card's **formatted** code («ABCD-EFGH-JK23») while the camera reads the raw barcode value («ABCDEFGHJK23»): the same card still in front of the camera was stamped again at once. `lastCode` now keeps the raw read set in `onScan`; `done()` and `queued()` no longer overwrite it | `ScannerApp.tsx` |
| **L21** (kiosk exit burned the owner's login attempts) | The owner-password branch of `POST /api/scanner/verify` reserved attempts under the owner's e-mail from the shop's address: 5 wrong passwords on the tablet locked the owner's /login from the shop for 15 minutes. The branch now reserves under its own key `kiosk:<e-mail>` (same 5 per client / 15-minute discipline, separate counters) with its own sentence «تم إيقاف الخروج من الكشك مؤقتًا…». The 10-per-5-minutes kiosk counter and the manager-password branch are unchanged | `api/scanner/verify/route.ts` |
| **L25** (a queued stamp dated in the past killed «تراجع») | The offline queue sends the operation's real time; a row dated before the card's latest row slipped under it in the history, so neither row was «the last one» and neither could be undone. `clampQueuedAt()`: the queued time is kept unless it is at or before the card's latest row, then the row is dated 1 ms after it. The response's `at` follows | `src/lib/kiosk.ts`, `api/scanner/action/route.ts` |

## 2. Not done

- Rounds 37 (admin + account) and 38 (deploy script) of plan v2.
- The external retest report of 2026-12-20 (`docs/REVIEW-2026-12-20-QA2.md`): the quick group «36b» (SIL-04 copy, SIL-06
  persistent activation error, SIL-07 refresh on return, SIL-11 tour controls, SIL-01 `/seen` hardening + SIL-03 server
  assertion) and the two owner decisions (SIL-02 «بانتظار الشراء», SIL-10 demo labelling + retention) are proposed there,
  not built.
- The undo window still counts from the row's time: a queued operation whose own time is older than 2 minutes and that
  is NOT clamped (no later row on the card) stays non-undoable, as before (the window is a product rule, not this bug).
- The kiosk still shows `block.title` as the heading («انتهت العضوية في …», «البرنامج موقوف مؤقتًا»); only the body text
  changed. The titles are customer-safe.

## 3. Verification

### Adversarial review of the diff (Workflow: 3 lenses + a refuter each, 6 agents, ~10 min)

18 raw findings, 16 confirmed, 1 partly, 1 duplicate. Every confirmed item was fixed before server run 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| C-1 / T-1 | high | The M13+L23 e2e test looked the same card up three times inside the kiosk's default 10-s repeat-scan delay, so the 2nd lookup showed «تم مسح هذه البطاقة قبل لحظات» and the test failed (server run 1 failed exactly there) | The test sets the delay to 0 before starting the kiosk |
| C-2 / T-2 | medium | The L25 test's last case (`at` = 5 s ago «kept as is») contradicted the clamp: the undo had just written an adjust row, so the server moved `at` to that row + 1 ms | `soon` = the card's latest row + 1 ms |
| C-3 / rules-1 / T-4 | medium | `lib/kiosk.ts` imported `cleanScanCode` from `lib/ids.ts` (`node:crypto`), so the client kiosk would have pulled a crypto polyfill into the scanner bundle, defeating the new `scanCode.ts` | Import from `./scanCode` |
| T-3 | medium | After planting a stale «active» and reloading, the test read the flag as soon as the SSR «القائمة» button showed, before the mount effect could rewrite it (a hydration race; the kiosk-count check passed vacuously) | Wait for the effect's `/api/scanner/recent` request, then `expect.poll` the flag |
| rules-3 | medium | The kiosk now asked for the «رمز البطاقة», but the pass, the pass back, the card page and the scanner call the text under the barcode «رقم البطاقة» (the «رمز» is the QR image); «12 حرفًا ورقمًا» was odd Arabic and inaccurate (a code may hold no digit) | Title «أدخل رقم البطاقة كاملا», text «رقم البطاقة 12 خانة من حروف وأرقام، ويظهر أسفل الباركود…», placeholder «أو أدخل رقم بطاقتك», label «رقم البطاقة»; `scanner-r6.spec` back to its original strings; glossary rows for «رقم البطاقة» and «الباركود» |
| rules-2 | low (partly) | «كاملًا» with the mark after lam (WebKit misdraws lam-alef with tanween; the kiosk is often an iPad). The codebase has 28 other such cases, so no rule is enforced | «كاملا», as the old text had it |
| rules-5 | low | `kioskBlockText` detected the pending membership by parsing the title («بانتظار التفعيل») | `Block.pending?: true` set by `blockFor`; the kiosk switches on it |
| rules-6 / C-6 | low | The server's kiosk refusals still said «الرقم التسلسلي» («اكتب رقمها التسلسلي كاملا», «بهذا الرقم التسلسلي»), which a pass made since round 17C does not show | «في الكشك لا يمكن البحث بالجوال أو الاسم. امسح الباركود أو اكتب رقم البطاقة الذي تحته كاملا.» and «بهذا الرقم»; the e2e types a 966-phone and reads it |
| rules-7 / C-5 | low | `clearLoginGuard` (password reset, admin reset) did not clear the new `kiosk:<e-mail>` key: a kiosk-exit lock survived a password reset for the rest of its 15 min | `clearLoginGuard` drops the plain and the kiosk-prefixed keys |
| rules-8 | low | «يُرجى مراجعة الموظف لاستعادتها» promised a staff restore that does not exist (L22: the customer re-joins from the same phone) | «هذه البطاقة أُلغيت. يُرجى مراجعة الموظف.»; the unit test forbids «استعاد» |
| rules-4 | low | README line «the owner-password branch counts toward the login lockout» was now false | Rewritten |
| C-4 | low | `startKiosk` spread the `kiosk` captured at tap time, so an auto-accrue toggle flipped while the request was in flight was overwritten | Functional `setKioskS((k) => …)` |

PC after the fixes: `npx tsc --noEmit` exit 0, `eslint` on the changed files exit 0, `tests/unit/round36.test.ts` 25 / 25.

### Server run 1 (first draft, before the review fixes; copy `/opt/silah/r36`, 02:28Z)

Unit: all 21 files passed (round36 25/25). Wallet selftest: all ✓. Focused (round36, scanner-r6, scanner-counter,
scanner-flow, scanner-owner, round30, auth-account): **38 passed / 1 failed / 4 did not run**, the failure being the
predicted C-1 (round36 M13+L23 at the legacy-serial lookup, the kiosk's repeat-scan delay); the four round36 tests after
it did not run (serial file). Full suite: **150 passed / 1 failed (the same) / 2 skipped / 4 did not run** (13.4 min).
0 `@silah.test` merchants, `showcase:check` OK (8 demo cards, duration expiry, trial=false paidUntil=null, 6 customers · 13
customer cards before the QA clean-up). Copy and temp files deleted.

### Server run 2 (final code; copy `/opt/silah/r36b`, 02:47–03:06Z)

Unit: all 21 files passed (round36 25/25). Wallet selftest: all ✓. Focused (the same 7 spec files): **43 passed / 0
failed** (3.3 min; round36 5/5). Full suite: **155 passed / 0 failed / 2 skipped** (13.4 min). The dev server's log holds
no crypto, resolve or «Module not found» error (the `./scanCode` import is clean in the client bundle); the only lines
are Playwright's aborted-stream notices and the wallet test's own fake-APNs line. 0 `@silah.test` merchants.
`showcase:check` OK (8 demo cards, duration expiry, trial=false paidUntil=null, 6 customers · 13 customer cards · 10
joined in 7 days: the QA footprints are still there, clean-up in `docs/REVIEW-2026-12-20-QA2.md` §3). Copy, patch,
wallet keys and logs deleted; port 3101 free; the live checkout untouched (d7cb582).

PC after the review fixes: `npx tsc --noEmit` exit 0, `eslint` on the changed files exit 0, unit 25 / 25.

## 4. Deploy

**Deployed 2026-12-20 (bd21e58)** on the owner's «ارفع و انشر»: `deploy.sh` pulled d7cb582 → bd21e58, `npm ci`, build,
no pending migrations, swap + restart, `local http 200`. Live checks: `/`, `/login`, `/admin/login`,
`/join/demo-stamp`, `/scanner`, `/privacy` 200; `/dashboard` 307 → /login; cross-site POST 403; an unauthenticated
kiosk lookup 401; health `{"ok":true,"db":true,"scheduler":"running"}`; 4 services active; 0 warnings and 0 errors in
the journal; `showcase:check` OK (6 customers · 13 customer cards until the QA clean-up).

## 5. Owner steps after the deploy (5 minutes, the shop tablet or a phone)

1. Scanner › «وضع الكشك» › «ابدأ وضع الكشك». Type the code printed under a pass's barcode (letters and digits, dashes
   optional, lower case is fine): the customer's card screen opens. Type a phone number: «أدخل رمز البطاقة كاملًا».
2. Turn the Wi-Fi off, then «ابدأ وضع الكشك»: a red toast, no kiosk screen; turn the Wi-Fi on, reload: the normal scanner
   home, not the kiosk.
3. Exit the kiosk with a wrong password 5 times, then sign in at silah.win/login with the right password: it works.
