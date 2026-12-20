# Round 36d: the RFM page hidden, the offers part of the join consent (owner, 2026-12-20)

Owner (2026-12-20, after round 36c): «اخفِ صفحة شرائح العملاء وخلّ القيم الافتراضية», and: when a customer gets the
card «تجيه هل تريد استلام عروض أو إشعارات، هذي أنا ما أبيها، أبيها تلقائيًا مفعّلة لا تسأل العميل: من يكون يوافق على
الشروط هو تلقائيًا موافق على الإشعارات، وأكون أقدر أرسل له إشعارات على طول». Two decisions, both built. No migration.

## 1. What was done

| Item | Change | Files |
| --- | --- | --- |
| **RFM editor hidden** | «الإعدادات › شرائح العملاء» (nine cards with frequency / recency ranges and nine save buttons) is gone from the settings tabs, the customers filter bar (the gear link), the dashboard section «شرائح العملاء» («إعدادات الشرائح» link) and the help drawer; `/dashboard/settings/rfm` redirects to the settings page. `merchantRfm()` returns the default bands for every merchant (an old `settings.rfm` value is ignored), so the pills, filters, the dashboard section and the nine «تغيّر شريحة RFM» automation blocks all use the same bands. `RfmEditor.tsx` deleted; `saveSettingsPatch` saves nothing any more | `Shell.tsx`, `FilterBar.tsx`, `DashBody.tsx`, `HelpDrawer.tsx`, `settings/rfm/page.tsx`, `dashboard/actions.ts`, `lib/rfm.ts`, `lib/scheduler.ts` (comment) |
| **One consent at join** | The join form has one checkbox (the terms + privacy consent) and, under it, one fixed line: «تشمل الموافقة استلام عروض المتجر وإشعاراته على بطاقتك، ويمكنك إيقافها في أي وقت من صفحة البطاقة.» The optional «أرغب في استلام العروض…» box is gone, with its builder toggle «الموافقة على التسويق». The join form's full privacy text says the offers come with the card and how to stop them | `JoinForm.tsx`, `customer/lib.ts` (`OFFERS_INCLUDED_TEXT`), `join/[slug]/page.tsx`, `StepSettings.tsx` |
| **Marketing on from the join** | `/api/issue/[slug]`: a new customer and a fresh self-join get `marketing = true`; a known customer joining another card gets it back on **unless** their latest marketing consent row is a withdrawal (their own, from the card page, or the merchant's, from the dashboard: `optedOut()`); the body's `marketing` flag is ignored. The consent log records a granted marketing consent (source «نموذج الانضمام») whenever a join turns it on; nothing is recorded from a device that is not the customer's (the SMS path) | `api/issue/[slug]/route.ts` |
| **Merchant side** | «إضافة عملاء» has the box pre-ticked («يستلم العروض والرسائل التسويقية (أزل العلامة إذا طلب العميل ألّا تصله)»); the three «لم يوافق» wordings (send guard, the manual push refusal, the audience count) now say «أوقف». The customer's opt-out switch on the card details page, the dashboard checkbox, the consent log and every send guard are unchanged: a customer who turns the offers off receives nothing | `HeaderActions.tsx`, `sendGuard.ts`, `customers/actions.ts`, `RuleBuilder.tsx` |
| **Legal text** | Privacy «فيم نستخدمها»: «لإرسال عروض النشاط التجاري ورسائله التسويقية إلى بطاقتك، وهي جزء مما توافق عليه عند إصدار البطاقة، ويمكنك إيقافها في أي وقت من صفحة تفاصيل البطاقة.» Terms (merchant duties): «يطلب نموذج الانضمام موافقة العميل على سياسة الخصوصية، وتشمل هذه الموافقة استلام عروضك ورسائلك على بطاقته، مع إمكانية إيقافها في أي وقت من صفحة البطاقة، ويُحفظ سجل بكل موافقة وسحب.» `POLICY_VERSION = "2026-12-20b"` (stored with every consent). The owner approves these sentences with the deploy | `privacy/page.tsx`, `terms/page.tsx`, `policyVersion.ts` |
| **Tests** | New `tests/e2e/round36d.spec.ts` (3 tests: one box + the line + marketing on + records + opt-out survives a re-join + the pre-ticked merchant box; the RFM page hidden; the legal pages). Adjusted: `privacy.spec` (the «unticked box» test became «the offers are part of the join»), `hardening-r6d.spec` (the victim's marketing is true from the first join), `dashboard-polish.spec` (the digits test moved to the locations form and checks the RFM redirect), unit `round35.test.ts` (policy version ≥) | |
| **Docs** | SPEC §4 join + §7 settings, GAPS, SCREENS, this report, CLAUDE.md, PROJECT-STATE | |

**PDPL note (for the owner, not a refusal):** the Saudi personal-data law treats direct marketing as needing the
customer's consent. Bundling it into the one join consent is the weaker form; what keeps it defensible is in place: the
sentence is shown before the act, the opt-out is one tap on the card page (and the merchant can do it from the profile),
every grant and withdrawal is logged with the text version, and a withdrawal is never undone by a later join.

## 2. Not done

- Web-card push permission: a browser still shows its own «allow notifications» prompt before a web card can receive a
  push (Apple / Google Wallet cards need none). That prompt is the browser's, not ours; the card page's «تفعيل
  الإشعارات» bar stays for web cards.
- Customers created before this round with `marketing = false` because they never ticked the old box are left as they
  are (production has only the showcase and QA customers); a merchant can tick the box on their profile.

## 3. Verification

### Adversarial review (Workflow: 3 lenses + a refuter each, 6 agents, ~8 min)

22 raw findings: 1 refuted (RD-R-1, the SMS path cannot reach the re-join branch), 19 confirmed or partly, 2
confirmations. Fixed before server run 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| RD-C-1 / R-3 / T-1 | medium | «إضافة عملاء» pre-ticked, but an untick wrote no consent row, so `optedOut()` could not see the merchant's «لا تصله» and a later self-join switched the offers back on | The add action records the box either way (a withdrawal row from the dashboard when unticked) |
| RD-R-2 / T-7 | medium | A card whose merchant hid the consent box («إظهار خانة الموافقة» off) showed «تشمل الموافقة…» under no box and logged a granted marketing consent for a customer who ticked nothing | A second fixed line for that case («بإصدار البطاقة تصلك…»); the marketing row is recorded only with the ticked box; the offers still turn on |
| RD-C-2 / C-4 / R-5 / T-2 | low | The new «أوقف» wording claimed an act an imported or legacy customer never took; the wallet tester still said «لم يوافق»; round 31's spec pinned the old text and its customer is now on from the join | One constant `NO_OFFERS_MSG` («لا يستلم العروض») for the dashboard and the wallet tester, «لا يستلم» in the send guard and the audience count, «مفعّلة / موقوفة» on the profile; round 31 spec sets the flag off first |
| RD-C-3 | low | The fresh-self-join branch set marketing on unconditionally, ignoring an opt-out whose card had since been deleted | `optedOut()` there too |
| RD-R-4 | low | Four phrasings for one idea («عروض المتجر وإشعاراته», «عروض النشاط التجاري ورسائله التسويقية»…), «إشعارات» collides with the glossary's card updates, «صفحة البطاقة» vs the switch's real place | One phrase everywhere: «استلام العروض والرسائل التسويقية من النشاط التجاري … من صفحة تفاصيل البطاقة»; glossary row |
| RD-T-3 | low | No test for a customer off with no row (import / legacy) being switched on by a re-join with exactly one new row | Added to the spec |
| RD-T-6 | nit | `saveSettingsPatch` was dead code with a no-op database write | Deleted |
| RD-T-5 | nit | The perf mirror `legacy-stats.ts` still read `settings.rfm` | Uses `merchantRfm()` |
| RD-C-5 / C-7 / R-7 | nit | Comments and a dead config key (`marketingConsent`) | Comments updated, the key marked ignored (kept so stored configs parse) |
| RD-R-6 / T-4 | low | README, FEATURES and two SPEC lines still described the marketing box or the RFM tab | Updated |
| RD-C-6 | nit | In the card-limit race a known customer's marketing flip and consent row persist although the join is refused (pre-existing pattern for the blank-filling) | Left as is, noted here |

Also found in the first run of the round's own spec: the three cards it created lacked the reward text that activation
validates (they never became active); they now carry it.

PC after the fixes: `npx tsc --noEmit` exit 0, `eslint` on the changed files exit 0, unit round34 49 / 49 and round35 30 / 30.

### Server run 1 (first draft; copy `/opt/silah/r36d`, 04:49Z)

Unit: all 22 files passed. Focused: 34 passed / 1 failed (the round's own spec: its cards never became active, no reward
text). Full suite: **158 passed / 2 failed / 2 skipped** (12.9 min): the same spec, and round 31's wallet-tester test,
which pinned «لم يوافق» and whose customer is now on from the join (both fixed above). 0 `@silah.test`, showcase OK.

### Server run 2 (final code; copy `/opt/silah/r36d2`, 05:09–05:29Z)

Unit: all 22 files passed. Focused (round36d, round31, privacy, hardening-r6d, dashboard-polish, round33, round34,
customer-phone, design-rules): **40 passed / 0 failed / 2 skipped** (round36d 4/4). Full suite: **161 passed / 0 failed /
2 skipped** (12.6 min). 0 `@silah.test` merchants, `showcase:check` OK. Copy, patch, keys and logs deleted; port 3101
free; the live checkout untouched (a9a71a0).

## 4. Deploy

**Deployed 2026-12-20 (8e42685)** on the owner's «ارفع و انشر»: `deploy.sh` pulled a9a71a0 → 8e42685, `npm ci`, build, no
pending migrations, swap + restart, `local http 200`. Live checks: `/`, `/login`, `/join/demo-stamp`, `/privacy`, `/terms`,
`/scanner` 200; `/dashboard/settings/rfm` 307 (to the sign-in, then the settings page); cross-site POST 403; health ok; the
live join page has exactly one checkbox and the line «تشمل الموافقة استلام العروض والرسائل التسويقية…» and no «أرغب في
استلام»; /privacy shows version 2026-12-20b and the new sentence, /terms the new sentence and no «موافقة مستقلة
واختيارية»; 4 services active; 0 warnings and 0 errors in the journal; showcase OK.

## 5. Owner steps after the deploy (3 minutes)

1. Open `silah.win/join/demo-stamp`: one checkbox, and under it the line about the offers. No second box.
2. Dashboard › «الإعدادات»: three tabs (الاشتراك، الإعدادات الشخصية، المحافظ الرقمية), no «شرائح العملاء».
3. Dashboard › «العملاء» › «إضافة عملاء»: the offers box is already ticked.
