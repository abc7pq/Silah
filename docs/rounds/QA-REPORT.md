# QA walkthrough — 2026-12-05 (after the navy/amber retheme)

Acted as a merchant, a new sign-up, a cashier and a customer against the local build (`npm --prefix app run dev`, port 3000, Chrome at 1536px plus a 375px phone emulation). Every route in `app/src/app` was opened; the main flows were exercised. Console errors: none on any page. `tsc --noEmit` and `eslint` on the touched files: clean.

## Covered

| Area | What was done | Result |
| --- | --- | --- |
| Auth | Login (demo), logout, sign-up of a test account, redirect of `/login` when already signed in | ✅ |
| Onboarding | "عرّفنا على نشاطك" modal on first login, map search + Skip | ✅ |
| Shell | Header greeting, account menu, card switcher (filters the dashboard + banner), bell (badge count, clears on open), help, language, profile menus, Tour overlay, help chat | ✅ |
| Dashboard | Period chips incl. custom range form, Revenue/Visits toggle, hero metrics + chart, KPI tiles with % pills, all 9 collapsible sections opened (finance, visits, performance, members, reputation, RFM, points, referral, live timeline) and empty states for a new account | ✅ |
| Cards | Templates grid, category chips, promotions table + create form, birthday-bonus settings, builder steps type/settings/design/info, poster, marketing kit | ✅ |
| Customers | KPI tiles, filter chips (Health pills), advanced filter drawer, search, table, pagination, feedback tab, customer profile (stats, links, transactions) | ✅ |
| Messages | Inbox 3-pane, mailings tiles + provider banner, send push (sent in test mode, logged), push automation blocks, custom rules | ✅ |
| Automations | List + row actions, create modal (new / JSON import), flow editor canvas | ✅ |
| Locations / Managers | Map cards, add-location form, managers table, add-manager modal | ✅ |
| Settings | Plan, personal, integrations (API key), services, webhooks, RFM, notifications | ✅ |
| Scanner | Cashier login, home, customer search with live result, card screen (add/redeem stepper, info sections) | ✅ |
| Customer side | Short link → issue page (phone picker, DOB segments, device button), push opt-in page, PWA card, details (back) page | ✅ |
| Landing + legal | Landing, privacy, terms at desktop and phone width | ✅ |

## Defects found and fixed

1. **Floating Tour / chat buttons covered working controls** on the card builder (bottom of the preview column) and the automation editor (minimap). Fixed: the floaters are hidden on those two full-screen tools (`Shell.tsx`, `hideFab`).
2. **Bell "seen" state set inside an effect** (React lint error, risk of cascading renders). Fixed with a `useSyncExternalStore` store over localStorage (`useSeenEvents` / `markEventsSeen` in `Shell.tsx`).
3. **`Date.now()` called during render** of the dashboard layout (React purity lint error). Fixed: `trialDaysLeft()` helper in `lib/limits.ts`.
4. **Landing hero could stay faded** when the reveal observer's first delivery is missed (seen in a background tab). Fixed: `LandingFx` now also reveals anything inside the viewport on first frame, after 400 ms, and on scroll/resize.

## Second pass — self-review of the retheme (2026-12-05)

Critique of the first implementation and what changed:

- **Unlayered overrides beat utility classes.** The `.hc .btn / .box / .chip / .kv …` rules were plain CSS, so an element's own utilities (`p-0`, `py-3`, `text-[15px]`) lost to them and `!` escape hatches crept into `Hero.tsx` and `DashBody.tsx`; the login button also lost its `py-3`. Fixed: the overrides now sit in `@layer components`, the `!` hacks are gone, and utilities win again.
- **Corner radii were forced by overriding Tailwind utilities** (`.hc .rounded-lg { … }`). Fixed: the `.hc` scope sets Tailwind's own `--radius-md/lg/xl/2xl` to 4px, so every `rounded-*` utility follows without any override; the landing keeps 8px. Remaining `rounded-[9px]/[10px]` arbitrary values in app files were replaced by `rounded-md`. The pop-over shadow override moved into `@layer utilities` and sets `--tw-shadow` so ring/inset composition still works.
- **Wordmark said "CARDS"**, copying the reference's product word rather than our brand. Now "صِلة" + "Silah" (BRAND.md names the product "صِلة | Silah").
- **12px button text** is small for Arabic script; buttons are now 13px / 500 (still 32px high like the reference).
- Verified: type-check clean; dashboard, customers, login and pop-overs re-checked in the browser; computed radii 4px inside the app and 8px outside.

## Third pass — critique of the second pass (2026-12-05)

Re-reading the second pass with fresh eyes found one regression it had introduced and some leftovers:

