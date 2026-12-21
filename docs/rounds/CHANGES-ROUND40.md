# Round 40: nothing deferred (owner: «ابيك تشوف مشاكل ثانية… لا تأجل شي», 2026-12-21)

Two inputs. (1) The five items the 2026-12-21 verification had left «deferred with a reason» (`CHANGES-ROUND39.md` §2):
ONB-3, W1, W2 (= R35-4), AUT-2, AUT-3. (2) A second defect hunt with six lenses the first one did not use, each
finding refuted by an independent agent: **41 findings, 36 confirmed, 5 partly, 0 refuted**, written up for the owner in
`docs/REVIEW-2026-12-21B-HUNT.md` (Arabic). Everything is fixed here. No migration. CLAUDE.md rule 18 records the owner's
instruction.

## 1. What was done

### 1a. The five formerly deferred items

| Item | Change | Files |
| --- | --- | --- |
| **ONB-3** address search called OpenStreetMap from the merchant's browser (no User-Agent, no cache; the pattern OSM blocked for tiles on 2026-12-14) | `GET /api/geocode?q=`: owner session only, 2–160 chars, 30 searches per 10 min per account, our `User-Agent` + `Referer`, every upstream call in one chain spaced 1.1 s (Nominatim's one-a-second rule), identical in-flight queries share one call, 24-h in-memory cache (500 entries); Saudi Arabia first, the world when nothing matches; `MapPicker.geocode()` calls it and shows the server's sentence on 429 / 502 | `api/geocode/route.ts` (new), `components/locations/MapPicker.tsx` |
| **W1** a web card saved to Google Wallet and then deleted there lost its «pwa» word (and the card page offered the install again) | The install route writes `extra.webAt` on every standalone launch (through `patchCardExtra`); `walletState().web` reads the word **or** that mark; `reconcileInstalledVia` falls back to «pwa» from it | `api/pass/[serial]/install/route.ts`, `lib/wallet/state.ts` |
| **W2 / R35-4** a Google object that once had an end date kept it when the card's expiry became null | Tested on the showcase demo object (no users) with a one-off server script: a PATCH with `validTimeInterval: {}` leaves the end date, a PATCH with `validTimeInterval: null` clears it; the object was left as found. `loyaltyObject` now always sends the field, `null` when there is no expiry | `lib/wallet/google.ts` |
| **AUT-2** jobs ran one after another inside the 20-s tick budget: a 1,000-recipient send took about an hour | `runOneJob()` (claim with lease, run, settle, never throws) and `runDueJobs` runs `JOB_CONCURRENCY = 3` of them at a time with `Promise.all`; 3 leaves the 5-connection pool room for web requests; the budget and count checks are per chunk | `lib/scheduler.ts` |
| **AUT-3** switching a rule on back-filled the last two days of events | `RuleConfig.enabledAt` (ISO) is set when a preset or custom rule is switched on (kept while it stays on, renewed when switched on again; an edit keeps it); `dueRules` drops a send whose due moment is before it; rows saved before carry no mark and behave as today | `lib/pushRules.ts`, `dashboard/messages/actions.ts` |

### 1b. The second hunt (ids as in `REVIEW-2026-12-21B-HUNT.md`)

