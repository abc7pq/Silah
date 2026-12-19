# Round 34: send-time guards and promotions (2026-12-20)

Owner: «بعدين ابدأ» after round 33 (start round 34 of `docs/PLAN-2026-12-REVIEW2-FIXES.md` without waiting). Design as
decided in the plan (decision 5: a 48-hour wait, then a visible «لم تُرسل») and in its round-34 row; no migration.

## 1. What was fixed

| Review # | Fix | Files |
| --- | --- | --- |
| M12 + L13 | A scheduled message whose card is **paused** at its time stays «مجدول» (its time is not moved; the scheduler re-checks it every tick) until **48 hours** after its time, then ends as a visible **«لم تُرسل»** (new `PushMessage` status `skipped`) in the push history, the customer's profile and «المهام المجدولة». A withdrawn marketing consent, a card the customer removed, a test card or a deleted card end it «لم تُرسل» at once, instead of «أُرسل» to nobody. A promotion push follows the same policy: a paused card or a paused promotion makes its job wait (re-checked every 15 min, no attempt used, the panel says «البطاقة موقوفة: ينتظر إعادة تفعيلها»), 48 hours after the push time it ends «لم تُرسل: البطاقة موقوفة»; a test card or a deleted card end it «لم تُرسل» at once (new `ScheduledJob` status `skipped`, grey, never red). Owner decision M5 (round 28) is unchanged: a **suspended merchant's** message waits without a bound | `app/src/lib/scheduler.ts` (`sendDueScheduledPushes`, `runPromotionPush`, `runDueJobs`, `Skip`, `FINISHED_JOB`, `listScheduled`, `pruneOldRows`), `app/src/components/messages/ScheduledPanel.tsx`, `app/src/app/dashboard/messages/push/page.tsx`, `app/src/app/dashboard/customers/[id]/page.tsx` |
| L16 + L32 | One pure module `src/lib/sendGuard.ts`: `sendBlock(cc, customer, card)` (card gone → customer card removed → no consent → card paused → test card), `pickSendCard(cards)` (the first card still held **with push on**, else the first still held, else none), `waitOrSkip(block, dueAt)`. Used at send time in every push_send job (`runPushSend`: a paused card waits up to 48 h from when the job was queued, everything else ends «لم تُرسل» with no log row), in the scheduled single-customer branch, in the mass fan-out (`enqueuePushFanOut` now picks the card per customer; before, the customer's first card was taken even when removed or of another programme, and that customer was silently dropped) and in the profile's send form (`sendCustomerPush`), which now says why: «أزال العميل بطاقة «…» من محفظته…», «البطاقة «…» موقوفة مؤقتًا…», «البطاقة «…» تجريبية (غير مفعّلة)…» (the same advice as the mass send: «فعّلها من صفحة البطاقات ثم أعد المحاولة»), or the consent sentence. The unused `fanOutPush` (one send path without any guard) was deleted | `app/src/lib/sendGuard.ts` (new), `app/src/lib/scheduler.ts`, `app/src/app/dashboard/customers/actions.ts` |
| L12 + L15 | Deleting a promotion (builder dialog `DELETE /api/cards/{id}/promotions/{pid}` and the promotions page action) deletes its **pending** push jobs in the same transaction (`pendingPromotionJobsOf`: the start / end jobs and the per-recipient parts a push already fanned out; a running job finishes on its own). `runPromotionPush` ends quietly («تم») when the promotion is gone, instead of three failures and «فشل». Deleting a **card** now deletes its promotions (all statuses; before: paused, left as «—» on the promotions page and re-activatable) with their pending jobs, the pending per-recipient jobs of its scheduled messages, and (after the transaction) the **finished** send jobs of its holders, whose payload still names them (`purgeScheduledJobsFor`, the same purge a customer erasure uses); the response carries `deletedPromotions` and `removedJobs` | `app/src/lib/scheduler.ts`, `app/src/app/api/cards/[id]/promotions/[pid]/route.ts`, `app/src/app/dashboard/actions.ts`, `app/src/app/api/cards/[id]/route.ts`, `app/tests/e2e/hardening-r6d.spec.ts` |
| L10 | A promotion push saved without a time (the date field's hour box left empty) goes out at **09:00 of the first day** (start) / **17:00 of the last day** (end) on the Riyadh clock, not at 00:00 / 23:59: `promoPushAt()` fills the default at save in the builder (an empty time field shows «إن تركته فارغًا يُرسل الساعة 09:00 من أول يوم في العرض» and follows the dates until then, so moving the dates never leaves a push on the old day), on the server when the promotion is stored, and in the scheduler for rows saved before this round with an empty time. The builder's «الملخص» tab lists the effective send times. A typed time is kept as it is. **Rows saved before this round** keep their old key: `schedulePromotionPushes` checks for a job under the push's legacy instant (00:00 of the first day / 23:59:59 of the last) and makes no second job when one exists, so the moved default never re-sends a push that already went out | `app/src/lib/cardModel.ts` (`promoPushAt`, `PROMO_PUSH_HOUR`), `app/src/lib/cardApi.ts`, `app/src/lib/scheduler.ts` (`promoPushes`), `app/src/components/builder/PromotionModal.tsx` |
| L17 | Segment date filters read a bare date as a **Riyadh calendar day**: «قبل 2026-12-20» = before its first instant, «بعد 2026-12-20» = after its last (`riyadhDateBound`), in `matchRule` and in both SQL translations (`createdAt`; `lastVisitAt` / `expiresAt`), so a customer who joined at 01:00 Riyadh is no longer «before today». «أيام حتى عيد الميلاد»: a 29/02 birthday is celebrated on 28/02 in a common year (`daysToNextBirthday`) instead of rolling to 1 March | `app/src/lib/cardModel.ts`, `app/src/lib/pushRules.ts`, `app/src/lib/segments.ts` |
| L37 + L38 | `runPushSend` checks the customer card again after delivery and before the log row (an erased customer gets no new row with their name); every job-completion write in `runDueJobs` and every status write in `sendDueScheduledPushes` is an `updateMany` guarded on the claimed status, so a row deleted while running (customer erased, promotion or card deleted) no longer throws out of the loop. Deleting a card strips the customer name from its holders' `OutboxLog` rows («سارة · 123456-789-012» → «123456-789-012») with one SQL update per 500 serials inside the delete transaction; the send history stays, the customer's profile still finds the rows by serial | `app/src/lib/scheduler.ts`, `app/src/app/api/cards/[id]/route.ts` |

Choices recorded (the plan left them open): the paused-card wait is measured from the message's own time (`PushMessage.scheduledAt`,
never moved) and, for a queued send job, from when the job was made (`ScheduledJob.createdAt`); the re-check interval is
the plan's 15 minutes for jobs (`BLOCK_RETRY_MS`) and every tick for scheduled messages. The terminal state is a new
status `skipped` on both tables (label «لم تُرسل», grey), listed for 7 days in «المهام المجدولة» and pruned with the other
finished jobs. A skipped **job** carries its reason (`lastError`, shown once after the badge, without repeating «لم
تُرسل»); a skipped **message** has no reason column, so its badge carries a tooltip and the panel item a one-sentence hint
listing the possible reasons (`SKIPPED_HINT`): a visible deviation from the plan's «لم تُرسل: البطاقة موقوفة» in the message
tables, recorded here rather than adding a column. The wording «لم تُرسل» (feminine, agreeing with «رسالة») is the plan's
own wording (decision 5) and is used everywhere; the other badges in those columns («أُرسل», «مجدول») agree with «إشعار».
A message that is only **waiting** keeps its planned recipient count (only a skipped one shows 0). The scheduler reads due
messages in pages of 20 (up to 5 a tick), oldest first, and excludes the ones it just left waiting from the next page,
so one merchant's paused card cannot hold the other merchants' due messages. The tick log line and the dev «تشغيل دورة
الآن» summaries count skipped jobs («لم تُرسل …»). A blocked send writes **no** `OutboxLog` row: a row would tell the merchant that a customer withdrew
consent, and a removed card's name must not be logged again. Pausing a promotion does not delete its pending jobs: they
wait (up to 48 h) like a paused card's. The wallet admin test message (`/api/wallet/admin`, round 31) is not a customer
send and keeps its own checks. The suspended-merchant wait of round 28 stays unbounded (owner decision M5).

## 2. Not done

- The rest of plan v2: rounds 35 (wallet state), 36 (scanner + kiosk), 37 (admin + account), 38 (deploy script), then
  the after-launch list.
- More than 100 due scheduled messages in one tick (5 pages of 20): the rest wait for the next tick a minute later.
  Not a launch-scale problem; noted.
- `pickSendCard` ignores the programme's status: for a fan-out with no card (`cardId` null, a legacy «كل البطاقات» row
  only) a customer whose first held push-on card is on a paused programme waits or skips even if another held card is on an
  active one. Every caller today passes a card, so no live path reaches it; recorded.

