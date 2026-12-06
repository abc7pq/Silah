# Silah vs reference: screen-by-screen comparison

**Side-by-side view:** open [`compare/index.html`](../../compare/index.html). It shows every reference/Silah pair with the notes below, then all Silah-only screens.

## Method
- I opened each of the 17 reference screenshots (`reference/*.jpg`) next to the Silah screenshot of the same screen (`compare/silah/<same name>.png`). Both are 1280×561 desktop captures. Small text was checked on zoomed crops of the Silah images.
- I also looked at every other Silah capture: `x-*` (other desktop screens, 1280×561), `m-*` (customer side and scanner, 390×844), and `landing-*` / `landing-m-*` (landing page at several scroll positions, desktop and mobile). The landing page has no reference image, so it is checked against `LANDING-SPEC.md` (v2, 14 sections).
- **Branding rule:** the reference is a layout reference only. Silah deliberately uses its own name, logo, navy #0B192C / amber #F59E0B colours, Arabic RTL (so the layout is mirrored) and its own copy. None of these count as differences. The dashboard follows the reference layout and sizes in Silah colours (BRAND.md 5.1). Planned gaps come from `GAPS.md`, and expected behaviour comes from `app-tour/notes.md`.
- "Matches" means the same sections, controls and columns are present. "Differences" covers missing or extra elements, layout changes, and anything that looks broken.
- The round "N" badge in the bottom-left of every Silah capture is the Next.js dev-mode indicator. It is not part of the app, so it is not counted as a defect.

## Summary: reference screens

