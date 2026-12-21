# Round 39: fixes from the workflow verification (owner: «جرب تختبر كل ورك فلو… هل الآب شغال»، 2026-12-21)

The owner asked for one thing: test every workflow and check the platform works. The verification itself is
`docs/REVIEW-2026-12-21-WORKFLOWS.md` (Arabic): the full suite on the live code (169 / 0 / 2), wallet preflight live,
live probes on silah.win, and a 13-agent read of seven workflows that produced 13 suspected defects (5 confirmed,
7 partly, 1 refuted). This round fixes what that found. No migration.

## 1. What was done

| Item | Change | Files |
| --- | --- | --- |
| **ADM-1** (medium, confirmed: /admin/subscriptions «دفع — فعّل الآن» with the months field cleared activated the merchant with **no end date**, because "" became 0 and 0 meant «بلا انتهاء» on that form too) | `monthsValue(raw, allowOpen)` in `lib/subscriptions.ts` (pure, unit-tested): an empty field is NaN; 0 = «بلا انتهاء» is accepted only from the merchant page (`allowOpen = from !== "subs"`); the subscriptions input is `required` | `lib/subscriptions.ts`, `admin/(panel)/actions.ts`, `admin/(panel)/subscriptions/page.tsx` |
| **SCN-1** (low, confirmed: «زيارة واحدة في اليوم» on a gift card refused a **top-up** on a day with a spend and never limited repeated **spends**) | `isVisitStep(type, action)` in `lib/cardModel.ts`: the visit is the add on every type and the **spend** on a gift card; `applyScan`, the scanner route and `dailyBlock` use it (the card screen shows no pre-tap block for a gift top-up); the gift refusal says «يمكن الخصم من الرصيد مجددًا بعد منتصف الليل…، والشحن متاح الآن» | `lib/cardModel.ts`, `api/scanner/action/route.ts`, `lib/scanner.ts` |
| **AUT-1** (low, confirmed: a send dropped because the account was suspended or locked ended «تم») | `runJob` throws `Skip(«لم تُرسل: الحساب متوقف»)` (the near-time promotion wait is unchanged); a leftover `automation_trigger` job ends «لم تُرسل: أتمتة قديمة أُلغيت»; `round28.spec` expects `skipped` | `lib/scheduler.ts`, `tests/e2e/round28.spec.ts` |
| **DASH-2** (low, confirmed: the dashboard «شرائح العملاء» chart counted **cards** and banded each card alone, while the customers list bands the **person** by the sum of their visits) | One per-customer subselect: `SUM(visits)` over all the customer's cards, `COALESCE(MAX(lastVisitAt), customer.createdAt)`, counted only while the customer holds a live card (`HAVING BOOL_OR(status <> 'removed')`, like «إجمالي العملاء»); the perf bench's legacy reference bands per person too | `components/dashboard/stats.ts`, `tests/perf/legacy-stats.ts` |
| **ONB-2** (low, confirmed: the dashboard strip said «أرسلنا الرابط إلى …» even when the provider refused the send) | `lastVerifySendFailed(merchantId)` reads the latest `auth:verify` OutboxLog row; the strip says «تعذّر إرسال الرابط إلى …» until a resend succeeds; the builder's activation refusal `CONFIRM_EMAIL_FIRST(email, failed)` says the same | `lib/email.ts`, `dashboard/layout.tsx`, `components/dash/ConfirmEmailStrip.tsx`, `api/cards/[id]/status/route.ts` |
| **DASH-1** (low, partly: a legacy «05…» owner phone failed `isSaudiMobile`, so the security section said «نؤكّد أرقام الجوال السعودية فقط» and hid the SMS options) | `e164()` in `lib/sms.ts` (stored form via `storedPhone`); `isSaudiMobile` normalises; `sendSmsCode` / `checkSmsCode` send the normalised number to Twilio | `lib/sms.ts` |
| **SCN-2** (low, partly: the offline outbox kept flushing inside kiosk mode, so staff operations went out under the kiosk session: one stamp instead of three, refusals shown nowhere) | `startKiosk` refuses while operations are pending: «أرسل العمليات المعلّقة أولا (N) ثم ابدأ وضع الكشك.» | `components/scanner/ScannerApp.tsx` |
| **ONB-1** (medium, partly: a new card is prefilled with the account's e-mail and phone as the public «المُصدر» row) | The builder hint under «بيانات المُصدر» says they are shown to customers and come from the account | `components/builder/StepInfo.tsx` |
| **Wallet selftest** (2 of 46 checks failed on the server because they expected the barcode to carry the serial; the barcode carries the scan code since round 17C, and the script had picked a production row that has one) | Both assertions now require the scan code and refuse the serial | `scripts/wallet-selftest.ts` |
| **Docs drift** found by the review | README: `?ref={refCode}`, the unit-test command, the scheduler paragraph (no automation runs, voided passes pruned), the automations paragraph (tables dropped in round 20); SPEC §9 (engine deleted), §3 and §6 (the two behaviour changes); CLAUDE.md §8 | `app/README.md`, `docs/SPEC.md`, `CLAUDE.md` |
| **Tests** | `tests/unit/round39.test.ts` (27 checks: `monthsValue`, `isVisitStep` through `applyScan`, `isSaudiMobile` / `e164`); `tests/e2e/round39.spec.ts` (2 tests: the gift once-a-day semantics through the scanner API; a customer with two cards counted once by the segments chart, read through the new `tests/e2e/stats-probe.ts`) | |

## 2. Not done (from the verification, deferred with a written reason)

- **ONB-3**: the address search by name calls OpenStreetMap from the merchant's browser without a server proxy; a
  server route like `/api/tiles` would make it robust. The merchant can move the pin or paste a maps link (recorded in
  CLAUDE.md §6 since 2026-12-12).
- **W1**: a web card saved to Google Wallet and then deleted there loses its «pwa» word (round 35's one-word design).
- **W2** = R35-4 (deferred until a live Google object exists).
- **AUT-2**: jobs run one after another inside a 20-s budget per tick; a 1,000-recipient send takes about an hour.
  Correct, and no merchant is near that size; bounded concurrency when one is.
- **AUT-3**: switching a rule on back-fills the last two days of events; intended for the rules, could be said in the UI.
- The verification's list of untested branches (review §3) is a test-coverage backlog, not defects.

## 3. Verification

PC: `npx tsc --noEmit` exit 0; `npx eslint src tests scripts/wallet-selftest.ts` exit 0; `round39.test.ts` 27 / 27;
the two specs list; `legacy-stats.ts` imports.

### Adversarial review (Workflow: 3 lenses + a refuter each, 6 agents, ~8 min, in parallel with server run 1)

17 findings: 14 confirmed, 2 partly, 1 refuted (the review file «does not exist»: it was untracked). Fixed before run 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| R39-C1 / REG-2 / DOC-1 | low | The per-customer subselect kept `status <> 'removed'` inside the aggregation, so a customer who removed a 12-visit card and re-joined banded differently from the list | Aggregate over all cards; the live-card scope moved to `HAVING BOOL_OR(status <> 'removed')`; comment and SPEC say so |
| R39-C2 / REG-4 / COPY-1 | medium | The once-a-day refusal for a gift spend promised «يمكن الإضافة مجددًا بعد منتصف الليل», but adding is what is now allowed | Gift sentence: «يمكن الخصم من الرصيد مجددًا…، والشحن متاح الآن»; asserted in the spec |
| R39-C3 / COPY-2 | medium | The strip's «تعذّر» wording was tied to `state === "idle"`, so after a failed resend it flipped back to «أرسلنا» beside «تعذّر الإرسال»; the prose duplicated the button | `failed && state !== "sent"`; the sentence ends at the e-mail, the button is the call to action |
| R39-C4 | nit | The activation refusal still said «أرسلنا رابط التأكيد» | `CONFIRM_EMAIL_FIRST(email, failed)` |
| R39-C5 / DOC-3 | nit | «24 files» became 25 with this round's unit file | 25 |
| R39-C6 | nit | `monthsValue` was inserted between `activate()` and its JSDoc | Moved above |
| R39-REG-1 | low | The relaxed selftest assertions were a tautology | Strict: scan code present and not the serial |
| R39-REG-3 | low | The perf bench's legacy reference still banded per card | Per person |
| R39-COPY-3 | nit | «أولًا» after lam (glossary: WebKit misdraws it) | «أولا» |
| R39-COPY-4 | nit | Skip reasons hard-coded the prefix and named an «محرك أتمتة» no merchant saw | `SKIPPED_PREFIX`, «أتمتة قديمة أُلغيت» |
| R39-COPY-5 | nit | «رقمًا آخر» covered the e-mail too | «بريدًا أو رقمًا آخر» |
| R39-DOC-4 / DOC-5 | low | README scheduler paragraph, SPEC §9, no SPEC lines for the two behaviour changes, no round report | Written |

### Server run 1 (first draft, before the review fixes; copy `/opt/silah/r39`, 02:41–03:02Z)

Unit: **all 25 files passed** (round39 27 / 27). Wallet selftest: **all 46 checks passed** (the two corrected
assertions included). `wallet:preflight -- --live`: apple READY · google READY. Focused (round39, round28,
referral-gift, scanner-flow, scanner-owner, round36, round34, dashboard-polish, two-factor, auth-account): **40 passed /
0 failed** (3.9 min). Full suite: **171 passed / 0 failed / 2 skipped** (14.9 min). Dev log: only «destination stream
errored» / «aborted» lines (clients closed mid-response by Playwright; the same lines appear in the live-code run). 0
`@silah.test` merchants, `showcase:check` OK.

### Server run 2 (final code; copy `/opt/silah/r39b`, 03:03–03:24Z)

Unit: **all 25 files passed**. Wallet selftest: **all 46 checks passed**. Preflight live: apple READY · google READY.
Focused (the same ten specs): **40 passed / 0 failed** (3.7 min). Full suite: **170 passed / 1 failed / 2 skipped**
(15.1 min); the failure was `landing.spec.ts` «desktop: content, buttons and structured data», a page this round does
not touch that passed in run 1 and in the live-code run. Re-run on a fresh copy of the final code (`/opt/silah/r39c`,
03:25Z): `landing.spec.ts` + `round39.spec.ts` **4 passed / 0 failed** (27 s), 0 dev-log errors → a timing flake under
the full-suite load. 0 `@silah.test` merchants, `showcase:check` OK after every run. Copies, patches, keys and logs
deleted; port 3101 free; the live checkout (ae32ba0) untouched.

## 4. Deploy

**Deployed 2026-12-21 (608a199)** on the owner's «نعم، ارفع وانشر», with the round 38 script: `package-lock.json unchanged: npm ci skipped`, build `-QOmUH0PA8OTB0q4b9vAA`, no pending migrations, health ok inside the 45-s window, no rollback, no `.next.old` / `.next.failed` / `.node_modules.old` left, `local http 200` (70 s in all).

Live checks: `/`, `/login`, `/admin/login`, `/join/demo-stamp`, `/scanner` 200; `/dashboard` 307; a cross-site POST 403; `/api/health` `{"ok":true,"db":true,"scheduler":"running"}`; the showcase card's `.pkpass` 200; `silah`, `caddy`, `silah-backup.timer`, `silah-watch.timer` active; 0 warnings / 0 errors; 0 watchdog alert lines; `showcase:check` OK (0 `@silah.test`).

## 5. Owner steps after the deploy

None needed for this round. What the verification could not prove without you is listed in the review's §4 (the
iPhone, Android, tablet and /admin steps of rounds 35–37, and the QA footprint clean-up).