- **Manrope never applied.** Moving the overrides into `@layer components` put `.hc .en, .hc .kv { font-family: Manrope }` into a layer, while the base `.en` rule in `globals.css` is unlayered; an unlayered rule beats any layered one, so every big number and Latin value in the app silently rendered in Inter. Measured before the fix: `.kv` → Inter; after: Manrope 32px/300. Fixed by placing that one rule unlayered, directly after `.en`, with a comment saying why.
- **Dead and duplicated tokens.** The `.hc` block re-declared nine colour variables with exactly the values `@theme` already gives them, and declared `--hc-rail` / `--hc-rail-active` without using them (the rail colour was hard-coded in `Shell.tsx` twice). Now `.hc` overrides only what differs from the landing (`canvas`, `line`, rail, chip, shadow, radii); `Shell.tsx` uses `bg-(--hc-rail)`; `--hc-rail-active` and the redundant `.hc .tg.on` are gone.
- **Stale comment.** The `.hc` header comment still described the reference's black/grey palette; it now describes the navy/amber decision and points to BRAND.md §5.1.
- **Two 9px radii left** in `ui/DateField.tsx` (used by the period bar, filters and rule builder); now `rounded-md`, i.e. 4px in the app.
- The brand lockup in the header and on the auth pages had meanwhile been changed (by the parallel session) from the slanted "صِلة Silah" block to the standard `Logo` (amber ص tile + صِلة). That is consistent with BRAND.md's "one lockup" rule and was kept.
- Verified in Chrome: dashboard and customers pages, no console errors; computed `.en`/`.kv` font Manrope, rail `#EEF2F7` from the variable, boxes 4px / 0.8px, buttons and chips 32px high, 13px, 4px; type-check and lint clean on the edited files.

Still open (pre-existing, not from this work): the project's `eslint` run reports 27 errors in 15 files, all React 19 hooks rules (`react-hooks/set-state-in-effect`, `purity`, `refs`, `static-components`), plus a few unused-variable warnings. None are in files the retheme touched; they are proposed as a separate task.

## Fourth pass — the card evaluation report (تقرير تقييم بطاقات صِلة, 2026-12-05)

The report's ordered plan has four phases. Phase 4 (the 13 functional bugs) had already been fixed by the parallel
"Fix 18 QA findings" session. Phases 1–3 were done here:

**Phase 1 — before anyone sees the site**
- The restaurant strip (`public/samples/restaurant.svg`) no longer shows a glass of red wine: it is now a tea glass
  (استكانة) with amber tea on a saucer. The other seven illustrated strips were checked; none has anything similar.
- The hero's "حتى 2x / حتى 30%" claims are gone. In their place: "بطاقتك جاهزة في 15 دقيقة" and "عميلك يحتاج صفر تطبيقات".
- Copy that was a literal translation of the competitor was rewritten in Silah's own voice: the promo bar (now our
  free first-card offer), the tools headline, the "how to start" headline and the whole FAQ (seven questions a
  Saudi shop owner actually asks, incl. data ownership under the PDPL and paying by mada/transfer).
- Consent checkboxes and public links were already done by the other session.

**Phase 2 — the card template and the names**
- `passView()` in `lib/cardModel.ts` now gives every slot a different fact, per the report's table: header = the one
  number that matters (e.g. "الأختام 6 من 10", "متبقي 7 من 10", "ينتهي في 31/12/2026"), strip = the offer sentence,
  two fields = two details ("المكافأة التالية / باقي لها", "مجموع مشترياتك / للمستوى التالي", "من / صالحة حتى" …).
  Nothing is shown twice on any of the eight cards (verified on the landing showcase).
- New `design.offerText` ("نص العرض فوق الصورة") in the designer, with the type's computed sentence as placeholder
  (`offerText()`); templates set it explicitly where the report gives wording.
- The designer flags two identical field names; `validateConfig` rejects them, and a coupon without an end date.
- Prepaid pack: the strip lights the remaining visits and dims the used ones, no gift icon (`StampGrid kind="visits"`).
- Gift cards: `settings.giftFrom` / `giftMessage` in the settings step; shown as "من" and on the strip.
- Type names unified everywhere (landing, gallery, builder, scanner kiosk): الأختام، النقاط، العضوية، الخصم المتدرّج،
  الاسترداد النقدي، الكوبون، الباقة المسبقة، الهدية. Badges are now three: يعزّز الولاء / يجذب عملاء جدد / دخل مقدّم
  (the prepaid pack moved to the new third group).
- All example data lives in one file: `src/config/samples.ts` (brands, logos, numbers, phone clock and date).

**Phase 3 — example businesses**
- Renamed: لمسة جمال → صالون لُجين، زهور الربيع → ورد الخزامى ("رصيد الورد" card)، صالون الأناقة → حلّاق المقص؛
  the café is "قهوة الرُّكن" on the landing page, in the illustrations, the seed's demo merchant and every placeholder.
- Each example business has a simple wordmark (`public/samples/logos/*.svg`) instead of a letter in a square.
- Three of the eight showcase cards use light backgrounds (bakery coupon, flowers cashback, spa gift).
- Phone mock-ups show 10:24 and "السبت، 5 ديسمبر" everywhere (one constant), money always has two decimals
  (37.50 ر.س), "∞" was already replaced.