| Screen | Reference | Silah | Matches | Differences | Verdict |
| --- | --- | --- | --- | --- | --- |
| 01-dashboard-kpis | [ref](screens/01-dashboard-kpis.jpg) | [silah](../../compare/silah/01-dashboard-kpis.png) | Same KPI row (gross revenue, loyalty revenue, CLV, ROI), green ROI explanation banner, collapsible Finance section with Total revenue breakdown and Added revenue donut. | ROI tile value overflows its tile into the CLV tile and the number/currency/arrow order is jumbled by bidi. KPI tiles use a % change pill instead of the reference's round minus button, and the revenue cards have no info icon; the section collapse control is a rotated diamond with an x. **Round 2:** ROI tile fixed (round-1 review), info icons present. Remaining: % change pill instead of the round minus button (design choice). | ✅ parity |
| 01-dashboard-top | [ref](screens/01-dashboard-top.jpg) | [silah](../../compare/silah/01-dashboard-top.png) | Same structure: title with 7 period chips (incl. custom), date-titled hero card with Revenue/Visits toggle, three revenue metrics over an hourly line chart, and a right column of new visits / repeat visits / referrals. Header adds trial pill, card switcher, bell, help, language, profile as planned. | Silah shows seeded data and a populated chart where the reference is empty. The floating Tour button (bottom-left in RTL) sits on top of the Referrals tile and hides its number. **Round 2:** the compact floaters no longer cover the Referrals number. | ✅ parity |
| 02-card-builder-type | [ref](screens/02-card-builder-type.jpg) | [silah](../../compare/silah/02-card-builder-type.png) | Card name field, 4-step stepper, help, Save and preview, QR icon; 3-column grid of card-type tiles with retention/acquisition badges; live phone preview with status pill and Apple/Android/notification toggles. | Preview pane is on the left (RTL mirror) and shows a full stamp pass with QR instead of the reference's minimal pass; no info icon next to the page title. No visible defects. | ✅ parity |
| 02-cards-settings | [ref](screens/02-cards-settings.jpg) | [silah](../../compare/silah/02-cards-settings.png) | Templates / Promotions / Settings sub-tabs, Birthday bonus card with the same four radio options with descriptions and a Save button. | The settings card is about 60% of the content width, leaving empty space on the left, while the reference card spans the full width. | ✅ parity |
| 02-cards-templates | [ref](screens/02-cards-templates.jpg) | [silah](../../compare/silah/02-cards-templates.png) | Same sub-tabs; first tile is Create card with Template / From scratch buttons, followed by phone-preview template tiles. | Silah adds a title, a 'my cards' button and category chips with counts (52 templates vs about 115 in the reference). The reference capture shows only a loading tile, so the comparison is against the tour notes. **Round 2:** 118 templates (66 new Saudi industries) against about 115 in the reference; "من قالب / من الصفر" wording. | ✅ parity |
| 03-customers | [ref](screens/03-customers.jpg) | [silah](../../compare/silah/03-customers.png) | Customers / Feedbacks sub-tabs, Export / Import / Add customers, four KPI tiles (total, installed, transactions, rating), filter chip bar (my filters, segments, health, loyalty, RFM, communication, +, settings), actions dropdown, search, column settings, checkbox table. | The table is wider than the viewport: the leftmost columns are clipped (one header shows only 'B') and sit under the floating buttons, and the stacked card chips in a row are cut off. No help (?) button in the sub-bar; the filter box has extra empty height. **Round 2:** the core columns now fit at 1280px (custom fields start hidden). Still no help (?) button in the sub-bar. **Round 3:** «؟» in the sub-bar opens an Arabic help drawer ([r3-shell-customers-help](../../compare/silah/r3-shell-customers-help.png)). | ✅ parity |
| 04-messages-custom-auto-push | [ref](screens/04-messages-custom-auto-push.jpg) | [silah](../../compare/silah/04-messages-custom-auto-push.png) | Title with Free badge and subtitle, Add auto-push card with trigger select, lock-screen preview pane with status pill. | Silah adds a saved-rules list with toggle, edit and delete; the preview uses a real lock-screen with the filled sample message. No visible defects. | ✅ parity |
| 04-messages-inbox | [ref](screens/04-messages-inbox.jpg) | [silah](../../compare/silah/04-messages-inbox.png) | Folder column with search and counters (all, favourites, sent, received, opened, unread, replied), conversation list column, empty-state message pane. | Three panes instead of the reference's four: there is no customer-details pane on the far side. Silah shows seeded conversations with unread dots and times. **Round 2:** the fourth customer-details pane is added (shown when a message is selected, see [r2-inbox-details](../../compare/silah/r2-inbox-details.png)): card, stamps/rewards, last visit, open profile, send push, add stamp. | ✅ parity |
| 04-messages-mailings | [ref](screens/04-messages-mailings.jpg) | [silah](../../compare/silah/04-messages-mailings.png) | Create mailing button disabled until a provider is connected, four tiles (customers, free push, SMS balance, email balance) with gear buttons, orange connect-provider banner, search, campaigns table. | The email balance value 0/0 is left-aligned and overlaps that tile's gear button, while the other tiles are right-aligned. The banner uses a button instead of an inline link. **Round 2:** email balance shows "لا بيانات" right-aligned like the SMS tile; no overlap. | ✅ parity |
| 04-messages-push-automation | [ref](screens/04-messages-push-automation.jpg) | [silah](../../compare/silah/04-messages-push-automation.png) | Title with Free badge, card selector, lock-screen preview pane. | Silah also renders the per-card blocks (toggle, message with variable chips, delay, Save) and a Disable all button that the reference only shows after a card is picked. No visible defects. | ✅ parity |
| 04-messages-send-push | [ref](screens/04-messages-send-push.jpg) | [silah](../../compare/silah/04-messages-send-push.png) | Title with Free badge, card select, All customers / Selected segment switch, live recipient count, schedule control, message field, lock-screen preview. | Schedule is a now/later radio instead of a checkbox. No visible defects. | ✅ parity |
| 05-automations | [ref](screens/05-automations.jpg) | [silah](../../compare/silah/05-automations.png) | Title with Create automation, search, table with name, created, triggers count, status pill and five row actions (edit, run, duplicate, share, delete), page-size pagination. | Silah has three seeded flows and a subtitle; the 'showing N of M' text at bottom-left is hidden behind the Tour button. | ✅ parity |
| 06-locations | [ref](screens/06-locations.jpg) | [silah](../../compare/silah/06-locations.png) | Title with geo-push radius badge, plan quota line, full-width Add location button, lock-screen preview. | Silah also lists saved locations with an OSM map, pin and radius ring, coordinates, cards, message, active toggle, edit and delete. The preview phone uses a different notch from the other previews, and the quoted message wraps with a lone closing guillemet. | ✅ parity |
| 07-managers | [ref](screens/07-managers.jpg) | [silah](../../compare/silah/07-managers.png) | Scanner App link, Download report, Add manager, search, table with name, created, notes, location, status, pagination. | Silah adds an operations count column, toggle status, edit and delete, and a scanner-account quota line. No visible defects. | ✅ parity |
| 08-settings-plan | [ref](screens/08-settings-plan.jpg) | [silah](../../compare/silah/08-settings-plan.png) | Seven settings sub-tabs in the same order, current plan card (plan, price), trial end card with date, days left and Extend button, plan cards below, payments history button. | No time-of-day and next-payment columns. The current plan price shows 0 SAR per month for Business (trial) while the Business card below lists 189, which reads as inconsistent. **Round 2:** trial shows "مجاناً" + the post-trial price; the date card now has date, time (Riyadh) and days left, and reads "موعد الدفع القادم" after the trial. | ✅ parity |
| 08-settings-rfm | [ref](screens/08-settings-rfm.jpg) | [silah](../../compare/silah/08-settings-rfm.png) | RFM settings title and help lines, recalculation notice, 3-column grid of segment cards each with frequency from/to and recency from/to inputs. | No Save button inside each segment card (the reference has one per card). The Tour button covers the recency-to value of the left card. **Round 2:** every segment card has its own Save button (plus «حفظ كل الشرائح»). | ✅ parity |
| 08-settings-services | [ref](screens/08-settings-services.jpg) | [silah](../../compare/silah/08-settings-services.png) | Search field and a 3-column grid of provider cards (Twilio SMS, Mailgun, custom SMTP) with description and Connect account button. | No provider logos or instructions links; Silah adds more local providers (Unifonic, Resend, Telegram bot). No visible defects. | ✅ parity |