## 3. Verification

- PC: `npx tsc --noEmit`, `npx eslint .` clean; new `tests/unit/round34.test.ts` **49/49** (`sendBlock` table, `waitOrSkip`
  at 1 h / 47 h 59 / 48 h / 3 days, `pickSendCard`, `promoPushAt` defaults and Riyadh day of a `Date`, `riyadhDateBound`
  bounds and the 01:00 Riyadh join, `daysToNextBirthday` 29/02 cases, `pendingPromotionJobsOf`); `round27`,
  `round8-scheduler`, `round28`, `round30` unit files still green.
- Adversarial review of the diff (Workflow: correctness, regressions/tests, rules/privacy/copy + a verifier): see §3a.
- Server (`/opt/silah/r34`, the round-33 staged patch + this round applied; detached script, log polled from the PC):
  see §3b.
- New `tests/e2e/round34.spec.ts` (four serial tests on the :3101 server through `POST /api/scheduler/tick`): a scheduled
  message on a paused card stays «مجدول» over two ticks (its time untouched), is sent once after re-activation (one
  `OutboxLog` row after two more ticks), a 49-hour-late one and a no-consent one end «لم تُرسل» with no job and no row,
  and both dashboard tables show «لم تُرسل»; a queued send job waits for a paused card (attempts 0, «ينتظر», runAt +15
  min), goes out once re-activated, ends «لم تُرسل: البطاقة موقوفة» when queued 49 h ago, «لم تُرسل: بطاقة العميل
  محذوفة» for a removed card, and the panel shows it grey; a promotion saved without times gets `T09:00` / `T17:00`, its
  start job runs at 06:00Z, waits on a paused card, ends «لم تُرسل» 49 h late, is deleted with the promotion (0 pending
  jobs), and an orphan job ends «تم» on its first run with no failed job; a promotion saved before this round (empty time)
  whose start push already has a job under the old 00:00 key gets no second job, and the same promotion without that job
  gets its 09:00 job; deleting a paused card with a customer deletes
  its promotion, its three pending jobs and the holder's finished send job (`deletedPromotions` 1, `removedJobs` 4),
  keeps the promotion's finished job, strips the name from two log rows and leaves the summary row and another card's row
  untouched, and the promotions page shows the empty state. `hardening-r6d.spec.ts` asserts `deletedPromotions` and 0 promotions left.

