# Round 36b: the quick group of the QA retest (owner: «ابدأ الجولة السريعة 36ب», 2026-12-20)

The items of `docs/REVIEW-2026-12-20-QA2.md` §2a: the ones the retest raised that need no owner decision. No migration.

## 1. What was done

| Item | Change | Files |
| --- | --- | --- |
| **SIL-04** (per-card counts read as people) | The hero's help and the «إيرادات الولاء» hint say «على البطاقة نفسها»; «إجمالي العملاء» gets a hint («أشخاص: من يحمل بطاقتين يُعدّ مرة واحدة…»); the weekly summary says «صدرت N بطاقة لعملاء جدد» instead of «انضم N عملاء جدد»; the glossary rows for «العملاء الجدد» and the visits say per card, and a new row separates a person from a card | `Hero.tsx`, `DashBody.tsx`, `weekly.ts`, `docs/GLOSSARY-AR.md` |
| **SIL-06** («تفعيل» in the builder seemed to do nothing) | A line under the button keeps the outcome: «بانتظار تأكيدك في النافذة…» while the wipe dialog is open, the server's refusal after a failed attempt (the toast still shows for 7 s); cleared on success and when the dialog closes. The card list reads the test-operation count when «تفعيل» is tapped (not at render), so a scanner that worked after the page loaded still gets the wipe question | `CardBuilder.tsx`, `CardActions.tsx` |
| **SIL-07** (stale counts in an open tab) | `RefreshOnReturn` on `/dashboard/cards`: `router.refresh()` when the tab becomes visible, regains focus or returns from the back-forward cache (at most once per 4 s) | `RefreshOnReturn.tsx` (new), `cards/page.tsx` |
| **SIL-01** (hardening) | `/api/pass/[serial]/seen` writes no device cookie when the request carries a dashboard or scanner session cookie: a merchant previewing a customer's card page no longer becomes «the customer's device» | `api/pass/[serial]/seen/route.ts` |
| **SIL-03** (test gap) | An e2e asserts server-side that a join from the inviter's own device credits no referrer (`referredById` null) while a friend's device is credited | `tests/e2e/round36b.spec.ts` |
| **SIL-11** (tour accessibility) | The five progress segments are plain spans (no nameless buttons); new named controls «الخطوة السابقة» / «إيقاف مؤقت» ↔ «تشغيل» / «الخطوة التالية»; the tour starts paused under `prefers-reduced-motion` and the progress bar does not animate there; the caption is announced (`aria-live`) only while paused; the landing dialogs' focus trap skips `tabindex="-1"` elements | `landing/Modals.tsx`, `landing/useDialog.ts`, `globals.css` |
| **SIL-12** | The sample barcode of a preview carries an `sr-only` «باركود للمعاينة» | `WalletPass.tsx` |
| **Design rule** | `design-rules.spec`: every visible button outside `aria-hidden` has an accessible name | `tests/e2e/design-rules.spec.ts` |
| **Tests** | New `tests/e2e/round36b.spec.ts` (5 tests) | |

## 2. Not done

- The two owner decisions of the retest stay open: SIL-02 («بانتظار الشراء» for a prepaid card) and SIL-10 (labelling the
  landing demo joins and a retention purge).
- SIL-13 wording («تنبيه القرب لحتى 10 فروع على البطاقة الواحدة») left as is (the two sentences are both true).

## 3. Verification

### Adversarial review (Workflow: 3 lenses + a refuter each, 6 agents, ~12 min)

