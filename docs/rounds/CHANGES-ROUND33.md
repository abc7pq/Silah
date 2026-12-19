# Round 33: push rules fire once (2026-12-19)

Owner: «نبي نبدأ» on round 33 of `docs/PLAN-2026-12-REVIEW2-FIXES.md` (plan v2 of review 2); design as decided there and
in `CLAUDE.md` §10: stateless, no migration, a new unit file for `buildEvents`.

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| H1 | The RFM segment event («الانتقال إلى شريحة …», «دخول شريحة RFM») is emitted only at a **visit that really changed the segment**: `buildEvents` walks the customer's visit rows of the loaded window in order with a running visit count and compares the band before each visit (recency measured from the previous visit; visits before the window count as long ago) with the band after it; bands entered by a visit (مبتدئ، في نمو، أبطال) fire at that visit, on its card. A champion who visits daily gets nothing; a third visit enters «في نمو» once and a fourth visit the same morning does not erase it; a win-back after 60+ days enters «في نمو» once; a gift-card spend is a visit; a new customer's first card gets one «مبتدئ» welcome at issue (a second card of the same customer does not, and a return to that band after a long absence is not «أهلا بك» again). Bands entered by time passing (rFrom > 0: منتظم، يحتاج اهتمام، معرّض للخسارة، خامل …) always fire at their stable instant `last visit + rFrom days` | `app/src/lib/pushRules.ts` (`buildEvents`, `segmentOf`, `isVisitTx`), `app/src/lib/scheduler.ts` (loads every visit kind and redeem rows with their purchase, marks referral payout rows) |
| L19 | RFM is computed **per customer** (visits summed over their live cards of active programmes, close to the dashboard's segment) and the event goes to the card of the visit that entered the band (time bands: the card of the last visit): one event per customer, not one per card. Trade-off: an RFM preset switched on for card A only does not fire for a customer whose entering visit was on card B; the preset text says so: «يُرسل مرة واحدة عند انتقال العميل إلى هذه الشريحة: بزيارة تنقله إليها (على بطاقة تلك الزيارة) أو بمرور الوقت بلا زيارة (على بطاقة آخر زيارة).», and for «مبتدئ» «يُرسل مرة واحدة عند إصدار أول بطاقة للعميل.» | `app/src/lib/pushRules.ts`, `app/src/components/messages/PresetBlocks.tsx` |
| M9 | «بلوغ عدد معيّن من الأختام»: the completing stamp (counter wraps) now carries `value = the card's stamp count`, `prev = the counter before the row` (`balance − amount + count`), so a threshold equal to the card's count fires once per lap, at the crossing; lower thresholds fire once per lap too (owner decision; the custom-rule hint says so). The scheduler passes each programme's stamp count normalised as the scanner sees it (`stampCountOf()`, `CardSnap.stampTotal`). A stamp-life drop in the same row makes `prev` the counter after the drop, so a threshold the visible counter re-crosses fires again (the card really fell below it; intended). Known limit: «بلوغ عدد من المكافآت» assumes one reward per operation (`prev = earned − 1`); a single add that earns two rewards (two milestones at once) skips the lower threshold | `app/src/lib/pushRules.ts`, `app/src/lib/scheduler.ts`, `app/src/lib/cardModel.ts`, `app/src/components/messages/CustomRules.tsx` |
| M10 | «صرف عدد معيّن من المكافآت»: redeem rows carry ordinals anchored on the card's total (the k-th most recent = total − k, `prev = value − 1`), so the threshold is crossed by exactly one row. «بلوغ عدد معيّن من المكافآت»: value = rewards earned so far (available + redeemed), `prev = value − 1`, at `lastRewardAt ?? lastRedeemAt ?? createdAt` (never the last visit, which moved every day on points / cashback cards) | `app/src/lib/pushRules.ts` |
| L18 | The birthday preset's warning now says the truth: without a birthday field on the form the push reaches only customers whose birthday was entered from the dashboard, an import or another card's join form | `app/src/components/messages/PresetBlocks.tsx` |

Referral payout rows (kind stamp / points with the referral note) are loaded and marked (`TxSnap.referral`): they count
toward «بلوغ عدد من الأختام / النقاط» (the card really shows that count) but are not visits for RFM and do not trigger
«طلب تقييم» (nobody visited). `docs/SPEC.md` §8 describes the new behaviour.

How the scheduler describes a transaction row to the engine (`TxSnap`, all set in `enqueueRuleSends` from the card type):
`referral` (payout rows), `visit` (every earning kind; a redeem only on gift and coupon cards), `redeemed` (rewards a
redeem row consumed: a stamp redeem of N is one row with amount N, a gift spend 0, otherwise 1), `visits` (a visit-mode
stamp row written for «أضف زيارتين» stands for amount ÷ (stamps-per-visit × the happy-hours multiplier at that instant)
visits), `reset` (a multipass renewal from the scanner: the card's earlier visit rows no longer count; a dashboard «تعديل
يدوي» is not a renewal). The segment event's dedupe key is per customer and day (`rule:<id>:c:<customerId>:<day>`), so a
late-synced offline scan that re-attributes a transition to the customer's other card the same day is still one send. Visits the rows
do not account for (older than the window, or a surplus) are counted before the first row, so a row's attribution never
moves when a newer row arrives. Custom-rule hints are per trigger: «مرة في كل دورة أختام» (stamps), «في كل مرة يتجاوز
فيها رصيد النقاط هذا العدد (قد يتكرر بعد الصرف)» (points), «مرة واحدة» (rewards reached / used).

## 2. Not done

- The rest of plan v2: rounds 34–38 and the after-launch list (M11 «أختام على وشك الانتهاء» with stamp life stays
  after launch).

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint` clean; new `tests/unit/pushRules.test.ts` **47/47** after the reviews (champion's
  daily visit → nothing today, its old transitions sit at their own visits, nothing due; third visit → «في نمو» once, a
  fourth an hour later keeps it and adds nothing, the delayed rule due once; new card → one «مبتدئ» at issue, first visit
  → nothing; win-back after 60+ days → once, also when the row is dated 5 min before `lastVisitAt` (offline queue);
  gift spends are visits; every time band (منتظم، متوسط، غير مؤكد، يحتاج اهتمام، معرّض للخسارة، خامل) → one event at
  `last + rFrom days`; two cards = one customer (8 → 9 visits nothing; 7 → 8 enters «أبطال» once on today's card);
  referral row → no feedback event, no visit, but «بلوغ 5» fires; M9: completing stamp = 10 / 9, «بلوغ 10» once, an
  old crossing not again, 8 + 3 → 1 = 10 / 8 so «بلوغ 8» and «بلوغ 9» once each; M10: ordinals 1…5, «صرف 3» once,
  rewards reached 3 / 2, «بلوغ 3» once and «بلوغ 2» not, a points card's instant = the last redeem; from the second and
  third reviews: a stamp 3 minutes after joining keeps the one welcome and the welcome preset is due once; a 2-visit row
  on a new card adds nothing; [+2, +1] enters «في نمو» at the second row and a later visit neither moves nor repeats it;
  an overstated row never yields two events; a return to «مبتدئ» after 40 days is not a second welcome; a coupon redeem
  flagged as a visit counts, a stamp-card redeem with a typed purchase does not; a 3-reward redeem row carries 4 / 1 and
  «صرف 3» fires at it; after a multipass renewal the third visit enters «في نمو» today; a plain adjust row is not a renewal).
- New e2e `tests/e2e/round33.spec.ts` on the :3101 server through `/api/scheduler/tick` (`evalRules`): a champion with
  9 daily visits (12 … 4 days ago) gets no «أبطال» job before or after today's visit; today's tenth stamp queues «بلوغ 10 أختام» once and
  not on the next tick; a second customer's third visit queues «في نمو» once, for that card.
- First adversarial review of the diff (3 reviewers + a verifier) confirmed three defects in the first version and two
  gaps, all fixed before the second server run: the «before/after» comparison also silenced the bands entered by time
  passing (61–90 days: every win-back preset would have gone dead); a second scan in the same band erased the earlier
  transition before its delayed rule was due; the «rewards reached» instant followed the last visit on points / cashback
  cards (a new repeat); gift / coupon spends (redeem rows with a purchase) were not counted as visits; and dropping
  referral payout rows from the query also removed a threshold crossing they caused. The RFM logic was reworked into a
  **walk over the customer's visit rows in order** (events at the visits that entered a band; time bands at `last + rFrom
  days`), the wrapped stamp's `prev` is the real previous counter (`balance − amount + count`), the rewards instant is
  `lastRewardAt ?? lastRedeemAt ?? createdAt`, visit rows include redeems with a purchase, and referral rows are loaded
  and marked (`TxSnap.referral`: thresholds yes, visits and «طلب تقييم» no). Also from the review: the stamp count comes
  from `stampCountOf()` (the scanner's normalisation), the custom-rule hint says «مرة في كل دورة أختام» for the stamps
  trigger, the RFM preset says the message lands «على بطاقة آخر زيارة» (a rule bound to another card of the merchant
  does not get it: a trade-off of L19), and `docs/SPEC.md` §8 describes the new behaviour.
- First server run (the first version): unit 17/17 files, full **135 passed / 1 failed / 2 skipped**; the failure was
  the round-33 e2e champion check, which the rework addresses. `showcase:check` OK.
- Second server run (after the first review's fixes): unit 17/17 files, focused 13/13, full **136 passed / 0 failed / 2
  skipped**, `showcase:check` OK.
- Second adversarial review (same shape) on the reworked walk confirmed one blocker and three more defects, fixed before
  the third run: the «مبتدئ» welcome was lost whenever the first stamp came before the preset's 2-hour delay had passed
  (the welcome is now emitted whenever the customer's history starts inside the loaded window, on their first card, and
  the first visit adds nothing); a scanner row that adds two visits at once («أضف زيارتين») made the counter exceed the
  rows and produced a spurious band event (the walk now assumes pre-window visits only for customers created before the
  window, lands any surplus on the last row and skips rows that are not counted visits); a stamp redeem of N rewards in
  one tap is one row, so «صرف N مكافآت» missed its crossing (`TxSnap.redeemed`, cumulative walk); and visit-ness of a
  redeem row now comes from the card type in the scheduler (`TxSnap.visit`: gift spends and coupon uses are visits, a
  stamp-card redeem never is, whatever purchase was typed). Copy: the RFM preset says the message goes out «إذا كانت
  الزيارة التي نقلته على هذه البطاقة»; the birthday warning names a third source (another card's form). Refuted by the
  verifier: a per-card vs per-customer dashboard mismatch (the customers list and page are per customer, as the engine),
  and a lower threshold re-firing on a row that completed two laps (that is «once per lap»).
- Third server run (after the second review's fixes): unit 17/17 files, focused 13/13, full **136 passed / 0 failed / 2
  skipped**, `showcase:check` OK.
- Third adversarial review (targeted at the walk) confirmed one more real defect and two copy problems, fixed before the
  fourth run: the surplus of a multi-visit row was attributed to the newest row, which moves with every new visit, so an
  «في نمو» / «أبطال» transition could be queued twice on different days (now each row stands for its own visits,
  `TxSnap.visits`, and any leftover is counted before the first row: attribution never moves); a return to the welcome
  band after a long absence re-sent «أهلا بك… مكافأتك الأولى» (the welcome band is now the issue-time event only); a
  multipass renewal resets the visit counter but the old rows stayed in the walk (`TxSnap.reset`); the RFM preset text
  described only the visit path (now both paths, and «مبتدئ» its own sentence); the points threshold hint promised «مرة
  واحدة» (now honest). Unit file **46/46**.
- Fourth server run (after the third review's fixes): unit 17/17 files, focused 13/13, full **136 passed / 0 failed / 2
  skipped**, `showcase:check` OK.
- Fourth adversarial review (2 lenses + verifier, on the walk's last delta) confirmed one more defect and three small
  ones, fixed before the fifth run: every `adjust` row on a multipass card was read as a renewal, so a dashboard «تعديل
  يدوي» dropped the card's visit history (a second «في نمو», or a lost one); the renewal is now only the scanner's
  adjust row. Happy hours no longer overstate a visit-mode row's visits (the divisor uses `inHappyHours` at the row's
  instant); the programme config is parsed once per programme, not per customer card, and the referral-reminder branch
  reuses it instead of a second `card.findMany`; `VISIT_KINDS` is exported from `pushRules.ts` instead of duplicated; the
  RFM event's dedupe key is per customer (a late-synced offline scan on another card of the same customer the same day
  is one send). Unit file **47/47**.
- Fifth server run (the final code; copy `/opt/silah/r33e`, patch applied with `git apply`): unit 17/17 files, focused
  13/13 (round33, round28, hardening-r6d, round27), full **136 passed / 0 failed / 2 skipped**, `showcase:check` OK
  (showcase trial=false, paidUntil=null, not suspended; 0 `@silah.test`). Copy and temp files deleted, :3101 free.
- Not covered by a test: the happy-hours divisor for a visit-mode row (scheduler mapping, database-bound) and the
  per-customer dedupe key (a late offline sync on a second card); both are small, reviewed, and typed.

## 4. Owner steps

- None before deploy. After deploy nothing to configure: the presets keep their settings. Worth a look in the
  dashboard: the RFM preset descriptions and the custom-rule hint under «بلوغ عدد معيّن من الأختام».

**Deployed 2026-12-20** (0cd424f, together with round 34 e5ee072): live checks and `showcase:check` OK.
