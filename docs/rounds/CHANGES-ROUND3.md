# Review round 3: what changed

Status of every item in the round-3 brief: ✅ done, 🟡 done with a stated limit, ❌ not done. Screenshots: `compare/before-round3/` (before) and `compare/silah/` (after, same names where both exist); the side-by-side page is `compare/index.html` (the card showcase and round 3 are the first sections).

This round was about the first 10 minutes of a real merchant and the customer's first view, then the round-2 leftovers, then measured audits (mobile flows, performance, accessibility, RTL, edge cases). Six areas were worked in parallel: scanner, first run and cards, customer pages, automations, shell and accessibility, and performance.

## Final checks (merged state)

Run on the final merged code (this round + the two other sessions + the card showcase work below):

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `npm run build` (side build in `.next-perf`, so the dev server kept running) | passes, all routes compiled |
| Smoke (`scratchpad/smoke.js`): every page + promotions with the 5 occasion presets + a real issue → PWA, details, push page, `/p/{id}`, `/c/{slug}` | **54 routes, 0 bad, 0 console errors** |
| Playwright e2e (`app/tests/e2e`, desktop + iPhone projects) | **28 passed** (scanner owner + scanner flow) |
| Automation engine test (`app/tests/automations/branches.test.ts`) | **58/58 pass** (also under TZ=UTC and TZ=Pacific/Kiritimati) |
| Mobile sweep at 375×812 and 360×800 (overflow, cut text, console errors) | **39/39 ok at each width** |
| Customer flow at 375 and 360 (short link → join → consent → push page → PWA → toast → install sheet → details → duplicate phone on same and other device) | **all OK** at both widths |
| axe-core, 17 core routes + promotions (2 states), feedback, locations, managers | **0** |
| Lighthouse mobile, 5 pages, median of 3 | perf 99–100, LCP ≤ 1.74 s, CLS 0 (table below) |
| Promotions occasion chips at 375 / 1280 (Arabic copy, overflow, tap size) | ok, 0 small targets ([375](../../compare/silah/r3-merged-promotions-occasion-375.png), [1280](../../compare/silah/r3-merged-promotions-occasion-1280.png)) |

## Numbers before → after

**Lighthouse, mobile, default throttling, production build, median of 3 runs**

| Page | Performance | LCP | CLS | TBT |
| --- | --- | --- | --- | --- |
| `/` | 81 → **100** | 5.17 s → **1.36 s** | 0 → **0** | 32 → **22** ms |
| `/join/{slug}` | 99 → **100** | 1.74 s → **1.74 s** | 0 → **0** | 68 → **50** ms |
| `/app/{serial}` | 99 → **99** | 1.74 s → **1.74 s** | 0 → **0** | 69 → **103** ms |
| `/dashboard` | 100 → **100** | 0.85 s → **1.22 s** | 0.029 → **0** | 47 → **20** ms |
| `/scanner` | 100 → **100** | 1.06 s → **1.06 s** | 0 → **0** | 24 → **21** ms |

Targets were performance ≥ 90 on `/`, `/join`, `/app`, LCP < 2.5 s and CLS < 0.1 everywhere: all met. TBT on `/app` moves between runs on this machine (43 ms in the previous run, 103 ms in this one; the page did not change in between). Accessibility 100 on four pages; `/dashboard` showed 98 in this median run, and two separate re-runs scored 100 with no failing audit.

**axe-core** (WCAG 2.0/2.1 A + AA + best practice), same 17 routes before and after (landing, join, 9 dashboard pages, scanner, 4 builder steps, PWA card + details): **376 → 0** failing nodes. Before: color-contrast 107, region 225, label-content-name-mismatch 26, select-name 5, landmark/heading 9, other 4. Each area also scanned its own extra states (open menus, drawers, dialogs, scanner states, 21 customer routes): 0.

**Bundles:** React Flow (~977 KB) is no longer loaded before the automation editor hydrates (828-byte loader); the `qrcode` library (139 KB) no longer ships on `/join`, `/app` and the details page; landing route chunk 83.9 → 66.6 KB; preloaded fonts 12 files (~330 KB) → 10 (~250 KB). The PDF417 encoder (bwip-js, ~920 KB raw) never loads on the landing page or in previews: the sample serial is pre-encoded (`components/builder/sampleBarcodes.ts`, 3.8 KB) and only real serials load the encoder.

**Tap targets under 44 px on phones:** customer pages 7–8 per page → 0; scanner several → 0; builder, managers, locations and dashboard controls → 0 (map pins excepted).

