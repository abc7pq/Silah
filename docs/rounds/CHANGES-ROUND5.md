# Round 5: plans, staff permissions, privacy, landing motion, polish, wallet review (2026-12-06)

The review asked for nine items. All nine were done, then everything was tested together on the dev server after the
owner's restart. Screenshots are in `compare/before-round5/` (before) and `compare/silah/` (after, `r5-*`). The
"Round 5 before/after" section is at the top of `compare/index.html`.

## Health check first
`HEALTH-CHECK.md` (written before any change).
- **Clean:** type check, lint, migrations, build, all 43 pages + 6 endpoints, and the scheduler.
- **One real bug found:** a race in the scanner's search box.
  - **Cause:** the 300 ms search timer was re-armed on every render, so pressing Enter with one match sometimes didn't open the card.
  - **Fix:** `ScannerApp.tsx` keeps the callback in a ref and cancels the timer on submit. That test now passes 16/16 across all four devices.

## Status
| # | Item | Result |
| --- | --- | --- |
| 1 | Plans and feature gates | ✅ Start / Grow / Business from `config/plans.ts`, limits in `lib/limits.ts`, enforced on the server, lock + Arabic upgrade message in the screen |
| 2 | Per-manager permissions | ✅ 6 permissions in the Add/Edit manager window, enforced in the scanner API and UI |
| 3 | Tools-section motion | ✅ timings and order match the reference; reduced motion respected |
| 4 | 21 polish gaps | ✅ 13 fixed, 8 kept on purpose (below) |
| 5 | Empty charts + Arabic digits | ✅ one action per empty chart; every number field accepts ٠-٩ / ۰-۹ / «٫» |
| 6 | Wallet review | ✅ small gaps fixed; big ones listed below |
| 7 | Page walk vs reference | ✅ 36 rows: 15 fixed, 9 match, 7 intentional, 7 handed on (all done) |
| 8 | Privacy (PDPL) | ✅ export / delete per customer, consent records, privacy pages, sign-in lockout |
| 9 | Landing effects at 1536 / 375 | ✅ section fade, CSS background change, AA text while it changes |

## 1. Plans and feature gates
- **Plans** (`config/plans.ts`): Start / Grow / Business with card, scanner and location limits and 9 features in the
  reference's order.
  - SAR prices are unchanged: 59/49, 119/99, 229/189.
  - They are flagged `PRICES_ARE_PLACEHOLDER` and shown with «سعر مبدئي».
  - `HOW-THEY-WORK.md` §2 records their live prices: $25/$45/$85 monthly, $19/$35/$69 yearly.
- **Messages:**
  - `lockedMessage(feature)` → «ميزة «X» متاحة في باقة … انتقل إليها من الإعدادات ← الباقة لتفعيلها.».
  - `limitMessage(kind, plan)` names the next plan and its limit, e.g. «… انتقل إلى باقة النمو لتصل إلى 10 حسابات للماسح.».
- **Server gates (the screen only mirrors them):**
  - **Custom field names and referral (Grow+):** card save keeps the stored values. Referral pays nothing at scan or at join.
  - **The 4 automatic pushes (Grow+):** can't be switched on.
  - **Custom push and automations (Business):**
    - Create and duplicate are refused (403); an edit can only switch them off.
    - The webhook trigger and the manual test run are refused.
    - The scheduler and event triggers skip them after a downgrade or when the trial ends. Waiting runs are cancelled with the message.
  - **API key (Business):** can't be regenerated.
  - **Limits:** cards, scanner accounts and locations all go through `effectivePlan` (Business during the trial).
- **Screens:**
  - `PlanLock` (lock icon, message, «ترقية الباقة») in the builder's field names and referral, auto-push, custom push,
    automations (list read-only, editor "view only"), integrations and the manager window.
  - Plan page (`settings/PlanGrid.tsx`): monthly/yearly switch with the saving, ⊕/⊖ list, current plan highlighted.
    Choosing a plan saves the plan and billing period only; no payment.
- **Landing pricing:** the same three plans and ⊕/⊖ list, «سعر مبدئي» under each price, and the 14-day trial line.

## 2. Per-manager permissions
- **Permissions** (`lib/permissions.ts`): earn, redeem, issue, customers, push, reports.
  - Stored as `Manager.permissions` (migration `20261206084000_r5_permissions_consents`); "" means all.
  - On plans without `staff_roles` every manager has all six; the boxes are shown ticked and locked.
- **Scanner API:**
  - `action` needs earn / redeem; `reverse` needs the permission of the original action.
  - `lookup`: without «customers», search is by serial or code only, and cards come back masked («سارة», `05••••••12`, no email or birthday).
  - `recent` returns first names and `perms`.