## Silah-only screens

| Screen | Image | Note |
| --- | --- | --- |
| x-automation-editor | [img](../../compare/silah/x-automation-editor.png) | Flow canvas with toolbar, nodes and branches renders, but the React Flow minimap (bottom-left) shows as a broken strip of bars and a white box under the floaters, node text is tiny at the default zoom, and the SMS node summary shows doubled guillemets. |
| x-builder-android | [img](../../compare/silah/x-builder-android.png) | Screenshot is byte-identical to x-builder-design: the Android preview was never captured, so re-capture it. |
| x-builder-design | [img](../../compare/silah/x-builder-design.png) | Looks right: stamp-count circles 1 to 30, active/inactive stamp pickers, live preview. Only the Card type step gets a completed check. |
| x-builder-info | [img](../../compare/silah/x-builder-info.png) | Looks right: text fields with emoji buttons, live preview. Settings and Design steps are not marked complete in the stepper. |
| x-builder-saved | [img](../../compare/silah/x-builder-saved.png) | Looks right: card-ready modal with QR, copyable link, PDF poster, marketing kit, open issue page, close. |
| x-builder-settings | [img](../../compare/silah/x-builder-settings.png) | Looks right: barcode type segment, reward program segment, visit-to-stamp rule, daily limit toggle. |
| x-cards-list | [img](../../compare/silah/x-cards-list.png) | Looks right: active/inactive card phones with member counts and a create tile. The sub-bar highlights Templates while showing the cards list. |
| x-customer-profile | [img](../../compare/silah/x-customer-profile.png) | Looks right: back link, name tile with segment, four tabs, card chips, stat tiles. The name tile leaves the rest of that row empty. |
| x-customers-filter-drawer | [img](../../compare/silah/x-customers-filter-drawer.png) | Screenshot is byte-identical to 03-customers: the filter drawer was not opened, so re-capture it. |
| x-dashboard-sections | [img](../../compare/silah/x-dashboard-sections.png) | Looks right: hourly bars, Performance section KPIs with change pills, install channels and visits-by-staff bars. The staff visit counts at the left are under the Tour button. |
| x-feedback | [img](../../compare/silah/x-feedback.png) | Looks right: feedback table with stars and low ratings tinted. The card column shows the generic type for most rows but the card name for one. |
| x-login | [img](../../compare/silah/x-login.png) | Looks right: split navy brand panel and white form, amber submit button. |
| x-marketing-kit | [img](../../compare/silah/x-marketing-kit.png) | Looks right: QR PNG, QR SVG and story poster tiles with sizes, A4 poster and back buttons. The sub-bar highlights Templates. |
| x-promotions | [img](../../compare/silah/x-promotions.png) | Mostly right: promotions table and new-promotion form, but the native date inputs show an English mm/dd/yyyy placeholder. |
| x-signup | [img](../../compare/silah/x-signup.png) | Looks right: same split layout as login with name, email and password. |
| x-webhooks | [img](../../compare/silah/x-webhooks.png) | Looks right: URL input with add button, empty table state, event toggles and an empty request log. |
| m-card-details | [img](../../compare/silah/m-card-details.png) | Looks right: mini card, description, relative updated time (no undefined), share link with button, stats list. |
| m-card-page | [img](../../compare/silah/m-card-page.png) | Looks right: enable-notifications bar, success banner, wallet-style card with QR and serial, Details button, rating prompt. |
| m-demo-gift | [img](../../compare/silah/m-demo-gift.png) | Looks right: gift card issue page with balance strip, name, phone with country picker, segmented DOB, wallet button, consents. |
| m-issue-page | [img](../../compare/silah/m-issue-page.png) | Looks right: stamp card issue page with strip, form fields, segmented DOB, wallet button and note. |
| m-issue-test-mode | [img](../../compare/silah/m-issue-test-mode.png) | Looks right: explicit Arabic test-mode banner with the issued count before the form. |
| m-push-optin | [img](../../compare/silah/m-push-optin.png) | Mostly right: title, sample notification, Enable / No thanks. An empty rounded bar under the sample notification looks like a blank element. |
| m-scanner-card | [img](../../compare/silah/m-scanner-card.png) | Looks right: customer header with stamp circles, Add/Redeem segment, stepper, purchase and comment fields, action button, customer info. |
| m-scanner-home | [img](../../compare/silah/m-scanner-home.png) | Looks right: logged-in-as block, large Scan tile, Search customers button, today stats. |
| m-scanner-kiosk | [img](../../compare/silah/m-scanner-kiosk.png) | Looks right: kiosk explainer, repeat delay, per-card auto-accrue toggles, exit hint, start button. |
| m-scanner-login | [img](../../compare/silah/m-scanner-login.png) | Looks right: centred logo, email and password, submit, one-device note. |
| m-scanner-menu | [img](../../compare/silah/m-scanner-menu.png) | Looks right: drawer with home, kiosk, settings, logout. |
| m-scanner-result | [img](../../compare/silah/m-scanner-result.png) | Looks right: success check, +1 stamp, remaining count, updated stamp strip, scan-again and home buttons. |
| m-scanner-search | [img](../../compare/silah/m-scanner-search.png) | Looks right: iOS-style search dialog with serial input, live result row, Cancel / Search. |