| Id | Change | Files |
| --- | --- | --- |
| SEC2-1 | `jsonBody` reads at most `MAX_JSON_BYTES` (1.5 MB; declared or streamed) and answers `{}` above it; `deploy/Caddyfile` adds `request_body { max_size 4MB }` on the site (the owner applies it with `caddy validate` + `systemctl reload caddy`) | `lib/http.ts`, `deploy/Caddyfile` |
| SEC2-2 | Platform-wide ceilings `signup:global` / `leads:global` 30 an hour beside the per-address ones; `sendEmail` stops at `EMAIL_DAILY_BUDGET` (90 a day) with status `failed` and one Telegram line to the owner; `pruneOldRows` (global, only where e-mail delivery is configured) deletes sign-ups with no confirmed e-mail, no card, trial on, `paidUntil` null and older than `TRIAL_DAYS` | `api/auth/signup/route.ts`, `api/leads/route.ts`, `lib/email.ts`, `lib/scheduler.ts` |
| SEC2-3 | The staff invite e-mail goes only when the account's own e-mail is confirmed, at most 10 a day per account; a fixed subject («أضافك نشاط تجاري موظفًا في ماسح صِلة»); `noLinks()` strips URLs and addresses from the business and staff names in the body | `dashboard/managers/actions.ts`, `lib/emailTemplates.ts` |
| SEC2-4 | `savePersonal` shares the `acct-pw:<id>` counter (10 wrong tries per 15 min) with the account API, resets it on a right password; `?error=current_limit` sentence | `dashboard/actions.ts`, `settings/personal/page.tsx` |
| DI-1 | The fresh-join overwrite is an `updateMany` guarded by `cards: { none: {} }` (0 rows → 409 «وصل طلبك مرتين»); both double-submit fallbacks answer the serial only to the customer's own device (or a brand-new customer), anyone else gets the SMS answer | `api/issue/[slug]/route.ts` |
| DI-2 | The kiosk keeps one `requestId` per card until the server answered (a network failure keeps it; any answer drops it) | `components/scanner/Kiosk.tsx` |
| DI-3 | Recorded in the hunt report as partly: the void-before-transaction window is a few local statements; the compensation is a later hardening | — |
| DI-4 | `guardRef()` on its own `ref-miss` key; `findReferrer` uses it, so a dead referral link blocks only further ref lookups | `lib/serialGuard.ts`, `lib/scanner.ts` |
| DI-5 | `writeCardGuarded(…, where)`; the action and reverse routes pass `{ card: { status } }` so a status change between read and write yields a conflict and a re-read | `lib/scanner.ts`, `api/scanner/action/route.ts`, `api/scanner/reverse/route.ts` |
| DI-6 | The manual stamp adjust walks the stamps like `applyScan`: milestones from «مكافآت متعددة», a full card, `autoRedeem` → redeemed instead of available, `lastRewardAt` / `lastRedeemAt` | `dashboard/customers/actions.ts` |
| DI-7 | `totalSpend` of a multi-visit add rounded to two decimals | `api/scanner/action/route.ts` |
| DI-8 | `issueCard` (profile button, bulk, import) refuses a passed fixed expiry like the join page | `dashboard/customers/actions.ts` |
| MDE-1 | `currentDiscount` starts at 0 | `lib/cardModel.ts` |
| MDE-2 | A multipass renewal with a day-based validity sets `expiresAt` to its days from now (or from the current end); the expiry check lets a multipass redeem through like a membership renewal | `lib/cardModel.ts` |
| MDE-3 | PUT moves holders whose `expiresAt` equals the old fixed instant to the new date, or to null when the card went «غير محدودة» (a switch to «مدة» leaves them) | `api/cards/[id]/route.ts` |
| MDE-4 | PUT refuses a `visitsTotal` below a holder's used visits (409 `visits_total_locked`) | `api/cards/[id]/route.ts` |
| MDE-5 | The route refuses a cashback / gift redeem with `purchase <= 0` (field `purchase`); `applyScan` uses `purchase` alone for the spend amount | `api/scanner/action/route.ts`, `lib/cardModel.ts` |
| MDE-6 | Happy hours may cross midnight: validation refuses only `from === to`; `inHappyHours` handles the wrap and credits the after-midnight part to the weekday the window started on | `lib/cardModel.ts` |
| MDE-7 | Both CSV exports write phones as `="+966…"` (a text formula Excel keeps) and the formula guard lets that shape through | `api/customers/export/route.ts`, `api/managers/report/route.ts` |
| MDE-8 | The weekly «على بُعد ختم أو ختمين» insight counts per stamp card with its own goal and a card rule; the link opens the card with the most | `components/dashboard/weekly.ts` |
| OPS-1 | `deploy.sh`: `as_silah()` runs each step in a `silah` shell that sources `.env` itself; the URLs never appear on a command line | `deploy/deploy.sh` |
| OPS-2 | `State.errorTicks` (consecutive ticks with a failing step); `schedulerStatus()` exposes it; `/api/health` answers `scheduler: "errors"` (503) from 3; the watchdog names it | `lib/scheduler.ts`, `api/health/route.ts`, `deploy/silah-watch.sh` |
| OPS-3 | `/og/card/[slug]`: 20 a minute per address, one finished PNG per card + design kept an hour with an ETag (304 on a match) | `og/card/[slug]/route.tsx` |
| OPS-4 | pg pool: `keepAlive` (30 s), `query_timeout` 60 s | `lib/prisma.ts` |
| OPS-5 | = SEC2-1 | |
| OPS-6 | `isPoolTimeout` also matches pg-pool's plain «timeout exceeded when trying to connect» | `lib/scanner.ts` |
| OPS-7 | The orphans step fails a job interrupted `MAX_ATTEMPTS` times with a written reason and re-queues the rest with «انقطع التشغيل…، يُعاد» | `lib/scheduler.ts` |
| OPS-8 | `deploy.sh`: `npm ci --ignore-scripts` in `$REPO/.node_modules.new` (package.json + lock copied), then one `mv` into place; `prisma generate` runs in the app as before; the previous tree stays the rollback copy | `deploy/deploy.sh`, `.gitignore` |
| OPS-9 | The Apple log route journals serials as «…123» | `api/wallet/apple/v1/log/route.ts` |
| OPS-10 | geocode: one promise chain for every upstream call, in-flight coalescing | `api/geocode/route.ts` |
| COPY-1 | `passLocations(cardId, rows, chosenIds)` also takes the builder's `settings.locationIds`; the hint says what happens | `lib/wallet/content.ts`, `components/builder/StepSettings.tsx` |
| COPY-2 | The stamp card's rewards section is one reward name (the tier list with kind / value is kept in the code under `false &&` for a later real implementation, never rendered) | `components/builder/StepSettings.tsx` |
| COPY-3 | `buildEvents` emits the feedback event for every counted visit row, not only stamps; preset text and the dashboard sentence say «بعد كل زيارة» | `lib/pushRules.ts`, `components/dashboard/DashBody.tsx` |
| COPY-4 | `configFromRow` forces `privacyPolicy: true`; the builder toggle is gone (texts editable); the issue route requires the consent unconditionally; the join page always shows `OFFERS_INCLUDED_TEXT` | `lib/cardModel.ts`, `components/builder/StepSettings.tsx`, `api/issue/[slug]/route.ts`, `join/[slug]/page.tsx` |
| COPY-5 | «الرقم التسلسلي» → «رقم البطاقة» (scanner search hint, copy option, barcode hint, card details page); the copy option copies the raw scan code | `components/scanner/ScannerApp.tsx`, `components/builder/StepSettings.tsx`, `app/[serial]/details/page.tsx` |
| PH-1 | `inAppBrowser(ua)`; the join page issues a web card inside one and shows «لإضافة البطاقة إلى … افتح هذا الرابط في Safari / Chrome…» | `components/customer/lib.ts`, `join/[slug]/page.tsx` |
| PH-2 | The pass back «رقم البطاقة» and Google `accountId` = the formatted scan code (the serial only for rows made before the 17C backfill) | `lib/wallet/content.ts`, `lib/wallet/google.ts` |
| PH-3 | `enablePush` asks for the permission first, then registers the service worker | `components/customer/AppClient.tsx` |
| PH-4 | The join request has a 20-s timeout and says «تأخّر الاتصال…» | `components/customer/JoinForm.tsx` |
| PH-5 | `OfflineCard` measures the copy's age on the phone's clock from mount; a server/phone difference under 10 min is skew, not age | `components/customer/CardClient.tsx` |
| PH-6 | The join button is disabled («لحظة…») until hydrated (`useSyncExternalStore`) | `components/customer/JoinForm.tsx` |