- **Scanner screen:**
  - A tab is hidden when its permission is missing, with the Arabic reason.
  - Today's counters are hidden without «reports» and not even computed on the server; the page now renders the permissions, so nothing flashes.
  - Kiosk is hidden without «earn».
- **Not built yet:** issue and push from the scanner don't exist, so «issue» and «push» are stored but have nothing to
  guard; a per-employee report doesn't exist either.

## 3 + 9. Landing motion
| Aspect | Theirs | Ours now |
| --- | --- | --- |
| Element reveal | opacity + 50px, 1s `cubic-bezier(0.19,1,0.22,1)` | same (was 40px) |
| Section entry | opacity 0.5s ease | same (was none) |
| Tool demo | fades up; reviews demo fades down | same (was the whole card as one block) |
| Tool bullets | icons fade in | ticks fade in, 120 ms stagger, when «+» opens |
| Background | per section, CSS 1s linear | same (was a JS tween) |
| Hover | buttons 0.2s ease-in-out, cards transform 0.3s ease | same |

- **Contrast:** text stays at least 4.59:1 on every painted frame while the background changes (Chrome 1536, iPhone 15 WebKit, Pixel 7).
- **Reduced motion:** nothing is hidden or animated, and the background switches instantly.
- **Stability:** CLS 0.0000 and no sideways scroll at any size.
- **«+» on each tool:** a real button with `aria-expanded`; the details are `inert` while closed; Escape closes and returns focus.
- **Push demo:** has a soft glow.
- **Not copied:** their ~260 ms pre-reveal wait and their repeated background re-sets. Ours reveals on entering view and changes once per section.

## 4. Polish gaps (13 of 21 fixed)
**Fixed:**
- Divider under split-pane titles.
- 32 px row actions with 18 px icons.
- One flat radio/checkbox style in both engines.
- Column dividers on table heads, plus sortable name and created columns in the customers table (the CSV follows the sort).
- Inbox 4th column always shown on xl.
- Dashboard title spacing.
- Grey filter chips.
- Closable ROI banner.
- The tanween and WebKit chart labels from earlier rounds: re-checked.

**Kept:**
- S8: Manrope weights fail only in Playwright's WebKit on Windows; Safari is fine. Static font files would be needed.
- S14: compact floaters, a round-2 decision.
- P7: one «save all» button on RFM.
- P8: no third-party logos; «التعليمات» links were added instead.

## 5. Empty charts and digits
- **Empty charts:** each one says one sentence and offers one action:
  - share the card link
  - open the scanner
  - send a push
  - issue a test card
  - add staff
  - add birthday to the form
  - turn on review requests
  - create a points card
  - turn on referral

  With no card at all: «أنشئ بطاقتك الأولى».
- **Digits** (`lib/digits.ts`, `components/ui/NumberInput.tsx`):
  - Fields always show Latin digits and accept Arabic-Indic and Persian digits, «٫» as the decimal mark, and «٬ , ،» as thousands separators.
  - Used in the builder, RFM, filters, push rules, automations, locations (lat/lng/radius), the customer +/− adjust, the scanner purchase amount and the kiosk delay.
  - Date and time fields no longer drop Arabic digits.
  - Verified with locale ar-SA in desktop WebKit, iPhone 15 WebKit, Pixel 7 and Chrome.

## 6. Wallet review (`scratchpad/r5/wallet-gaps.md`)
**Fixed:**
- **Pass layout:**
  - The Apple front now shows the builder's 2 fields; the rest moved to the back.
  - Logo only when a logo is uploaded.
  - The Google front matches the builder (fields 1 and 2, strip as hero image).
  - Code 128 stays Code 128 in both wallets.
  - Back-of-pass links are escaped.
- **Safe image loading:** `/` paths stay inside `public/`; remote images must be https, an image, and at most 2 MB.
- **Removing a card:** voided on the iPhone before the devices are forgotten.
- **Same-second updates:** two updates in the same second are no longer missed (version moves forward at least 1 s).
- **Errors:** wallet buttons show only when the credentials are valid; a failure returns to the card with an Arabic note (no English 500).
- **Refreshing passes already in wallets:**
  - card edits (design, fields, texts)
  - location add / edit / pause / delete
  - activation reset
  - customer rename
- **Deleting a customer:** voids their passes first. Google voids at once; iPhones get a refresh push but keep the last
  look, because the pass row is gone when the phone asks (an Apple limit).