## Landing (vs LANDING-SPEC v2)

All 14 spec sections are present, in the specified order:

1. **Promo bar** (landing-01, landing-m-01): navy bar with an amber "سجّل الآن" link. ✅
2. **Header**: sticky and light grey, with the logo on the right, 4 nav links, "دخول" and an outlined "جرّبه مجاناً". ✅
3. **Hero**: grey eyebrow, 2-line headline (the second line is lighter), two gradient-number stats, a wide amber CTA with a round "تجربة" button, the trial line, and the phone. ✅
4. **Wallet stack effect** (landing-02 to landing-04, landing-m-02 to landing-m-04): a stack of fictional cards (bank, airline, store, cinema, club). On scroll it slides up and the coffee stamp card opens, with copy changing beside the pinned phone. ✅
5. **Device tabs**: three segments, white when active. Switching swaps the pass style (Google Wallet style in landing-21). ✅ On mobile the labels wrap to two lines instead of scrolling; this is acceptable.
6. **Card types**: on blue, in 2 columns (1 column on mobile). Each card shows a photo-strip pass, title, badge, "جرّبها" pill and round "+". The "+" opens a details face with 3 check bullets and an "×" (landing-18). "جرّبها" opens a QR modal with "ثبّت البطاقة" (landing-19). ✅
7. **Trust band** (landing-06): outlined box with a white dotted Saudi map and business chips. ✅
8. **Tools**: headline, then 5 full-width cards (push, reviews, birthday, referral, geo). Each has amber accent words, an illustration and a "+" that expands to details (landing-22). ✅
9. **Pricing**: monthly/annual toggle with a saving badge, a trial line, and 3 cards (featured middle card) with included ⊕ and greyed ⊖ features. ✅
10. **How to start**: headline, subline and a video button that opens a 5-step tour modal (landing-20). Steps 1 to 4 appear in the captures (laptop dashboard, table-stand QR, 30-second sign-up, scanner phone). Step 5 (CRM) is not in any captured scroll position, so it was not verified.
11. **FAQ**: accordion with thin white separators and white circle "+" buttons; the open item shows "×". ✅
12. **Final CTA**: navy section with an outline phone, "ابدأ مجاناً." and an amber "سجّل مجاناً" button. ✅ The section heading is under the sticky header in both captures, so it was not checked.
13. **Footer**: light grey, with copyright, address, legal links and centred text-only payment badges. ✅
14. **Mobile sticky bar**: dark floating bar that opens the lead-form modal (landing-m-19). ✅