### 3a. Review findings

Workflow `review-round34` (3 reviewers over the round-34-only diff + 1 verifier that tried to refute each finding;
4 agents, ~15 min). 15 findings, all **confirmed** by the verifier, all fixed before the second server run:

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| C1 / R1 | high | `round28.spec.ts` never activates its card (POST /api/cards makes a test card); the new test-card guard turned its message «لم تُرسل» instead of «أُرسل» | The spec activates the card (its subject is the suspension, not a test card). The behaviour is plan decision 5 |
| C2 | medium | A promotion saved before this round with an empty push time got a **new** job key (09:00 instead of 00:00); within the 2-day window a start push already sent would go out again to the whole card | `promoPushes` returns the push's legacy instant; `schedulePromotionPushes` looks those keys up and makes no job when one exists (any status). e2e covers it |
| C3 | medium | Messages waiting on a paused card stayed at the head of the 20-row due list every tick; 20 of them would starve every other merchant's due message for up to 48 h | Due messages are read in pages of 20 (up to 5 a tick), oldest first, and the ids just left waiting are excluded from the next page |
| C4 | low | Switching a push on wrote the 09:00/17:00 default into the time field as if typed; moving the dates afterwards left the push on the old day | The toggle no longer fills the field: an empty field shows the hour it will use and follows the dates; the default is stored at save |
| C5 / UX-2 | low | A message merely waiting had its recipient count overwritten with 0 («مجدول · 0» for up to 48 h) | Only a skipped message is set to 0 |
| C6 | low | A skipped job read «لم تُرسل … · لم تُرسل: البطاقة موقوفة» (badge + reason) | The panel strips the prefix from a skipped job's reason |
| UX-1 | medium | A skipped **message** showed a bare «لم تُرسل» with no reason (PushMessage has no reason column); the plan asked for a visible reason in both tables | Tooltip on the badge (push history, customer profile) and a hint on the panel item listing the possible reasons; recorded above as a deviation |
| COPY-1 | low | «لم تُرسل» is feminine while the neighbouring badges («أُرسل», «مجدول») agree with «إشعار» | Kept the plan's own wording everywhere; recorded above |
| COPY-2 | low | The profile's refusals differed from the mass-send wording for the same card state, and the removed-card sentence told the merchant to issue a new card even when the customer holds another live card | Reworded: «أزال العميل بطاقة «…» من محفظته… اختر له بطاقة أخرى أو أصدر له بطاقة جديدة», and the test-card sentence now matches the mass send («غير مفعّلة… فعّلها من صفحة البطاقات ثم أعد المحاولة») |
| R2 | low | The new `jobs.skipped` counter was not in the tick's `busy` sum, its log line or the two dev tick summaries | Added everywhere |
| R3 | low | The suspended-merchant branch still used `update` instead of the claim-guarded `updateMany` (L37) | Changed |
| DOCS-1 | low | Report placeholders and handbook not yet updated | This section, CLAUDE.md §2/§10, PROJECT-STATE §4 |
| missed 1 | low | The `ScheduledJob.status` schema comment did not list `skipped` | Comment updated (no migration) |
| missed 2 | low | L38 gap: finished send jobs of a deleted card's holders kept «name · serial» in their payload for 30 days | The card DELETE purges them after the transaction (`purgeScheduledJobsFor`, by customer-card id); e2e asserts no job names the holder |
| missed 3 | note | `pickSendCard` ignores the programme status (no live path reaches it) | Recorded in §2 |