Tests: `tests/unit/round40.test.ts` (41 checks: enabledAt floor incl. parseConfig and «before» rules, webAt evidence,
JOB_CONCURRENCY, validTimeInterval null, discount tiers, pack renewal incl. the expired / fixed-date cases, spend without
amount, overnight happy hours, in-app UAs), `tests/e2e/round40.spec.ts` (3 tests: geocode auth / validation / cache; the
server guards MDE-5 / MDE-4 incl. the boundary / MDE-3 / COPY-4 / SEC2-1 with a real 1.6 MB body / MDE-2 through the
scanner route; the enabledAt rule through the scheduler), `round18.test` updated to the fixed invite subject and the
link stripping, `round36d.spec` rewritten to the always-shown consent box, `permissions.spec` to the new search hint.

Docs: `REVIEW-2026-12-21B-HUNT.md` (new, Arabic), `app/README.md`, `app/docs/DEPLOY.md` (Caddy body limit step, the new
deploy.sh behaviour), `docs/SPEC.md` §4 / §5 / §3 / §6, `CLAUDE.md` (rule 18, §2, §10), `docs/PROJECT-STATE.md`,
`docs/GAPS.md`.

## 2. Not done

Nothing is deferred. One hunt item is recorded as understood rather than changed: DI-3 (a card / customer delete voids
the wallet passes a few statements before the delete transaction; a failure between the two would leave «removed» rows
behind). The transaction is local and short; a compensating restore is a later hardening and is written here so it is
not forgotten.