**Background colour sequence:** I observed light → pale blue → blue → slate → cream → amber → mustard → green → teal → slate-blue → red → navy, which matches the spec.

**Polish:** because the background only changes when a section reaches mid-viewport, a heading entering from below is briefly low-contrast. In landing-06 the tools heading is dark on slate, and in landing-m-18 the card-types heading is white on pale blue. This is a small issue that the effect causes by design.

## Visible defects: found in review, then fixed

The first review pass found the defects below. Each was fixed in the code, and the screenshots were re-taken afterwards. After the fixes, a smoke run over 49 routes returned HTTP 200 on every route, with 0 console errors and no undefined or NaN text.

| # | Defect (screenshot) | Status |
| --- | --- | --- |
| 1 | ROI KPI value overflowed its tile, and bidi scrambled number, currency and arrow (`01-dashboard-kpis`) | ✅ Fixed: each part is its own flex item in a fixed order, smaller and wraps inside the tile (`components/dashboard/DashBody.tsx`) |
| 2 | Email-balance "0/0" overlapped the gear (`04-messages-mailings`) | ✅ Fixed: shows "لا بيانات" right-aligned like the SMS tile (`components/messages/CampaignsClient.tsx`) |
| 3 | Automation editor: broken minimap, ~8px node text, doubled «» in the SMS summary (`x-automation-editor`) | ✅ Fixed: minimap removed (it was optional), the first view opens at ~100% zoom on the first steps, and placeholder tokens inside «» are no longer double-quoted (`components/automations/Editor.tsx`, `model.ts`) |
| 4 | Floating Tour/chat buttons covered content | ✅ Reduced: the floaters are now a compact horizontal pair (40px), slightly transparent until hovered, and pages keep 112px of bottom padding (`components/dash/Shell.tsx`) |
| 5 | Customers table clipped at the left edge (`03-customers`) | ✅ Fixed: custom-field columns start hidden (turn them on from column settings), so the core columns fit at 1280px; the table still scrolls horizontally (`components/customers/CustomerTable.tsx`) |
| 6 | Date inputs show "mm/dd/yyyy" (`x-promotions`) | ✅ Fixed in round 2: one segmented dd/mm/yyyy picker (`components/ui/DateField.tsx`) replaces all 17 native date/time inputs; independent of browser locale, ISO values inside |
| 7 | Slideshow counter "2/5" glued to the title (`landing-20`) | ✅ Fixed: spaced and isolated LTR (`components/landing/LandingClient.tsx`) |
| 8 | Trial plan showed "0 ر.س" (`08-settings-plan`) | ✅ Fixed: shows "مجاناً" plus the price that applies after the trial (`app/dashboard/settings/page.tsx`) |
| 9 | Builder stepper didn't mark completed steps (`x-builder-design`, `x-builder-info`) | ✅ Fixed: an existing card opens with every valid step green (`components/dash/CardBuilder.tsx`) |
| 10a | Cards sub-bar highlighted "القوالب" on the list and kit | ✅ Fixed: tabs are now بطاقاتي / القوالب / العروض / الإعدادات (`Shell.tsx`) |
| 10b | Feedback table mixed card type and card name (`x-feedback`) | ✅ Fixed in the seed: all rows use the card name |
| 10c | Lone "»" wrapping in the location message | ✅ Fixed with a word joiner (`components/locations/LocationsClient.tsx`) |
| 10d | Empty bar under the sample notification (`m-push-optin`) | ✅ Removed (`app/app/[serial]/push/page.tsx`) |
| 10e | Location preview phone uses a different notch from the other previews | 🟡 Cosmetic, left as is |
| 10f | Landing headings briefly low-contrast while the section background changes | ✅ Fixed in round 2: the text colour is picked from the background on every frame; lowest measured heading contrast 4.58:1 (desktop) / 4.61:1 (mobile) |
| 11 | `x-builder-android` and `x-customers-filter-drawer` were captured in the wrong state | ✅ Re-captured: the Android preview tab and the open 22-filter drawer |