## A. First-run merchant flow

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| A1 | Signed-in owner opens /scanner directly | ✅ | Reproduced two real causes: a scanner cookie of another merchant (opened that merchant's scanner) and a cookie of a deleted manager (showed the login form). `currentScanner()` now ignores an invalid scanner session or one for a different merchant and falls back to the owner's dashboard session; login/sign-up clear a foreign scanner cookie; the "signed out of scanner" marker is bound to the session it was set for. Playwright tests `app/tests/e2e/scanner-owner.spec.ts` (fresh sign-up → /scanner → home; stale/foreign/inactive cookies; managers link) and `scanner-flow.spec.ts` run on desktop and iPhone projects. |
| A2 | Owner's real name on the scanner | ✅ | Shows the owner's name (fallback: company name) with a small «المالك» / «مدير» role chip; the name is the page heading. |
| A3 | Trial loop on test-mode cards | ✅ | Every scanner and kiosk action works on a non-activated card; each transaction is stored with the new `Transaction.test` flag and shows «عملية تجريبية». Test transactions are excluded from dashboard revenue, visits and stats (a 77 ر.س test purchase leaves revenue at 0) and from the scanner's daily counters. The owner sees «فعّل البطاقة الآن» with «احذف العمليات التجريبية» (on by default); the same dialog appears when activating from the cards list or the builder, and `POST /api/cards/{id}/status {status, wipeTest}` deletes the test transactions and resets test cards' balances (cards are kept). Paused cards stay blocked with an Arabic reason. |
| A4 | Brand-new owner → templates + «ابدأ هنا» | ✅ | After onboarding an owner with no cards lands on the templates filtered to their business type (مقهى → طعام ومشروبات, best matches first with «يناسب نشاطك»). The dashboard shows a 3-step checklist (create card → issue a test card to your phone, with QR on desktop → add a stamp from the scanner) until all are done; «إخفاء» is remembered. |
| A5 | Cards list shows real data and visible actions | ✅ | Each tile: status chip (نشطة / تجريبية / موقوفة), issued count, «N من 10 تجريبية», test operations count, short link `/c/{slug}` with copy, and labelled buttons (تعديل، تفعيل/إيقاف، معاينة/QR، نسخ، حذف), 44 px on phones, no hover needed. The preview is a new customer's starting state («معاينة: كما تظهر لعميل جديد») instead of fake progress. |
| A6 | `{brandName}` in template copy | ✅ | All 126 templates (118 industry + 8 showcase) use the placeholder; it is filled with the merchant's company name when a template is applied, e.g. «اجمع 10 أختام في مقهى الجولة الثالثة واحصل على قهوة مجانية بأي حجم». A script checked every template with a name, an empty name and no name: no leftover placeholder, all pass `validateConfig()`. |

## B. Customer first view

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| B7 | `/app/{serial}?new=1` | ✅ | One toast merges success and test mode («تم إصدار بطاقتك 🎉 — بطاقة تجريبية لم يفعّلها النشاط بعد»), `role=status`, closes itself after 5 s, and removes `?new` from the address. Only the notifications bar stays. Install is a compact bottom sheet on phones only, after ~3 s or the first scroll, never on desktop, never over the barcode (barcode bottom 619 px, sheet top 692 px at 375×812), remembered when dismissed. CLS 0. |

## C. Round-2 leftovers

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| C8 | Rail tooltip covering the heading | ✅ | Tooltips render in a portal beside the rail, move clear of the page heading and stay inside the viewport; hover waits 400 ms, keyboard focus shows them at once, Escape/scroll/resize close them. Checked 8 icons × 3 pages × 1280/1024: heading overlaps 1 → 0. |
| C9 | Parallel automation branches | ✅ | A run is now a set of tokens (in `AutomationRun.context`): splits create paths («المسار 1», «1.2» in the log), a Wait parks only its own path, the run is "waiting" while any path is parked; old single-cursor runs are migrated on read; guards stop loops (200 steps) and runaway splits (20 paths). `app/tests/automations/branches.test.ts`: 58/58 pass, also under TZ=UTC and TZ=Pacific/Kiritimati. |
| C10 | Customers help (?) button | ✅ | «؟» in the customers sub-bar opens an Arabic help drawer (table, quick filters, advanced filters and segments, RFM, profile, bulk actions, export/import) with focus trap, Escape and focus return. This closes the last 🟡 reference screen. |
| C11 | «في الانتظار» on the automations list | ✅ | Each automation shows «في الانتظار · n» and the next run («التالي بعد 22 ساعة · 06/12 17:47», Riyadh time), linking to the editor with the log open. On phones the table becomes a card list. |

## D. Audits

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| D12 | Mobile end-to-end at 375×812 and 360×800 | ✅ | Run as real flows: sign-up → onboarding → filtered templates → 4 builder steps → finish → test card + stamps → activate with the wipe dialog → delete dialogs; join → push page → PWA → details → install sheet → duplicate phone; scanner search → stamp → redeem (+ retry and double-tap); customers filter → profile ±1; segment push scheduled; inbox → details → add stamp; automation editor add/connect/edit/delete/pan/zoom by touch. Fixed on the way: builder page jumped 135 px sideways after the first step (hidden table header), automations table scrolled sideways (now cards), editor toolbar 330 px tall (now compact), small controls everywhere. |
| D13 | Performance | ✅ | Landing LCP: the hero heading was invisible until hydration; it now animates in with CSS from the first paint. Only IBM Plex Sans Arabic is preloaded. Landing modals load on demand. Offscreen showcase cards skip rendering (`content-visibility`). React Flow and Leaflet load only where used. The card strip on `/app` and `/join` is a real `<img fetchpriority=high>` instead of a CSS background, so the browser finds it at once (LCP 2.49 → 1.74 s). `next.config.ts`: compression, cache headers for `/samples`, optional bundle analyzer (`ANALYZE=true`), `NEXT_DIST_DIR` for side builds. |
| D14 | Accessibility | ✅ | Contrast (muted text #566375, darker green/red, chip colours computed for contrast), one `<main>` and labelled landmarks, every dialog/drawer/sheet with focus trap + Escape + focus return (shared `components/ui/useDialog.ts`, scanner and automations equivalents), toasts and scanner results in live regions, form errors linked with `aria-describedby`, labels on every field, pinch-zoom allowed on the scanner, 44 px targets on phones. |
| D15 | RTL polish | ✅ | Direction icons (back/next, pager, open arrows) mirror; play, check, QR, phone, clock, camera do not. Phones, serials, emails, amounts and dates in `dir="ltr"`/`<bdi>`; user-entered names `dir="auto"`. «ر.س» is always after the number with a no-break space. There is no Arabic-Indic digits setting in the product; numbers use the card's format consistently and customer search accepts ٠-٩. Arabic counts fixed («13 ختماً», «ختمان»). |
| D16 | Edge cases | ✅ | Long names (40–60 chars) wrap or truncate on card, PWA, scanner, tables, switcher; 1/6/12/20/30 stamps readable at 360 px; card with 0 rewards shows a clear state and cannot be activated; duplicate phone: on the same device «فتح بطاقتي», on another device the serial is never revealed and the link goes by (log-only) SMS; expired card and expired stamps explained on PWA and scanner; the 11th test card gets a clear message with a link that opens the activation dialog; double-tap and retry never add a second stamp (`Transaction.requestId`, unique); network failure shows «إعادة المحاولة» that resends the same request; deleting an active card with customers is refused with «إيقاف» offered, otherwise a dialog states the count and what happens; Riyadh day boundaries for daily limits, counters, rules and birthdays; 29/02 birthdays fire on 28/02 in non-leap years. |

## Card showcase (owner's request during the final pass)

The owner sent screenshots of the landing hero wallet and the card-type showcase and asked for a detailed check against the reference site, then improvements. Before/after at 1536 and 375: `compare/landing-r3-before-*` / `compare/landing-r3-after-*`, and the first section of `compare/index.html`.

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| 1 | Business name shrank to one letter («ن», «ة») | ✅ | Cause: the example logos were SVG files that wrote the name with `direction="rtl"` + `text-anchor`; WebKit (Safari, every iPhone browser) anchors that the other way, so all but one letter fell outside the image. Chrome drew it correctly, which is why it was missed. The logos are now rendered wordmark images (no text inside an SVG), and a wide logo is never cropped into a circle (Google Wallet header, notification icon). |
| 2 | Header layout | ✅ | Apple Wallet store-card header: wordmark (it carries the name; `alt` = name) at the start, the one header field at the end. No floating icon. Cards without a logo keep initial + full name. |
| 3 | Bidi of counts and tiers | ✅ | Header and field values are wrapped in `<bdi dir="auto">` on the wallet preview and the customer PWA, so «2 من 5» and «6 من 10» keep their order in any container. Tier lines are no longer one sentence: each tier is its own label («فضي 5%», «ذهبي 10%», «ماسي 15%»). Digits stay Western, as everywhere else in the product. |
| 4 | Phone cut and QR faded | ✅ | The whole phone is shown (scaled to 82%/88%) down to the home bar; the card ends with a PDF417 code, the serial and «اضغط ••• للتفاصيل». No fade. The hero card uses PDF417 too. QR stays the default for merchants. |
| 5 | Tile footer | ✅ | One row: title (badge under it) at the start, «جرّبها» and «+» side by side at the end, centred on the title block; fits at 375 without truncation. |
| 6 | Distinct wordmarks | ✅ | 13 fictional brands (8 example businesses + 5 wallet cards in the hero), each with its own mark and a different Arabic typeface (Reem Kufi, Aref Ruqaa, Lalezar, Amiri, Lemonada, Marhey, Blaka, El Messiri, Noto Kufi, Changa, Rubik, Rakkas, Mirza; all OFL), rendered to transparent PNGs (`public/samples/logos/*.png`, 160 KB total) so no font is downloaded at runtime and they look the same in every browser. Generator: `scratchpad/r3/wordmarks.js`. Seed and demo DB rows point to the new files. |
| 7 | Light cards | ✅ | Hero stack: two light cards (طيران سحاب white, متجر مدار lavender) among three coloured ones. The showcase already had three light cards (coupon, cashback, gift) next to five coloured ones. |
| 8 | Typography | ✅ | Labels 10 px in a muted colour computed per card to keep ≥ 4.6:1 contrast (`mutedOn()` in `components/ui/color.ts`), values 16–17 px medium instead of bold, at most two secondary fields, more spacing. |
| 9 | Strip text | ✅ | Offers are small white boxed labels, one per line (`OfferChips`), split on «·» / «+»; used on the wallet preview and the customer PWA. |
| 10 | Money decimals | ✅ | `fmtSar()` drops «.00» for whole amounts everywhere (1,200 ر.س) and keeps two digits otherwise (37.50 ر.س). |
| 11 | Stamps | ✅ | 1 px outline, empty slots much fainter (lower fill and icon opacity), filled slots with a soft shadow, lighter gift icon. The hero caption that overlapped the stamps is gone (the offer is a chip below the grid; the duplicate «السادسة علينا» badge removed). |
| 12 | Phone frame | ✅ | Bezel 10 → 6 px, softer shadow, wifi icon in the status bar. |

Also fixed while checking these pages: two contrast regressions from the merged pass rework (31 axe nodes on the cards and templates pages, now 0), and the demo cashback card had dark text on navy (seed and DB corrected).

## Merged from the other sessions

Two other sessions on this machine edited the same app while this round was running. Everything they added was kept; I fixed what broke when the pieces met.

**"Fix 18 QA findings across Silah app"** (see `QA-REPORT.md`): 13 functional fixes from the QA walkthrough and the retheme passes, plus the consent checkboxes on the join form (the privacy consent is now required before a card is issued).

**Card evaluation session (phases 1–3 + extras):**
- `src/config/samples.ts`: one fictional business per card type, used by the landing page, templates, sign-up placeholders and seed; businesses renamed (قهوة الرُّكن، مطبخ السدرة، نادي نَبض، صالون لُجين، ورد الخزامى، مخبز الحارة، حلّاق المقص، سبا هدوء); hero claims, promo bar, FAQ and headlines rewritten; the restaurant illustration shows a tea glass.
- Pass rework (`passView`): every slot shows a different fact; `design.offerText`; duplicate field names flagged; prepaid visits grid; gift «من» / message; type names unified; three badge groups.
- `src/lib/hijri.ts` (Umm al-Qura) and occasion offers (رمضان، عيد الفطر، عيد الأضحى، اليوم الوطني، يوم التأسيس) with their own strip images, on the promotions page (occasion chips and presets), PromotionModal, StepSettings, the dashboard, kiosk, audiences, automations and push rules.

**What I fixed after merging:**
- Promotions page was 1015 px wide on a 375 px phone: a visually hidden table header escaped its scroll container (`relative` on the wrapper).
- Occasion chip dates showed month/day; now day/month like the rest of the product.
- `nbCurrency()` crashed the landing page when a value was briefly `undefined` during the merge; it is defensive now.
- `tsc` errors seen mid-merge (`offerText`, `sampleBrand`, `createdAt`) were resolved by the other session; `tsc` is clean on the final code.
- Contrast of the reworked pass labels (31 axe nodes → 0) and the logo issue above.
- The test scripts were updated for the new required consent checkbox; no migration was needed beyond round 3's `round3_test_tx`, and the demo DB keeps the other session's reseed (demo serial `493060-481-582`).
- Occasion features: Arabic copy, Silah colours and 375 px layout checked; the Umm al-Qura dates themselves come from the other session's `hijri.ts` and were not re-verified against an official calendar.

## Not done / limits

- **Map pins** on the locations map stay under 44 px (Leaflet markers); the zoom buttons and every other control on phones are 44 px.
- **React Flow attribution link** in the automation editor is small; it is the library's credit and is excluded from the tap-target count.
- **ESLint** still reports errors that predate this round; `tsc` and the build are clean.
- **Wordmarks are images.** They stay sharp up to about 5× their display height. A merchant's own uploaded logo is unaffected; only the fictional example brands use them.
- **The owner's screenshots** reached me as the coordinator's itemised list, not as images. The one-letter name did not reproduce in Chrome; the cause was found in the SVG text and removed, so it cannot recur in Safari either.
- **Lighthouse TBT on `/app`** varies between runs (43–103 ms) with the same build; performance stays 99–100.