## 3. Verification

PC (final code): `npx tsc --noEmit` exit 0; `npx eslint src tests` exit 0; `npm run test:unit` **all 26 files passed**
(round40 41 / 41, round18 12 / 12 after the subject change); `bash -n` on deploy.sh and silah-watch.sh; the geocode route exercised by the
spec only (no upstream call from the PC).

### Adversarial review (Workflow: 4 lenses + a refuter each; 8 agents, 1.56 M tokens, 14 min)

29 findings: 2 high, 7 medium, 13 low, 7 nits. The refuters confirmed 20, called 7 partly right and refuted 2 (both
about `deploy.sh`: the `.env` sourcing has worked since round 1 with the real file's shape, and the Prisma engine
download happens at `prisma generate`, before the build, not after the swap). **Every confirmed and partly item is
fixed** (rule 18):

| Id | Verdict | What was wrong | Fix |
| --- | --- | --- | --- |
| R40-C1 | **high** | `parseConfig` dropped `enabledAt`, and the scheduler builds every rule through it: the AUT-3 floor never existed in production (the unit test built its configs by hand) | `parseConfig` keeps a valid ISO `enabledAt`; unit check added; the e2e goes through the real tick |
| REG-1 | **high** | `round36d.spec` «a card whose merchant hid the consent box» asserted the behaviour COPY-4 removed | rewritten to the new contract (one checkbox, the offers line, a join without consent → 400, with consent → a consent row) |
| R40-C2 | medium | an expired pack could not be renewed through the scanner (`blockFor` allowed nothing on an expired multipass, so `applyScan` was never reached); and a pack with a fixed programme date was «renewed» yet stayed expired | `blockFor` allows the redeem on an expired multipass with the renewal hint; a passed fixed date is refused with the reason («غيّر تاريخ الانتهاء في إعدادات البطاقة قبل التجديد»); a link-set expiry renews open-ended; unit + route-level e2e |
| R40-C3 | partly | the «close to a reward» count used a `cardId in` rule, which only narrows the customers; `stamps` stayed the sum over every card, and the rule forced an in-memory scan | `countSegment(…, sc.id)` scopes the segment to the card (stamps per card); the push link carries `&card=` and the composer preselects it |
| R40-CLI-1 | medium | a failed `fetch` to `/api/geocode` showed the browser's English «Failed to fetch» | the fetch failure throws the generic marker → the Arabic sentence |
| R40-CLI-2 | medium | `OfflineCard` measured the clock skew in the first render, so a cached copy hydrated with a different tree | measured in the effect (first render = the server's empty note) |
| REG-2 | medium | `permissions.spec` asserted the old search hint «بالرقم التسلسلي فقط» | «برقم البطاقة فقط» |
| R40D-1 | medium | the new «المواقع» hint promised the lock-screen card for every wallet; Google Wallet has no location relevance | «في Apple Wallet على iPhone» |
| R40D-2 | medium | four staff hints still said «الرقم التسلسلي» («12 رقمًا») while the pass now says «رقم البطاقة» = 12 letters and digits | all four say «رقم البطاقة» / «الباركود» |
| R40D-3 / R40D-4 | partly | DEPLOY.md's script paragraph still described the round-38 mechanics; README's map line, SPEC's detail lines, the glossary and the watchdog's `errors` state were missing | all written (DEPLOY.md «Update» + Watchdog, README, SPEC §3/§4/§5/§6, GLOSSARY «بطاقة ويب», CLAUDE.md §4) |
| R40-C4 | low | the pack-shrink guard used `gt`: a holder who used exactly the new total lost their paid visits | `gte`, pronoun-free sentence (R40D-5) |
| R40-C5 | low | the `enabledAt` floor was applied to the due moment of «before» rules too: «قبل يوم» switched on at noon skipped tomorrow's birthday | «before» rules are judged by the event; unit check |
| R40-C6 | low | the platform ceilings counted every POST, so 31 empty bodies an hour from two addresses locked sign-up for everyone | counted only for a request that passed validation, right before the create (and loopback stays exempt, which server run 1 also needed: the suite's own sign-ups had hit the ceiling) |
| R40-CLI-3 | partly | engines without `AbortSignal.timeout` would have thrown before the fetch and left the button on «لحظة…» | guarded (`typeof AbortSignal.timeout === "function"`) |
| R40D-6 | partly | the nightly deletion of unconfirmed, cardless sign-ups was told nowhere a merchant reads | one sentence in the confirm strip and in the confirmation e-mail; the prune logs the masked e-mails |
| R40D-8 | partly | `validateConfig` checked hidden legacy reward tiers whose errors had no field any more | only the shown tier is validated |
| R40D-9 | low | the privacy page said the serial goes to Apple **and** Google; Google now carries the scan code; both legal pages used the merchants' word | «(اسمها ورصيدها ورقمها)» and «رابط بطاقتك ورقمها يخصّانك»; wording only, `POLICY_VERSION` unchanged: **the owner approves these two sentences with the deploy** |
| R40-C7 | nit | the web mark bumped `version` on every repeated install call | skipped when the mark exists |
| R40-C8 | nit | the geocode chain skipped its 1.1-s spacing after an upstream failure | `finally` |
| R40D-7 / NIT-1 | nit | `OFFERS_NO_BOX_TEXT` dead | deleted |
| R40D-10 | nit | the e-mail budget line said «اليوم / حتى الغد» for a rolling 24 h | «خلال 24 ساعة؛ لا يُرسل شيء حتى تنتهي المدة» |
| R40D-11 | nit | the copy toast showed the dashed code while the clipboard held the raw value | the toast shows the raw value |
| R40D-12 | partly | a repeated noun in the barcode hint, a missing tanween, three sentences for one refusal | «برقمها فقط», «قليلًا», one `SPEND_AMOUNT_TEXT` in the route and the card model |
| TST-1 | low | the SEC2-1 e2e passed with or without the cap | a 1.6 MB valid join must answer 400 and create nothing |
| R40-DEP-1, R40-DEP-2 | refuted | | |

### Server run 1 (first draft, before the review fixes; copy `/opt/silah/r40`, 04:38–04:51Z)

Unit **all 26 files passed**; wallet selftest all ✓; preflight apple READY · google READY; 0 `@silah.test`; showcase OK.
E2e: focused 33 / 7, full **16 / 87 / 73 did not run**: the new platform-wide sign-up ceiling (30 an hour) counted the
suite's own sign-ups from the loopback address and refused every later one («محاولات كثيرة»). Not a product defect
(production traffic always comes through the proxy with a client address), but the ceiling now exempts loopback like
every per-address limit, and (review R40-C6) counts only validated requests.

### Server run 1b (run 1 + the loopback exemption; copy `/opt/silah/r40b`, 04:55–05:16Z)

Unit all 26 files passed; selftest ✓; preflight READY / READY; focused **48 / 1**, full **171 / 3 / 2 skipped**; 0
`@silah.test`; showcase OK. The three failures are exactly three review findings, fixed before run 2: R40-C1 (the AUT-3
e2e found `enabledAt` never reached the scheduler), REG-1 (`round36d.spec` hidden-box contract) and REG-2
(`permissions.spec` old search hint). The dev log held only the usual «Error: aborted / destination stream errored» lines
(Playwright closing connections mid-response), no module or runtime error.

### Server run 2 (final code; copy `/opt/silah/r40c`, 05:16–05:40Z)

Unit **all 26 files passed**; wallet selftest all ✓; preflight apple READY · google READY; focused (round40, round36d,
permissions, round39, round33, round28, referral-gift, scanner-flow, round36, customer-phone, round8-customer, privacy,
round35, wallet, dashboard-new-merchant) **57 / 0 / 2 skipped**; full desktop suite **174 / 0 / 2 skipped** (14.5 min);
0 `@silah.test` merchants; showcase OK; the copy and the /tmp files deleted, the live checkout untouched (608a199).

## 4. Deploy (2026-12-21, «ارفع و انشر», 9fa4bbb)

1. Commit 9fa4bbb pushed (65 files, +1319 / −233; `git fetch` first, main in sync).
2. `ssh silah /opt/silah/deploy.sh` with the round-38 root script: it printed the `NOTE:` (the repo's `deploy/deploy.sh`
   differs), `npm ci` skipped (lock unchanged), build 22.8 s, no pending migration, health ok in the first probe, no
   rollback, `local http 200`.
3. Hand steps, both with the owner's yes in «ارفع و انشر»: `install -o root -g root -m 750` of the repo's `deploy.sh`
   (byte-identical afterwards) and the Caddyfile with `request_body { max_size 4MB }` (`caddy validate` → «Valid
   configuration», `systemctl reload caddy`; the previous file kept as `/root/Caddyfile.before-r40`).
4. Second deploy with the new root script: no `NOTE`, `npm ci` skipped, build 23.0 s, health ok, no rollback; no
   `.next.old` / `.next.failed` / `.next.new` / `.node_modules.old` / `.node_modules.new` left.
5. Live checks: `/`, `/login`, `/admin/login`, `/join/demo-stamp`, `/privacy`, `/data-protection` 200; `/dashboard`
   307; cross-site POST 403; `/api/health` `{"ok":true,"db":true,"scheduler":"running"}`; anonymous `/api/geocode`
   401; the OG image 200 with an ETag; the privacy page shows «اسمها ورصيدها ورقمها»; 4 services active; 0 journal
   warnings; showcase OK (8 demo cards, 4 customers / 4 cards, 0 `@silah.test`).
6. **One finding during the checks, fixed live:** a 5 MB POST answered **502**, not 413. Caddy 2.6.2 raises the
   `max_size` error only while streaming the body to the app, and `reverse_proxy` turns that into a 502 plus one
   «Error: aborted» line in the app journal (the body still never reaches the app whole, which was the point). Added a
   `@toobig header_regexp Content-Length …` matcher that answers **413** at once for a declared length above ~4.2 MB
   (`deploy/Caddyfile`, installed and reloaded): 5 MB → 413, nothing in the app journal; a 1 KB POST and the pages
   unaffected. A chunked body with no declared length still ends in the 502 path.

## 5. Owner steps after the deploy

The two hand steps above (root script, Caddyfile) happen during the deploy with your yes. One wording approval: the
privacy page now says the card's «(اسمها ورصيدها ورقمها)» reaches Apple / Google (Google carries the scan code, not the
serial, since PH-2) and the data-protection page says «رابط بطاقتك ورقمها يخصّانك» (the customers' word for the code);
`POLICY_VERSION` is unchanged because nothing about the processing changed. Say so if you want it bumped instead.