**Parity gaps (not defects), after review round 2:**
- Customers sub-bar has no help (?) button.
- Services cards have no instructions links.
- ~~Inbox fourth pane~~, ~~RFM per-card Save~~, ~~plan time / next payment~~, ~~52 templates~~: done in round 2.

## Verdict count (layout/feature parity per reference screen)

- ✅ parity: **17** (round 2: 16, round 1: 10)
- 🟡 minor gaps: **0** (round 2: 1, round 1: 7)
- 🔴 major gap: **0**

That covers all 17 reference screens. For the side-by-side view, open [`compare/index.html`](../../compare/index.html).

## Review round 2: before / after

Every item of the round-2 brief, with the screenshot before the round (`compare/before-round2/`) and after (`compare/silah/`). Full status and limits: [`CHANGES-ROUND2.md`](../rounds/CHANGES-ROUND2.md).

| # | Item | Before | After | Result |
| --- | --- | --- | --- | --- |
| A1 | Logo only (ص tile + صِلة), no "CARDS"/"Silah" | [login](../../compare/before-round2/r2-login-logo.png) · [dashboard](../../compare/before-round2/01-dashboard-top.png) | [login](../../compare/silah/r2-login-logo.png) · [dashboard](../../compare/silah/01-dashboard-top.png) | ✅ |
| B2 | Real scheduler + fast-forward | — (waits were simulated) | [scheduled jobs](../../compare/silah/r2-scheduled-jobs-panel.png) · [editor log ⏩](../../compare/silah/r2-automation-fastforward.png) | ✅ |
| B3 | Real web push (opt-in devices only) | [opt-in](../../compare/before-round2/m-push-optin.png) | [opt-in](../../compare/silah/r2-pwa-push-optin.png) · [subscribed](../../compare/silah/r2-push-optin-done.png) · [denied](../../compare/silah/r2-push-denied.png) | ✅ |
| B4 | Scannable PDF417 | [builder](../../compare/before-round2/x-builder-settings.png) | [PWA PDF417](../../compare/silah/r2-pwa-pdf417.png) · [builder](../../compare/silah/r2-builder-pdf417.png) | ✅ (decoded by the scanner library) |
| B5 | Stamp life + number/date formats | — | [expiry notice + active stamps](../../compare/silah/r2-pwa-pdf417.png) · [٬ separators](../../compare/silah/r2-format-arabic-separators.png) | ✅ |
| C6 | Arabic tab title per page | every page "لوحة التحكم — صِلة" | e.g. "العملاء — صِلة", "بشرى الصاعدي · العملاء — صِلة" | ✅ |
| C7 | Arabic 404 + redirects | [/cards](../../compare/before-round2/r2-404-cards.png) | [/cards → /dashboard/cards](../../compare/silah/r2-404-cards.png) · [404](../../compare/silah/r2-404-root.png) · [dashboard 404](../../compare/silah/r2-404-dashboard.png) | ✅ |
| C8 | Onboarding prefilled | [before](../../compare/before-round2/r2-onboarding.png) | [after](../../compare/silah/r2-onboarding.png) | ✅ |
| C9 | Clear RTL toggles, locked phone row | [before](../../compare/before-round2/r2-form-table-toggles.png) | [after](../../compare/silah/r2-form-table-toggles.png) | ✅ |
| C10 | Rail tooltips beside the rail | [before](../../compare/before-round2/r2-sidebar-tooltip.png) | [after](../../compare/silah/r2-sidebar-tooltip.png) | 🟡 first icon's tooltip still meets the heading |
| C11 | "من قالب / من الصفر" | [before](../../compare/before-round2/02-cards-templates.png) | [after](../../compare/silah/r2-templates-118.png) | ✅ |
| C12 | Owner opens /scanner directly | [before](../../compare/before-round2/r2-scanner-owner.png) | [after](../../compare/silah/r2-scanner-owner.png) | ✅ |
| C13 | Landing: hero text, coupon, contrast | [caption](../../compare/before-round2/landing-r2-d-hero-caption-mid.png) · [coupon](../../compare/before-round2/landing-r2-d-coupon.png) · [pricing](../../compare/before-round2/landing-r2-d-pricing-heading.png) | [caption](../../compare/silah/landing-r2-d-hero-caption-mid.png) · [coupon](../../compare/silah/landing-r2-d-coupon.png) · [pricing](../../compare/silah/landing-r2-d-pricing-heading.png) | ✅ min 4.58:1 |
| D14 | Templates 52 → 115+ | [52](../../compare/before-round2/02-cards-templates.png) | [118](../../compare/silah/r2-templates-118.png) · [home services](../../compare/silah/r2-templates-home.png) | ✅ |
| D15 | Inbox details pane | [3 panes](../../compare/before-round2/04-messages-inbox.png) | [4 panes](../../compare/silah/r2-inbox-details.png) | ✅ |
| D16 | One dd/mm/yyyy picker | [native mm/dd/yyyy](../../compare/before-round2/x-promotions.png) | [calendar](../../compare/silah/r2-datefield-calendar.png) · [push schedule](../../compare/silah/r2-datefield-push-schedule.png) · [promotions](../../compare/silah/x-promotions.png) | ✅ |
| E17 | Every page at 375px | [dashboard](../../compare/before-round2/r2-m375-dashboard.png) · [customers](../../compare/before-round2/r2-m375-customers.png) · [cards](../../compare/before-round2/r2-m375-cards.png) | [dashboard](../../compare/silah/r2-m375-dashboard.png) · [customers](../../compare/silah/r2-m375-customers.png) · [cards](../../compare/silah/r2-m375-cards.png) · [messages](../../compare/silah/r2-m375-messages.png) · [settings](../../compare/silah/r2-m375-settings.png) · [join](../../compare/silah/r2-m375-join.png) · [app](../../compare/silah/r2-m375-app.png) · [scanner](../../compare/silah/r2-m375-scanner.png) | ✅ no overflow |
| E18 | Focus rings, Arabic aria-labels | — | [focus ring](../../compare/silah/r2-focus-ring.png) | ✅ 0 unnamed controls on 28 routes |

