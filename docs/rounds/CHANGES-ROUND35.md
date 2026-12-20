# Round 35: wallet state (plan v2, review 2 findings M4, L9, M5, M3, M19, L36)

Owner: «ابدأ» (2026-12-20) after round 34b. The «wallet state» round of `docs/PLAN-2026-12-REVIEW2-FIXES.md` §3
(findings from `docs/REVIEW-2026-12-19B-FLOWS.md`): where a card really is (Apple, Google, web) comes from evidence,
not from one word written once; removing a card no longer cuts the phone off; a membership awaiting activation is a
live pass; a deleted card's Google object is voided even when the first attempt fails; the privacy policy says that a
voided Apple pass is kept 30 days (plan decision 9). No migration.

## 1. What was fixed

| Finding | Fix | Files |
| --- | --- | --- |
| **M4** (customer page lied after the pass left the iPhone) | `installedVia` was written «apple» on the first registration and never cleared, so after the customer deleted the pass from Wallet the page kept «في Apple Wallet ✓ — تحديث البطاقة» and hid the notification bar for ever. New pure helper **`walletState(cc)`** (`src/lib/wallet/state.ts`): Apple = registered devices (`_count.appleDevices`), Google = a confirmed save (`extra.googleConfirmedAt`, legacy rows with the word «google» still count), web = `installedVia = "pwa"`; returns `{ apple, google, web, inWallet, via }`. `reconcileInstalledVia()` repairs the one-word summary **only when evidence disappears**: the Apple unregister route (last device gone → «»; a Google save left → «google»), dead APNs tokens (410 / BadDeviceToken / Unregistered) and Google's delete callback. The card page, the details page, `WalletButtons` (both wallets can be ✓ at once) and the merchant's customer profile («الجهاز» tile, the operations column, the send form's `installed`) read `walletState`; `loadPass` and the profile query load the device count | `src/lib/wallet/state.ts` (new), `src/components/customer/server.ts`, `src/components/customer/WalletButtons.tsx`, `src/app/app/[serial]/page.tsx`, `…/details/page.tsx`, `src/app/dashboard/customers/[id]/page.tsx`, `…/data.ts`, `src/lib/wallet/apns.ts`, `src/app/api/wallet/apple/v1/devices/[device]/registrations/[passType]/[serial]/route.ts`, `src/app/api/wallet/google/callback/route.ts` |
| **L9** (an Apple registration froze the Google pass) | A later Apple registration overwrote `installedVia = "google"`, and after 30 days `googleTracked()` stopped syncing the Google pass. The signed save callback now also writes **`extra.googleConfirmedAt`** (through `patchCardExtra`); `googleTracked()` treats it as tracked whatever the word says; the delete callback removes it. A legacy row (word «google», no key) gets the key from the Apple POST before «apple» takes the word, so nothing saved before this round is lost | `src/lib/wallet/google.ts`, `src/app/api/wallet/google/callback/route.ts`, the Apple registration route |
| **M5** («إزالة البطاقة» cut the iPhone off) | The remove route pushed the voided pass and then **deleted the Apple registrations**: an iPhone whose push was missed kept a live-looking pass, and a restore from the same phone had no device left to reach, so the restored card never updated in Wallet. The registrations now stay (Wallet unregisters itself when the customer deletes the voided pass); the pass is served voided while removed and live again after the restore | `src/app/api/pass/[serial]/remove/route.ts` |
| **M3** (pending membership entered the wallet as expired) | A self-join membership without granted value expires at issue time (= «بانتظار التفعيل», staff activate it with a renewal), but `passContent` read it as expired: `voided` on Apple, `EXPIRED` + `validTimeInterval` on Google, grey in both. `passContent` now uses `awaitingActivation()`: not voided, no expiry date, validity field «بانتظار التفعيل» (the header already said so); the details page's «صالحة حتى» says the same and the Hijri row is hidden for it | `src/lib/wallet/content.ts`, `src/app/app/[serial]/details/page.tsx` |
| **M19** (a deleted card's Google object could stay live) | `voidWalletPasses` raced the Google PATCH against an 8-second budget before the rows were deleted; a timeout or a Google error lost the void for ever (Google has no «voided pass kept 30 days»; after the delete only the object id is left). Now, before a card or customer delete, one **`google_void` job** per Google-tracked holder (`dedupeKey gvoid:<ccId>`, payload = the object id) goes to `ScheduledJob`; the scheduler runs it **before** the stopped-account check (a suspended or locked merchant's deleted cards are still voided), retries through the normal attempts, and a 404 from Google (link opened, pass never saved) counts as done. The payload-based purges (`scheduledJobsOf`) skip the kind so the job outlives the row. A merchant delete passes `googleJobs: false` and voids synchronously by id (its jobs would cascade away with the merchant). Label in «المهام المجدولة»: «إلغاء بطاقة محذوفة في Google Wallet» | `src/lib/wallet/sync.ts` (`voidWalletPasses`, `voidGoogleObjectsNow`), `src/lib/wallet/google.ts` (`voidGoogleObject`), `src/lib/scheduler.ts` (`runGoogleVoid`, `scheduledJobsOf`, `KIND_LABEL`), `src/app/admin/(panel)/actions.ts` |
| **L36** (decision 9) | The 30-day `VoidedPass` row (serial, device ids, a nameless voided `.pkpass`, the token hash) was not disclosed. New sentence in «مدة الاحتفاظ» of `/privacy` and in «الاحتفاظ والحذف» of `/data-protection`; `POLICY_VERSION` 2026-12-13c → **2026-12-20** (new consents record the new version). **The owner approves the sentence** (plan decision 9); it ships with the round | `src/app/privacy/page.tsx`, `src/app/data-protection/page.tsx`, `src/lib/policyVersion.ts`, `src/app/privacy/LegalDoc.tsx` (history comment) |

The sentence (privacy, «مدة الاحتفاظ»): «إذا كانت بطاقتك في Apple Wallet عند حذف بياناتك أو حذف البطاقة، نحتفظ لمدة 30
يومًا بنسخة ملغاة من البطاقة لا تحمل اسمك (ما كان يظهر عليها من اسم النشاط ورصيدها ورقمها، ومعرّفات أجهزتك المسجّلة)
حتى يعلم جوالك أن البطاقة أُلغيت، ثم تُحذف تلقائيًا.» Data-protection («الاحتفاظ والحذف»): «استثناء واحد: إذا كانت
البطاقة في Apple Wallet تبقى منها نسخة ملغاة لا تحمل اسمك (ما كان يظهر عليها من اسم النشاط ورصيدها ورقمها، ومعرّفات
أجهزتك المسجّلة) 30 يومًا حتى يعلم جوالك أن البطاقة أُلغيت، ثم تُحذف تلقائيًا.» (The first draft said «الجواز» and
«رقم البطاقة ومعرّفات أجهزتك فقط»; the review corrected both: the kept pass also shows the brand, the balance and the
serial, and the public pages say «البطاقة», never «جواز»: `docs/GLOSSARY-AR.md`.)

## 2. Not done

- Rounds 36 (scanner + kiosk), 37 (admin + account), 38 (deploy script) of plan v2.
- SIL-02 / SIL-10 (QA report, owner decisions) and the QA footprint clean-up through `/admin`: unchanged, `docs/GAPS.md`.
- `installedVia` is still the one word the counts, segments, exports and `stats.ts` channels use (by plan: the summary
  stays, the evidence repairs it). A card in both wallets counts once, as Apple.
- **R35-4 (review, low, deferred):** a Google object synced **before** this round with an expiry (a pending membership,
  or a card whose fixed expiry is later removed) keeps its old `validTimeInterval.end` on Google's side, because the
  object PATCH now omits the field and Google's PATCH leaves omitted fields unchanged. Sending an empty interval would
  clear it only if Google accepts `{}`, which cannot be verified without a live object (none exists yet: no Android
  save so far); a wrong guess would break every Google sync. Left as is: production has no such object, and a
  membership activation writes a new date anyway. To verify when the first Android save exists: PATCH one object with
  `validTimeInterval: {}` and read it back (`wallet:google-status`).
- Google's side cannot be exercised on the test server (its API refuses the throw-away keys): the e2e proves the job
  exists, survives the purge and is attempted with its error kept; the live path is the same `api()` helper the
  object upserts use.

## 3. Verification

PC: `npx tsc --noEmit` clean, `npx eslint` clean on every changed file, `tests/unit/round35.test.ts` **28/28**
(`walletState` truth table of 10 rows, `googleTracked` with the confirmation key, `passContent` for a pending / lapsed /
granted / removed membership and a stamp card, `scheduledJobsOf` sparing `google_void`, the policy version).
`wallet:selftest` needs the database and the keys: run on the server (below).

### 3a. Adversarial review of the diff (Workflow: 3 lenses + 1 verifier per lens, in parallel with server run 1)

Thirteen findings from the three lenses (correctness vs the plan, regressions/tests, project rules/privacy/copy/docs);
the verifiers **confirmed 12 and refuted 1**. All confirmed items were fixed before server run 2, except R35-4
(deferred, §2):

| # | Severity | Finding | Done |
| --- | --- | --- | --- |
| R35-T1 | high | The existing `tests/e2e/wallet.spec.ts` asserted `installedVia = "apple"` after it had unregistered the only device (line 107): with M4 the word is now «» | The spec asserts «» right after the unregister and again after the forged Google callback (the forgery must not bring «google» back). Run 1 failed exactly there (predicted); run 2 passes |
| R35-1 | medium | After «Apple registration → Google save → Google delete» the word ended «» with an iPhone still registered: the save callback overwrote «apple» with «google», the delete callback wrote «» itself and `reconcileInstalledVia` returned early for a word that was not a wallet word | The save callback never takes the word from a registered iPhone; the delete callback only touches `extra`; `reconcileInstalledVia` now rewrites from the evidence for every word (apple > google > «pwa» kept > «») and runs after both callbacks. Two truth-table rows added (30 checks) |
| R35-OPS-1 | medium | The disclosure under-claimed: the kept voided pass also shows the brand, the balance and the serial, not «رقم البطاقة ومعرّفات أجهزتك فقط» | Both sentences list what the pass shows («ما كان يظهر عليها من اسم النشاط ورصيدها ورقمها، ومعرّفات أجهزتك المسجّلة»), no «فقط» |
| R35-OPS-2 | medium | «الجواز / جوازها» appeared on public pages for the first time (a Saudi reader hears passport); every other public sentence says «البطاقة» | «البطاقة» on both pages and in the job error text; glossary line «Wallet pass → البطاقة, never جواز» |
| R35-2 | low | `POST /api/pass/[serial]/install` accepted `via: "apple" / "google"` from any body, creating a wallet claim no evidence could ever clear | The route records only «pwa» (Apple is proven by the registration route, Google by the signed callback) |
| R35-3 | low | The merchant-delete Google void ran before the budgeted race, so a slow Google could hang the admin action; failures were not counted | `voidGoogleObjectsNow` is raced inside the same budget, returns the number not voided, and a budget overrun is logged |
| R35-OPS-5 | low | The Prisma pre-filters (sync, void, stamp-life re-sync) matched the word «google» and `googleSavedAt` but not the new `googleConfirmedAt` key | One `IN_WALLET_WHERE()` in `sync.ts`, used by the three queries |
| R35-OPS-4 | low | The job's fallback error text said «الجواز» | «تعذّر إلغاء البطاقة في Google Wallet» |
| R35-OPS-6 | low | `app/docs/WALLETS.md` (the operator's document) did not describe round 35 | New section «Where a card is (round 35)»; the callback paragraph corrected |
| R35-T2 | low | The M5 e2e relies on the throw-away Apple certificate (APNs handshake fails, so the fake token is not forgotten as dead) | The assumption is written above the assertion |
| R35-T3 | low | In the serial spec a Google / network hiccup in M19 would skip L36, the pure page check | L36 moved before M19 |
| R35-4 | low | A Google object synced before the round keeps an old `validTimeInterval` when the expiry is now null (PATCH leaves omitted fields) | **Deferred** (§2): cannot be verified without a live object; production has none |
| R35-OPS-3 | low | «The data-protection sentence is ungrammatical» | **Refuted** by the verifier (valid Arabic); the rewrite for OPS-1/2 made both sentences parallel anyway |

### 3b. Server runs (copies `/opt/silah/r35` and `r35b`, patch of the PC diff, :3101 with blanked secrets and throw-away wallet keys, deleted afterwards)

| Run | Code | Unit | Selftest | Focused e2e | Full e2e (desktop) | After |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | first draft (before the review fixes) | all 20 files green (round35 28/28) | every check ✓, 0 ✗ (the summary line is swallowed by the pipe) | **37 / 1** (round35 **6/6**, wallet-lifecycle, wallet, hardening-r6d, round27, round30, privacy, round8-customer): the failure = R35-T1, `wallet.spec.ts:107` expected «apple», got «» | **149 passed / 1 failed** (11.9 min), the same line | 0 `@silah.test`, showcase OK (6 customers · 13 cards · 10 joined in 7 days = the QA footprint, unchanged) |
| 2 | final code (review fixes) | all 20 files green (round35 **30/30**) | every check ✓, 0 ✗ | **38 / 0** (same list; round35 6/6, wallet.spec with the «» assertions) | **150 passed / 0 failed** (12.1 min) | 0 `@silah.test`, showcase OK (same counts); copies, :3101, wallet keys, patches and logs deleted |

Both runs left the live checkout and the server untouched; the production rows read by the showcase check are unchanged.

## 4. Deploy

**Deployed 2026-12-20** (owner: «ارفع و انشر»): commit d7cb582 pushed, `ssh silah /opt/silah/deploy.sh` (pull 39bde5d → d7cb582,
`npm ci`, build, no pending migrations, swap + restart, local http 200 in 0.11 s). Live checks: `/`, `/login`,
`/admin/login`, `/join/demo-stamp`, `/join/demo-membership`, `/privacy`, `/data-protection` 200; `/dashboard` 307 →
`/login`; a cross-site POST to `/api/pass/…/install` 403; `/api/health` ok / db / scheduler running; `/privacy` shows
version 2026-12-20 and the disclosure, `/data-protection` its sentence, no «جواز» on either page; services active;
0 warnings in the journal; `showcase:check` OK (same counts as before the round). The owner's iPhone steps (§5) are
still to do.

## 5. Owner steps after the deploy (10 minutes on the iPhone; plan §3 round 35)

With a test card issued to you (any stamp card of the showcase, or a card of a test merchant you then delete):
1. Open the card page, «أضف إلى Apple Wallet», add it. Reload the page: «في Apple Wallet ✓».
2. Delete the pass from Wallet (not from the page). Reload the page within a minute: the button is back to «أضف إلى
   Apple Wallet» and the notification bar shows again (M4).
3. Add it again, then on the page «إزالة البطاقة»: the pass in Wallet turns void. Open the join link on the **same**
   phone and enter the same number: the card is restored, and the pass in Wallet is live again without re-adding it;
   a stamp from the scanner reaches it (M5).
4. Join a membership card whose «منح العضوية عند الانضمام» is off and add it to Wallet: the pass is not grey, its
   validity field says «بانتظار التفعيل» (M3).
5. Google: only `npm run wallet:google-status` on the server (no Android phone yet).