**Big gaps, not done (decision or bigger work):**
- Deleting a whole card (cascade) doesn't void its passes first.
- No scheduled refresh for time-based changes, such as stamps expiring.
- The wallet settings page shows platform credential details to every merchant; it belongs in an admin view.
- The server-rendered strip uses system fonts; an Arabic font should be bundled.
- Google passes have no location relevance.
- Pass locations aren't capped by plan or ordered; the onboarding location isn't linked to cards.
- No rate limits on the pass and image routes; device registration isn't validated beyond the token.
- A scan that also pays a referral sends two syncs.

## 8. Privacy (PDPL)
- **Export:** profile → «الخصوصية والبيانات» → «تصدير بيانات العميل».
  - JSON or CSV of everything held: profile, UTM, extra fields, cards with balances and every transaction, push and
    wallet devices (no keys or tokens), feedback, consents, messages.
  - The CSV has formula-injection guards; another merchant gets 404.
- **Delete:** «حذف بيانات العميل».
  - The dialog lists what goes, with counts, and asks for «حذف» or the phone (checked again on the server).
  - One transaction removes every linked row, including outbox, inbox, automation runs and per-customer pushes.
  - Wallet passes are voided first.
  - The bulk delete uses the same purge.
  - A server log line without personal data records each delete.
- **Consents** (`ConsentRecord`, policy version `2026-12`):
  - Recorded when a customer joins (privacy, terms, marketing yes/no) and from the dashboard (marketing change).
  - On the card details page the customer has a switch to turn marketing off and back on.
  - The profile lists each record: kind, status, source, Riyadh time, text version.
- **Pages:** `/privacy` and `/data-protection` rewritten.
  - They cover who is responsible (merchant = جهة التحكم, Silah = جهة المعالجة), what is held, why, who sees it,
    retention, and PDPL rights and how to use them.
  - **The owner must supply a real privacy contact address.**
- **Sign-in lockout:** 5 wrong passwords in 15 minutes lock that email for 15 minutes.
  - It applies to owner and scanner sign-in alike, and works the same for unknown emails.
  - Warnings come after the 3rd and 4th try; a correct password clears the count.
  - The per-address limit (30 per 15 min) is unchanged.

## 7. Page walk
`scratchpad/r5/walk.md`: 36 rows. 15 fixed, 9 match, 7 intentional, 7 handed on and then done:
- profile amount field
- automation number fields
- scanner amount and kiosk delay
- location limit message
- CSV sort
- referral payout at join
- scheduler gates

Recommended to keep: «دخل مقدّم» for Multipass (the reference calls it acquisition).

## Verification (combined code, dev server after the owner's restart)
- **Type check:** `npx tsc --noEmit` clean.
- **Lint:** eslint clean on every file changed this round.
- **Build:** `npm run build` (side folder `.next-perf`) passes with no warnings.
- **e2e:** **187 passed, 0 failed, 5 skipped** (4.6 min) on desktop, iPhone 375, iPhone 15 WebKit and Pixel 7.
  - New specs: plans, permissions, privacy, lockout, dashboard-polish.
  - The skips are wallet-only specs that run on desktop only.
- **Route checks:**
  - Smoke: 54 routes, no bad responses, no console errors.
  - All 43 pages + 6 endpoints: no 5xx.
  - Wallet self-test: all checks pass.
- **Phone sweep:** 39/39 pages in iPhone 15 WebKit and 39/39 in Pixel 7, no sideways scroll, no page errors.
- **axe:** 0 issues in Chrome and in WebKit on 24 pages, including the new privacy pages, privacy tab, managers, locations and auto-push.
- **Lighthouse** (mobile, production build) — Performance / Accessibility / Best Practices, then LCP:
  - `/`: 100 / 100 / 100, LCP 1.51 s
  - join: 100 / 100 / 100, LCP 1.74 s
  - card: 100 / 100 / 100, LCP 1.75 s
  - dashboard: 100 / 98 / 100, LCP 1.22 s. A second accessibility-only run scored 100 with no failing audit.
  - scanner: 100 / 100 / 100, LCP 1.06 s
  - CLS 0 everywhere.
- **Scanner:** 1 tap after a scan. Scan → stamp takes 0.19–0.36 s in iPhone 15 WebKit and 0.13–0.34 s on Pixel 7.
- **Test data:** deleted. Customers, merchants, cards and customer cards match the pre-round backup exactly (132 / 2 / 11 / 141).
- **Dev server:** left running on :3000 with the scheduler.

## Owner to-do
- A real privacy contact email for `/privacy` and `/data-protection`.
- Real SAR prices when ready (switch `PRICES_ARE_PLACEHOLDER` off).
- Real Apple / Google wallet credentials (unchanged from round 4).
- Delete the empty `C:\c` folder (a safety check stops me from removing it).
- Demo card 566475-852-793 has a wallet message stored as "???????" by another session's test. It was left alone.

## Sign-off
Approved by the owner on 2026-12-06 («اعتمد»).
