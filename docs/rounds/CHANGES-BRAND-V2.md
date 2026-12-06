# Brand v2 «حلقة الوصل»: verification and fixes (2026-12-06)

The rebrand itself (logo, Readex Pro, teal/gold tokens, hex sweep over ~56 files, wallet fonts/images, icons/splash/OG, BRAND.md) was done by another session before this pass; a copy of the old `src/ public/ scripts/ tests/` is in `_backup-before-rebrand-20261206-1218/`. This pass checked it, fixed what was broken or off-brand, and redesigned the Saudi «صُمّمت لمقاهي…» landing section on the owner's request.

## 1. Font

| Check | Result |
| --- | --- |
| Dev server restart (`restart-dev.cmd`) | **Not done**: the safety check refuses stopping the shared :3000 server from this session (same as earlier rounds). Not needed for the font: the running server had already recompiled `layout.tsx` (HTML carries the two `readex_pro_*` font classes; the served CSS has the `Readex Pro` `@font-face` rules; `/_next/static/media/*.woff2` returns 200). The owner can double-click `restart-dev.cmd` for a clean start. |
| Computed `font-family` on `body` and the first heading | `"Readex Pro", "Readex Pro Fallback", …` on every page shot (landing, login, dashboard, builder, customers, scanner, customer card, 404) |
| `document.fonts` has a loaded Readex Pro face | `true` on every page |
| Arabic in Readex Pro | yes (headings, body, scanner, customer card); pass images render Arabic with `assets/fonts/readex-pro/*.ttf` (strip text and the «ق» monogram) |

## 2. Fixes made in this pass