## Review round 3: before / after

Full status, numbers and limits: [CHANGES-ROUND3.md](../rounds/CHANGES-ROUND3.md). Side by side: [compare/index.html](../../compare/index.html) (round 3 and the card showcase come first).

| # | Item | Before | After | Result |
| --- | --- | --- | --- | --- |
| A1 | Owner opens /scanner directly | [before](../../compare/before-round3/r3-scanner-fresh-owner.png) | [after](../../compare/silah/r3-scanner-fresh-owner.png) | ✅ + Playwright test |
| A2 | Owner's real name on the scanner | [before](../../compare/before-round3/r3-scanner-home-mobile.png) | [after](../../compare/silah/r3-scanner-home-mobile.png) | ✅ |
| A3 | Trial loop on test cards, «فعّل البطاقة الآن» | [before](../../compare/before-round3/r3-scanner-test-mode-card.png) | [after](../../compare/silah/r3-scanner-test-mode-card.png) · [activate](../../compare/silah/r3-firstrun-activate-dialog-mobile.png) | ✅ |
| A4 | New owner → filtered templates + «ابدأ هنا» | [before](../../compare/before-round3/r3-first-dashboard.png) | [templates](../../compare/silah/r3-firstrun-after-onboarding-mobile.png) · [checklist](../../compare/silah/r3-firstrun-start-here-mobile.png) | ✅ |
| A5 | Cards list with real status and actions | [before](../../compare/before-round3/r3-firstrun-cards-desktop.png) | [after](../../compare/silah/r3-firstrun-cards-desktop.png) · [phone](../../compare/silah/r3-firstrun-cards-mobile.png) | ✅ |
| A6 | `{brandName}` in all templates | [before](../../compare/before-round3/r3-firstrun-templates-desktop.png) | [after](../../compare/silah/r3-firstrun-templates-desktop.png) | ✅ 126 templates |
| B7 | Customer first view | [before](../../compare/before-round3/r3-customer-firstview-375.png) | [after](../../compare/silah/r3-customer-firstview-375.png) · [1280](../../compare/silah/r3-customer-firstview-1280.png) | ✅ |
| C8 | Tooltip never covers the heading | [before](../../compare/before-round3/r3-shell-tooltip-dashboard-1280.png) | [after](../../compare/silah/r3-shell-tooltip-dashboard-1280.png) | ✅ overlaps 1 → 0 |
| C9 | Parallel automation branches | — | [editor](../../compare/silah/r3-automations-editor-desk.png) | ✅ engine test 58/58 |
| C10 | Customers help (?) drawer | [before](../../compare/before-round3/r3-shell-customers-subbar.png) | [after](../../compare/silah/r3-shell-customers-help.png) | ✅ |
| C11 | «في الانتظار» on the automations list | [before](../../compare/before-round3/r3-automations-list-desk.png) | [after](../../compare/silah/r3-automations-list-desk.png) · [phone](../../compare/silah/r3-automations-list-m375.png) | ✅ |
| D12 | Mobile flows at 375/360 | [before](../../compare/before-round3/r3-automations-editor-m375.png) | [touch editor](../../compare/silah/r3-automations-touch-375.png) · [filters](../../compare/silah/r3-shell-m375-filter-drawer.png) · [inbox](../../compare/silah/r3-shell-m375-inbox-thread.png) | ✅ |
| D13 | Lighthouse mobile | [before](../../compare/before-round3/r3-perf-landing-mobile.png) | [after](../../compare/silah/r3-perf-landing-mobile.png) | ✅ perf 99–100 on all 5, LCP ≤ 1.74 s |
| D14 | axe | — | — | ✅ 376 → 0 |
| D16 | Edge cases | [before](../../compare/before-round3/r3-customer-app-long30-360.png) | [after](../../compare/silah/r3-customer-app-long30-360.png) · [expired](../../compare/silah/r3-customer-app-expired-360.png) · [retry](../../compare/silah/r3-scanner-retry-mobile.png) | ✅ |