The verifier also confirmed as **not** regressions: rule sends (only active cards and consenting customers are queued, so
the new guard changes them only when the state changes between queueing and sending), round 29 L9 (the suspended-merchant
Postpone runs before any guard), hardening-r6d, round 33, and the legacy-key change (a still-pending old-time job ends
«تم» quietly). Round 34 e2e test 1 also changed: the customer-profile check opens the «إرسال إشعار» tab
(`?tab=push`), where the sent-messages table lives (the first server run failed on the profile tab, not on the code).

### 3b. Server run

Copy `/opt/silah/r34` of the live checkout (cc098ae) + the PC patch (round 33 staged + round 34), detached script, log
polled from the PC; the copy, the throw-away wallet keys and the patch deleted afterwards; secrets blanked on the :3101
server.

| Run | Unit | Focused (round34, round28, round29, hardening-r6d, round33) | Full desktop suite | Leftovers / showcase |
| --- | --- | --- | --- | --- |
| 1 (2026-12-19 22:18Z, before the review fixes) | all 18 files passed (round34 49/49) | 15 passed / 2 failed / 3 did not run: round28 M5 («sent» vs «skipped»: the test's card was a test card, review C1) and round34 M12 (the customer-profile check opened the profile tab, not «إرسال إشعار»); the three later round-34 tests did not run (serial mode) | 135 passed / 2 failed (the same two) / 2 skipped / 3 did not run | 0 `@silah.test`; showcase OK |
| 2 (22:40Z, after all 15 review fixes) | all 18 files passed | 19 passed / 1 failed: round34 L15, the test's own assertion (it listed every `OutboxLog` row of the merchant and met the sign-up e-mail row; the two «name · serial» rows **were** stripped) | **139 passed / 1 failed** (the same assertion) **/ 2 skipped** | 0 `@silah.test`; showcase OK |
| 3 (22:55Z, round34.spec only, after restricting that assertion to push rows) | — | round34.spec **4 passed** (39 s) | — | 0 `@silah.test`; showcase OK |

Nothing else changed between runs 2 and 3 (one `where` clause in the test). The two skipped tests are the usual
Apple-device ones.

## 4. Owner steps

None. **Deployed 2026-12-20** (e5ee072, with round 33 = 0cd424f): pages 200, /dashboard 307 → /login, cross-site POST 403, health ok, 0 journal warnings after the first ticks, `showcase:check` OK. No migration, no env change. After the deploy, `npm run showcase:check` as after every round.