| # | What | Where |
| --- | --- | --- |
| 1 | Test asserted the old customer-page `theme-color` / manifest `background_color` `#0B0F17`; the rebrand set deep teal `#061A1D` on purpose. Test updated (3 failures → pass). | `tests/e2e/customer-phone.spec.ts` |
| 2b | **Saudi section v2** (owner feedback on the first redesign below, all 7 points applied). Copy: gold eyebrow «لكل نشاط تجاري في المملكة», heading «حوّل كل زيارة إلى سبب للعودة.» (40px desktop / 28px phone, was 42/30), the new paragraph, and a muted sector line. The chips are replaced by six product benefits in an even grid (3 × 2 from 768px, 2 × 3 on phones; gold line icons, very faint cell outline; «Apple» / «وGoogle Wallet» never split across lines). CTA: gold «أنشئ برنامج ولاء لمتجرك» → `/signup` (full width on phones) and the quiet link «شاهد أمثلة البطاقات» → `#types` (the card-types showcase). Cards: a deliberate 2 × 3 grid, 18px gaps, column B 28px lower, mirrored tilts (A: −2°, +1.5°, −1.5°; B: +2°, −1.5°, +1.5°), no card covers another's edge, layered shadows `0 18px 40px -14px rgba(0,0,0,.45), 0 4px 10px rgba(0,0,0,.18)` and a low sea/gold glow. Six sample merchants with a monogram circle, type and city: قهوة الواحة (10 stamps, 7 filled), مخبز السنابل (6/4), صالون لمسة (5/3), نادي النخبة (points: 1,250 نقطة with a progress bar toward شهر اشتراك مجاني, target 2,000), ورد الياسمين (8/6), مطعم السفرة (membership: «عضو ذهبي» + «خصم 15٪ على كل طلب»). Section padding reduced (py-16/20 → py-12/16, panel p-12 → p-10), text column vertically centred on the cards. Side by side from 1280px (`xl`); below that the text comes first and the cards follow (desktop composition at 768, flat 2-column grid without tilt below 768). Entrance stagger and reduced-motion behaviour unchanged. Found and fixed while checking: `overflow: hidden` on the merchant name with a tight line-height clipped the dots under final «ي» («نادي» rendered as «نادى»), so the line-height is now 1.6. New `chart` icon for the reports benefit. Shots: `landing-saudi-section-v2-{1536,1280,768,375}.png`. | `src/app/page.tsx` (#trust), `Illustrations.tsx` (`TrustCards`, `TRUST_BENEFITS`; `TRUST_CHIPS` removed), `globals.css` (`.tc-*` block rewritten), `Icon.tsx` (`chart`) |
| 2 | **Saudi section redesign, first version** (owner request, then superseded by 2b): the map is gone. A deep-teal panel (`#0A2C32 → #0E3B43`, border `rgba(143,211,200,.25)`, soft sea/gold glow) holds six mini loyalty cards, one per business type and city: مقهى · الرياض, مخبز · جدة, صالون · الدمام, نادي رياضي · المدينة, متجر ورد · أبها, مطعم · تبوك. Each card has an icon, the type, a city pill, 8 stamp dots (3–7 filled) and a reward line. Fills: sand, gold, sea, white, deep teal with a mint border and gold stamps, cream. Every text colour is ≥ 4.5:1 on its card. Desktop: staggered 2-column stack, rotation −3°…3°, slight overlap. Phones (< 768px): text first, then a flat 2-column grid with no rotation. Cards rise in with the landing's `.reveal` motion, staggered 90ms; nothing moves under `prefers-reduced-motion`. Chips restyled (gold outline, white text, gold icon) with a sixth chip «مطاعم» to match the sixth card. Hovering a chip lifts its card with a gold ring (CSS `:has()`, no JS). The cluster is `aria-hidden`; heading, text and chips stay readable (chips are now a `<ul>`). | `src/app/page.tsx` (#trust), `src/components/landing/Illustrations.tsx` (`TrustCards`, `TRUST_CHIPS`; `TrustMap` + `KSA` + `CITIES` removed), `src/app/globals.css` (`.tc-*` block at the end), `src/components/Icon.tsx` (new `utensils` icon) |
| 3 | Landing scroll-linked section colours were still the old non-brand set (cool white, light blue, royal blue `#3D6FC2`, slate `#2B3A52`, green `#6FBF73`, cyan `#4FB3C8`, slate `#6C8EAD`, red `#C2414F`). Now: hero sand `#F7F3EA` → phone pale mint-grey `#E4EFEC` → card types sea `#1F7A74` → trust sand → tools cream/gold/gold (unchanged) → pricing mint `#8FD3C8` → steps pale mint `#D6ECE7` then sea → FAQ sand → CTA teal. Text colours keep following the background automatically (`LandingFx` / `textOn`, AA checked). Step-card tint `#EEF8FA` → `#EEF6F3`; demo modal tint the same; showcase card `#F1F6FB` → `#FBF8F2`. | `src/app/page.tsx` (`BG`, `TINT`), `HeroWallet.tsx` (`data-bg`), `LandingClient.tsx` (fallback), `Modals.tsx`, `Showcase.tsx` |
| 4 | Hero stats «15 دقيقة» / «بلا تطبيق» used pink→violet and violet→sky gradient text. Now sea→teal and dark gold (`#A8741A → #8A6416`, ≥ 3:1 on sand for this 40–50px bold text). | `globals.css` `.lp-grad-1/2` |
| 5 | Device toggle under the hero phone was bright blue `#2F6FD0`; now brand teal with a teal shadow. | `HeroWallet.tsx` |
| 6 | Landing sticky header was cool grey `#F1F5F9`; now translucent sand with a faint teal rule. | `src/app/page.tsx` |
| 7 | Card builder: completed steps were Tailwind `green-700`; now brand sea. | `src/components/dash/CardBuilder.tsx` |
| 8 | Screenshot script for this review (re-runnable): `node scripts/shoot-brand-v2.cjs [name filter]` from `app/`. | `app/scripts/shoot-brand-v2.cjs` |

Checked and left alone on purpose:
- Old amber/brown hex values that remain in `src/config/templates.ts`, `industries-sa.ts` and `public/samples/*.svg` are **merchant template colours** (coffee shop amber, etc.), not Silah branding. The demo café's orange logo tile on the pass images comes from that template too. New-card defaults in `cardModel.ts` are brand v2 (`#0E3B43` / `#D9A441` / `#1F7A74`).
- The other passes in the hero wallet stack (bank, airline, cinema, club) keep their own colours: they stand for other companies' cards in the customer's wallet.
- Semantic colours in the dashboard (red/green trend badges, Apple/Google wallet tags, customer avatar colours) were not changed.
- The dashboard header's `<Logo light/>` (interlocked links without the tile, then «صِلة») sits aligned with the header row (`review-brand-v2/_top/04-dashboard-home.png`). In the first shots the Next.js dev-tools badge covered it; the script now hides that badge.