23 raw findings: 18 confirmed or partly, 5 confirmations of the change. Fixed before server run 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| QB-T-1 | high (test) | The round's spec counted test operations without the issue row (a join of an inactive card is a test row too) | Counts stamp rows; the dialog expects «3 عمليات» |
| QB-T-2 | high (test) | The SIL-07 spec fired its focus event inside the island's 4-second start-up gap, before hydration | Waits for network idle + 4.1 s |
| QB-C-1 | low | A failed count read (network blip) looked like «no test operations» and activated without the wipe question | `fetchTestTx` returns null on failure: the list falls back to the rendered count, the builder stops with «تعذّر قراءة العمليات التجريبية» |
| QB-C-2 | low | A refusal shown inside the wipe dialog vanished with the dialog, the very symptom the round fixes | Closing the dialog clears only the wait sentence; the spec asserts the refusal stays |
| QB-C-3 | low | A stale refusal stayed next to a new «قبل التفعيل أكمل» line | The note is reset at every tap |
| QB-C-4 | low | The deep-linked dialog (`?activate=`) still used the render-time count | It reads the count first |
| QB-C-5 | low | The merchant branch of `/seen` answered a plain ok, so the card page marked the serial as seen and never retried after sign-out | `/seen` answers `skipped: true`; the page does not mark it |
| QB-R-1 | low | The wait sentence was red with `role="alert"` beside a dialog taking focus | A kind per note: info (grey, `status`) or error (red, `alert`) |
| QB-R-3 | low | The hero help said «على البطاقة نفسها» only for new customers | The returning clause too |
| QB-R-4 | nit | «لعملاء جدد» in the weekly card clashed with the glossary (issued cards ≠ first visits) | «صدرت N بطاقة لعملاء انضموا هذا الأسبوع», action «اعرض من انضم هذا الأسبوع», tile hint aligned |
| QB-C-7 / R-2 | nit | `aria-pressed` on a button whose label already flips («تشغيل، مضغوط») | Removed |
| QB-C-8 / R-6 | nit | The builder's Google preview passes the sample serial as a code, so it lost the «باركود للمعاينة» caption | Caption keyed on the sample serial too |
| QB-T-3 | low | No hydration wait before the builder / list clicks in the spec | Added |
| QB-T-4 | low | The new button-name audit ignored `label[for]` | Counted |
| QB-C-6 | info | SIL-01's hardening covers `/seen` only: the join itself still records the joining browser (by design) | Said in the QA2 review's tester advice and here |
| QB-R-5 | nit | Docs: the QA2 review's §2a not marked done, GAPS stale | Done with this report |

PC after the fixes: `npx tsc --noEmit` exit 0, `eslint` on the changed files exit 0.

### Server run 1 (first draft; copy `/opt/silah/r36bq`, 05:43Z)

Unit: all 22 files passed. Focused (round36b, round34b, design-rules, hardening-r6d, round30, scanner-flow, landing,
dashboard-polish): 40 passed / 2 failed, both in the round's own spec (QB-T-1 and QB-T-2 above). Full suite: **164 passed /
2 failed (the same) / 2 skipped** (13.2 min). 0 `@silah.test`, showcase OK. The new design rule (every button has a name)
passed on every public and dashboard page at 375 and 1440 px.

### Server run 2 (final code; copy `/opt/silah/r36bq2`, 06:04–06:25Z)

Unit: all 22 files passed. Focused: **42 passed / 0 failed** (round36b 5/5). Full suite: **166 passed / 0 failed / 2
skipped** (13.2 min). 0 `@silah.test` merchants, `showcase:check` OK. Copy, patch, keys and logs deleted; port 3101
free; the live checkout untouched (8e42685).

## 4. Deploy

**Deployed 2026-12-20 (2f259dd)** on the owner's «ارفع وانتشر»: `deploy.sh` pulled 8e42685 → 2f259dd, `npm ci`, build, no
pending migrations, swap + restart, `local http 200`. Live checks: `/`, `/login`, `/signup`, `/join/demo-stamp` 200;
`/dashboard` and `/dashboard/cards` 307 → /login; cross-site POST 403; health ok; the home HTML carries the «باركود
للمعاينة» captions (9) and the client bundles the tour controls (the tour mounts on click); 4 services active; 0 warnings
and 0 errors in the journal; showcase OK.

## 5. Owner steps after the deploy (2 minutes)

1. silah.win: «شاهد جولة سريعة» → the three controls under the caption; «إيقاف مؤقت» stops the slides.
2. Dashboard › البطاقات › «تفعيل» on a test card with test operations: the line under the button, then the dialog.