Verified in Chrome: landing hero and all eight showcase cards, templates gallery, builder type/settings/design steps;
`tsc` clean; `eslint` clean on the files touched (one pre-existing purity error remains in StepSettings).

Not done (outside the ordered plan, listed under "كيف تتميّز"): Hijri-date and Ramadan/Eid/National-Day offers,
renaming the pricing packages for the Saudi market, and a different layout for the types grid. The builder walk-through
left one unactivated draft gift card on the demo merchant; the next `npm run seed` removes it.

## Fifth pass — the Saudi extras from the report's "how to stand out" list (2026-12-05)

- **Hijri dates (Umm al-Qura).** New `src/lib/hijri.ts`: `fmtHijri()` / `hijriParts()` via the platform's
  `islamic-umalqura` calendar (Riyadh time), and `hijriToDate()` for the reverse (estimate, then day-by-day until the
  calendar parts match exactly; round-trips every month start of 1448). Card setting `settings.hijriDates` (on by
  default, toggle in the settings step): the customer's card and its details page show "30 ذو الحجة 1448هـ" under the
  Gregorian expiry. New message variable `{todayHijri}` for pushes, rules and automations. The landing lock-screen
  mock-ups show the Hijri date beside the Gregorian one.
- **Seasonal offers.** `OCCASIONS` (Ramadan, Eid al-Fitr, Eid al-Adha, National Day, Founding Day) with wording,
  two notifications and a banner each (`public/samples/occasions/*.svg`), and `nextOccurrence()` computing the next
  window (Ramadan 1448 = 8 Feb – 9 Mar 2027, Eid al-Fitr 9–12 Mar, Eid al-Adha 16–19 May, National Day 23–25 Sep,
  Founding Day 22–23 Feb). One click in the promotion modal (card builder › settings › العروض الترويجية) fills the
  name, description, banner, dates and both start/end pushes; the Promotions page has the same presets as
  `?occasion=` links that prefill its quick form, with the Hijri range shown. Verified on the Promotions page and
  on a customer card with an expiry date.
- Landing: the birthday tool now mentions Ramadan, the Eids, National Day and Founding Day with Umm al-Qura dates.

Not done: renaming the pricing packages and a different types-grid layout (not asked for).

## Sixth pass — full re-walk after the fifth (2026-12-06)

Walked the landing page (desktop and 375px), all eight showcase cards, pricing, the dashboard home / cards /
customers / messages / automations / settings, the templates gallery, the Promotions page with the Eid al-Fitr preset,
the card builder's settings step, a customer card and its details page (desktop and 375px), the join form and the
scanner. No horizontal overflow at 375px, console clean. Type-check and lint are clean on every file touched here.

- **Multipass showcase card: both dates were cut to "…/06/2027" and "…/11/2026".** Two dd/mm/yyyy values do not fit
  side by side in the 210px wallet mock-up. `WalletPass` now estimates the width of the two field values (digits ≈
  .62em, Arabic ≈ .5em) and drops them from 16px to 13.5px only when they would not fit; short values such as
  "طبق رئيسي / 160 نقطة" stay at full size. Verified on the landing showcase.
- **The yearly-saving badge disagreed between surfaces: "وفّر حتى 18%" on the landing page, "17%" in
  settings › الباقة.** Landing rounded up, settings rounded to nearest. One helper, `maxYearlySaving()` in
  `src/config/plans.ts`, rounded down (189 vs 229 = 17.47% → 17%) so the badge never promises more than any plan saves;
  both pages use it.
- **Templates gallery: business names truncated ("محمصة قهوة…", "كافيه مختص…")** because the "يناسب نشاطك" badge shared
  the one-line title. The name now wraps, the badge sits on its own line and the offer title may take two lines.

Observations, no code change:
- The join form of the demo stamp card shows an extra "رقم" number field: another session's builder walkthrough
  saved it to the card at 15:55 (dev database only); the next `npm run seed` removes it.
- "23 عميلا / 12 عميلا" in the weekly summary follows the app-wide convention (no tanween after lam-alef), so it was
  left as is.
- The dev server had to be restarted twice: once wedged by a concurrent session's half-saved `scheduler.ts` (duplicate
  `ccById`), once after a Turbopack internal panic. Eight other Claude sessions are editing this folder at the same
  time; files not listed above were left to them.

## Observations (no change needed)

- Two mid-walk surprises were environmental, not bugs: a Playwright script from another Claude session (`compare3.js`) re-seeded the database and later stopped the dev server, which logged the browser out and produced 404s for stale IDs. The server was restarted via `.claude/launch.json` (`silah-dev`).
- A test merchant `qa-test@silah.local` was created during the sign-up test; the seed script will remove it on the next reseed.
- The `N` badge at the bottom-left is the Next.js dev indicator and is not shown in production.