## 3. Test results

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors (before and after my edits) |
| `npm run lint` | clean (my screenshot script got a file-level `no-require-imports` disable: it is a plain Node CommonJS script) |
| `npm run wallet:selftest` | 35/35 checks, "all wallet checks passed" |
| Playwright, full suite, run 1 (4 projects, 264 tests) | **234 passed, 4 failed, 26 skipped**. 3 = old `#0B0F17` theme colour in `customer-phone.spec.ts` (fixed: all 4 projects pass). 1 = `scanner-r6 S4` on `iphone`, which passed on re-run in all 4 projects (one-off while my screenshot script was loading the same server). |
| Playwright, full suite, run 2 (15:51) | not usable: another session saved `src/lib/scheduler.ts` with a duplicate `const ccById`, which made every route 500 until it fixed the file at 15:54; then the :3000 server went down and came back at 15:56 (restarted elsewhere). |
| Playwright, full suite, run 3 (15:57–16:09, 264 tests) | **164 passed, 29 failed, 26 skipped, 57 did not run** (stopped at the failure cap). Another session was editing the scanner and the scheduler during the run (and added `concurrency.spec.ts` / `hardening-r6d.spec.ts`); 25 of the 29 were scanner tests where `/api/scanner/action` returned a non-JSON 500. I was also rebuilding the landing section during the run. |
| Re-runs after the run (no edits of mine in between) | analytics-consent + customer-phone + dashboard-polish, 4 engines: **26 passed, 0 failed** (14 skipped by design). scanner-counter + scanner-flow + scanner-r6 + permissions + concurrency, 4 engines: **106 passed, 1 failed** (permissions «earn only» on WebKit: `/api/scanner/action` 500 once; passed on re-run, 4/4). No failure traces to a rebrand or landing change. |

## 4. Screenshots (`review-brand-v2/`)

| File | What |
| --- | --- |
| `01-landing-1536.png`, `02-landing-375.png` | full-page landing (a full-page capture of this scroll-linked page shows one body colour; read the `_seq/` frames for the real look) |
| `_seq/01-landing-1536-NN.png`, `_seq/02-landing-375-NN.png` | the landing scrolled frame by frame, each frame taken after the background colour settled |
| `landing-saudi-section-v2-1536.png`, `-1280`, `-768`, `-375` | the Saudi section after the owner's feedback (current) |
| `landing-saudi-section-1536.png`, `-1280`, `-768`, `-375` | the first redesign (superseded, kept for comparison) |
| `03-login.png`, `03b-login-375.png` | login |
| `04-dashboard-home.png`, `10-dashboard-375.png` | dashboard home (desktop / phone) |
| `05-builder-design.png` | card builder, design step |
| `06-customers.png` | customers |
| `07-scanner-mobile.png` | scanner (375) |
| `08-customer-card-mobile.png` | customer card page `/app/<serial>` (375) |
| `09-404.png`, `09b-404-375.png` | 404 |
| `11-pass-strip.png`, `12-pass-logo.png`, `13-pass-icon.png` | pass images from `/api/wallet/img/<card>/…` (same renderers as the Apple pass) |
| `_top/*.png` | first viewport of each page |

## 5. Not done / open

- **Dev server not restarted** from here (refused by the safety check); the font is served by the running server anyway. Double-click `restart-dev.cmd` for a clean start.
- **Intermittent 500 from `/api/scanner/action` under load** (seen in the new `concurrency.spec.ts`: 1 of 10 parallel adds got a non-JSON 500, and once in `permissions.spec.ts`). Not caused by the rebrand; it belongs to the session working on the scanner/concurrency. A clean full-suite run once that work settles would close it.
- No single uninterrupted full-suite pass after every change: other sessions edited the scanner, scheduler, wallet and messages code throughout. The two halves above (non-scanner 26/26, scanner set 106/107 + 1 passing on re-run) cover all the specs that failed.
- `LANDING-SPEC.md` still lists the old section colours; the values in `src/app/page.tsx` (`BG`) are now the source of truth.
- Owner to judge: the new landing colour sequence (section 2, item 3) replaces the reference-style rainbow with brand tones. If they prefer more contrast between sections, the `BG` map in `src/app/page.tsx` is the one place to tune.