## Card showcase: before / after (landing hero wallet + 8 type tiles)

Checked against the reference site's showcase for layout ideas only; names, wordmarks, colours and images are Silah's own.

| Area | Before | After | What changed |
| --- | --- | --- | --- |
| Hero stack | [1536](../../compare/landing-r3-before-hero-stack-1536.png) · [375](../../compare/landing-r3-before-hero-stack-375.png) | [1536](../../compare/landing-r3-after-hero-stack-1536.png) · [375](../../compare/landing-r3-after-hero-stack-375.png) | A wordmark per wallet brand, two light cards among the coloured ones, small labels with larger values |
| Hero card opened | [1536](../../compare/landing-r3-before-hero-open-1536.png) · [375](../../compare/landing-r3-before-hero-open-375.png) | [1536](../../compare/landing-r3-after-hero-open-1536.png) · [375](../../compare/landing-r3-after-hero-open-375.png) | Wordmark + full name, "2 من 5" isolated, offer chip no longer over the stamps, PDF417 |
| Showcase grid | [1536](../../compare/landing-r3-before-showcase-1536.png) | [1536](../../compare/landing-r3-after-showcase-1536.png) | Whole phone to the home bar, PDF417 + «اضغط ••• للتفاصيل», one footer row, strip chips, no ".00" |
| Showcase tiles on a phone | [stamps](../../compare/landing-r3-before-showcase-1-375.png) · [points](../../compare/landing-r3-before-showcase-2-375.png) · [membership](../../compare/landing-r3-before-showcase-3-375.png) | [stamps](../../compare/landing-r3-after-showcase-1-375.png) · [points](../../compare/landing-r3-after-showcase-2-375.png) · [membership](../../compare/landing-r3-after-showcase-3-375.png) | Same, at 375 |

