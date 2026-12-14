# Round 22: sign-up, dashboard and the owner's design rules (2026-12-14)

Plan: `docs/PLAN-2026-12-ROUND22.md` (version 3, owner approved: «اعتمدها», with my suggestions on its seven decisions).
It merges the sign-up / dashboard evaluation of 2026-12-14 with the owner's design checklist («I don't want the site to
look vibe coded»). Design system reference: `docs/BRAND.md` §5.1b.

## 0. Evaluation (before)

Walked through as a brand-new merchant: a `@silah.test` owner on the PC's dev server, phone 375 and desktop 1440, from
sign-up to the first active card. The account was deleted afterwards.

| Finding | Severity |
| --- | --- |
| «بطاقتك جاهزة» was 394px wide on a 375px phone, cut on both sides (two download buttons side by side) | High |
| Card builder: 13 phone screens; «الإعدادات» (6 screens, ~20 sections) came before the design | High |
| The scanner (the daily tool) was not in the phone's bottom bar; «المواقع» and «الموظفون» were | High |
| A merchant with no visits got 6 screens of zeros and jargon (RFM, «القيمة الدائمة للعميل») | Medium |
| A template reopened the «النوع» step; the welcome window asked the name and type again | Medium |
| Sign-up promised «لنتواصل معك قبل نهاية التجربة»; phones saw no reason to sign up; two names for the terms | Low |
| «المعاينة على اليسار» on phones; `{customerFirstName}` in an example; two look-alike logs on «إرسال إشعار» | Low |
| **A merchant's join link previewed in WhatsApp as Silah** (generic og:title and image), not as the shop | High (found in the design audit) |
| Design audit: 85 cool greys off the brand hue, 80 hand-written colours, 88 black shadows, 26 linear gradients, text fields with a 10% focus ring, 18 files using `vh` | Medium |

## 1. What was done

**A. Small fixes and link previews**
- **The «بطاقتك جاهزة» dialog** stacks its buttons on phones. Every dialog gets `min-w-0`, so content can no longer
  widen it.
- **Sign-up:**
  - the phone field reads «(اختياري، لنساعدك في الإعداد)»;
  - the error names «شروط الاستخدام»;
  - phones get a perks line «8 أنواع من البطاقات · بلا تطبيق لعملائك · ماسح لموظفيك على أي جوال».
- **Words:**
  - the design step reads «المعاينة تتحدث فورًا؛ اضغط «معاينة» لتراها» on phones;
  - the push example reads «أهلًا نورة…»;
  - «السجل» → «الإشعارات المرسلة»;
  - «سجل الإرسال» → «التوصيل لكل عميل», folded.
- **Link previews:**
  - a join link has the shop's own `og:title` / description;
  - its image is the card logo on the card colour: a new route `/og/card/[slug]`, outside the robots-blocked `/join/`.
    No text is drawn; a sample logo is read from `public/`, because the image renderer refuses to fetch our own host.
  - Sign-up and login have their own preview titles.
  - Pages that set their own `openGraph` list Silah's default image again (`DEFAULT_OG_IMAGE`): Next does not merge
    the parent's file image.

**B. Design system (from `globals.css`, once for the whole site)**
- **Colour:** `slate-50…950` re-tinted to the brand teal's hue with the same luminance, so every contrast ratio is
  unchanged. The script is below.
- **Hand-written colours:** the UI files' `[#…]` values became tokens (`navy`, `amber-800`, `sand`, `mint-50`,
  `navy-950`…). The landing illustrations, phone-frame chrome and Google's own blue stay as named exceptions.
- **Shadows:** tinted through `--shadow-color`:
  - teal by default;
  - the landing section's colour;
  - on a join page, the card's colour.
- **Gradients:** eased.
  - `easeGradient()` / `TEAL_PANEL` for card strips, the teal phone panel (four copies replaced) and the hero wallet
    cards;
  - scrim curves for the fading mask and the photo overlay;
  - oklch stops for the hero's gradient numbers.
- **Focus ring:** one global `:focus-visible` ring (navy on light, gold on dark); text fields' ring at 45% (was 10%).
- **Sizes:**
  - `svh` / `dvh` everywhere (`min-h-screen` ×11, `100vh` ×3, fixed `vh` ×7);
  - nowrap on the landing's pill buttons.
- **ESLint** now blocks `vh` / `*-screen` and `gray` / `zinc` / `neutral` / `stone`.
- **Urgency in words:**
  - required asterisks carry «(إلزامي)» for screen readers;
  - change pills say «ارتفاع/انخفاض»;
  - in its last 3 days the trial pill reads «تنتهي تجربتك بعد … : اشترك الآن».
- **Slashed zero** on card serials (`.zero`):
  - Readex Pro has no slashed zero, so `.zero` uses **Roboto Mono**;
  - JetBrains Mono and IBM Plex Mono from Google Fonts were tried first and only showed a dotted zero.
- **Group fade:** the hero wallet's five fictional cards fade as one group (`.wl-stack`).
- **Quotes:** customer comments show as «quotes» with a hanging mark (`.quote`).
- **`.hl`:** the highlight utility is ready. No inline highlight exists in the UI today, so it is unused.

**C. Home, bottom bar, welcome**
- **Short home:** until 10 visits in 28 days (the weekly summary's own count, `recentVisitCount`), the home shows «ابدأ
  هنا» and one box with the share action and «اعرض التقارير الآن» (`?full=1`).
  - The period chips, the weekly summary, the hero and the tiles are not shown.
  - «المالية» and «الزيارات» start folded like the other sections.
  - Words: «شرائح العملاء»; «قيمة العميل على المدى الطويل».
- **Phone bottom bar:** الرئيسية، البطاقات، **الماسح** (raised, gold), العملاء، الرسائل، **المزيد**.
  - «المزيد» opens المواقع / الموظفون / الإعدادات;
  - the desktop rail is unchanged.
- **Welcome window:** asks only what sign-up did not. With the name and type known it becomes «أين يقع نشاطك؟»
  (location).

**D. Card builder**
- **Step order:** النوع ← التصميم ← المعلومات ← الإعدادات.
- **Opening the builder:**
  - a template opens on «التصميم»;
  - an existing card also opens on «التصميم».
- **«الإعدادات»:**
  - shows the reward program, rewards, the type's own fields and the card validity;
  - everything else is under «إعدادات متقدمة» in four groups: البطاقة / الماسح / الإصدار والتوزيع / الحدود والتحليلات;
  - it is folded, nothing is removed, and it opens by itself when one of its fields has an error.
- **Stamp count:** phones show 1–12 and «أكثر…».

**Tests**
- New: `tests/e2e/design-rules.spec.ts` checks every public page and 12 dashboard pages, at 320, 375 and 1440:
  - no sideways scroll;
  - no wrapped button text;
  - no thin small text;
  - a focus ring on Tab;
  - dialogs inside the screen;
  - preview tags, and the card image returns a PNG.
- New: `tests/e2e/dashboard-new-merchant.spec.ts` checks the sign-up wording, the short home, the bar and «المزيد», the
  template opening on «التصميم», the fold opening on an error, the ready dialog inside 375px, and the messages page.
- Updated: `dashboard-polish.spec.ts` (the empty home now shows the short version first, then `?full=1`).
- New script `app/scripts/fps-check.mjs`.

**The grey script** (the slate values in `globals.css`):

```js
// same relative luminance as Tailwind's slate step, hue of #0E3B43, saturation ×0.75
for each slate step: [h,s,l] = hsl(step); target = luminance(step);
binary-search l' so that luminance(hsl(189.1, s*0.75, l')) = target  →  --color-slate-<step>
```

## 1b. Deployed 2026-12-14

- Owner: «ارفع» (16bcd32 pushed), then «انشر». No migration.
- **Live checks:**
  - /, /login, /signup, /admin/login, /join/demo-stamp, /privacy, /terms, /data-protection, /forgot-password and /scanner
    all answer 200; /dashboard 307; a cross-site POST gets 403; 0 warnings.
  - **Link previews:** `og:title` «القهوة العاشرة علينا — قهوة الرُّكن» with image `/og/card/demo-stamp` (PNG, 49 KB);
    /signup «أنشئ حسابك في صِلة» with the default image.
  - **Against silah.win:** `design-rules.spec.ts` public pages at 320 / 375 / 1440 and the preview check: 4/4.
  - **Motion on live** (`scripts/fps-check.mjs`, CPU ×4): p95 13.8 ms phone, 13.9 ms desktop (~72 fps).

## 1c. Follow-up: the owner's iPhone screenshots (2026-12-14)

The owner sent two iPhone screenshots of the live landing page («شف كيف شكلها بالجوال مو مرتب»). Reproduced in
Playwright WebKit (iPhone 15):

| What the owner saw | Cause | Fix |
| --- | --- | --- |
| Device tabs cut off («…oogle Wallet أندرويد بدون») | **my round 22 rule** `.lp-btn { white-space: nowrap }` on labels too long for three tabs at 375px (they used to wrap) | short labels below 640px: iPhone · أندرويد · بطاقة ويب («Google Wallet» still did not fit at 320px in Chromium on Linux) |
| Card types as blank white cards | `content-visibility: auto` on each card: iOS skipped painting them in the swipe row / full-page capture | removed |
| Black boxes instead of the reviews and referral demos | the CSS mask on a scaled demo, painted black by iOS in a full-page capture | a fade overlay in the card colour instead of a mask; `.mask-fade-b` removed |
| Every block under the hero blank in a full-page capture without scrolling | sections and `.reveal` blocks started at opacity 0 until scrolled to | nothing starts hidden any more: the reveal is a 24px slide only |

The design-rules test now also fails on **cut-off** button text (`scrollWidth > clientWidth`): the line count alone
missed the tabs because nowrap kept them on one line (it skips text-less buttons: the builder's switches draw a larger
touch area on purpose). Public design rules pass in Chrome and WebKit at 320 / 375 / 1440; on the server the whole
`design-rules.spec.ts` (public + dashboard, 3 widths) 7/7, and `landing` + `dashboard-new-merchant` + `plans` green.

**Deployed** 2026-12-14 (37bb56f, owner «ارفع و انشر»): pages 200, 0 warnings; on silah.win the tabs measure 93px / 112px
with no overflow at 320 / 375, a full-page WebKit capture shows every section, public design rules 8/8 (Chrome + WebKit).

## 1d. Follow-up: the location window (2026-12-14)

During a live sign-up test the owner wrote «هذي ماتشتغل… حطيت رابط موقع ماضبط» with a screenshot of the welcome
window «أين يقع نشاطك؟»: the map was OpenStreetMap's «Access blocked» tiles.

| What the owner saw | Cause | Fix |
| --- | --- | --- |
| The map as yellow-and-black «Access blocked» squares (some tiles fine) | the browser fetched `{s}.tile.openstreetmap.org` directly; OSM refused part of them | tiles come from our own route `/api/tiles/{z}/{x}/{y}.png` (fetches each tile once with a named User-Agent, keeps 3000 in memory, browsers cache a week; only valid tile numbers; 1500 per 10 min per address). Attribution stays on the map |
| A pasted Google link «did not set» | it did set the pin, but pressing «بحث» afterwards searched the place name and showed «لم نجد نتائج» | «بحث» on the place just set keeps the pin: «الموقع محدد على الخريطة…» |
| (likely the owner's case, an iPhone) | Apple Maps links, coordinates pasted as text and links without `https://` were not understood | `lib/mapsLink.ts` reads `maps.apple.com/place?coordinate=…`, `?ll=…`, `maps.apple/p/…` (followed, Apple hosts only), «24.7, 46.6» (also Arabic digits and «،»), bare `maps.app.goo.gl/…`; a `place_id:` is no longer searched as a name. Hint text names Google and Apple |

Tests: `tests/unit/maps-link.test.ts` 47/47 (10 new); new e2e «location: tiles from our server, a pasted location
sets the pin, «بحث» again keeps it» (coordinates, Apple, Google; every tile 200 from `/api/tiles`, none from OSM; a bad
tile 404) passed on the server. Not tried: a real `maps.apple/p/…` link from a phone.

**Then the owner sent a link from the Google Maps app on an iPhone** (`maps.app.goo.gl/…?g_st=ic`): it ends on
`maps.google.com?q=NAME&ftid=…` with no coordinates, and OpenStreetMap could not find «بيكو Piko، الربوة، حفر الباطن 39954»
by name. Fix: for such a link the server reads the place position from the preview data the Google page links to
(`/maps/preview/place?…`, `[6][9] = [null,null,LAT,LNG]`; Google hosts only, redirects only between Google Maps and
consent hosts, 3 MB cap, 5 s per request). The owner's link now gives 28.41078, 45.955935 (955 ms from the server).
Unit 51/51 (4 new), the location e2e passed on the server.

## 1e. Live walkthrough as merchant and customer (2026-12-14)

The owner asked for a full test «كأنك العميل» on silah.win with a throw-away inbox: sign-up → e-mail confirmed (by the
owner) → welcome window → café template on «التصميم» with 8 stamps → info → settings → «إنهاء وحفظ» → activate → join
as a customer on a phone (built-in browser; Google Wallet stopped at Google's sign-in, so the web card) → scanner:
search by phone, code and name, 1 stamp with 25 SAR, then 7 at once → «اكتملت البطاقة» → «صرف» (badge «1») → the web
card followed each step by itself → customers (1, 3 operations, source QR) → messages (excluded without marketing
consent) → a yearly subscription request (owner's Telegram alert, note «طلب تجريبي»). Everything worked. Findings, fixed:

| Severity | Finding | Fix |
| --- | --- | --- |
| Medium | 8 stamps on the café template, but the join page still promised «اجمع 10 أختام» and the name said «القهوة العاشرة». The builder's note was there, but easy to miss | `retargetCount()` (`lib/countMentions.ts`): pressing a stamp count rewrites «N أختام / ختمًا» and the ordinal of the old count (same gender, 2–10) in the name, offer text and description; anything else keeps the note |
| Low | «عميل واحد مستبعد لأنهم لم يوافقوا» | the reason agrees with the count (لأنه / لأنهما / لأنهم) |
| Low | birth-date boxes read «dd / mm / yyyy» on an Arabic page | «يوم / شهر / سنة» on the join page and in the dashboard's date fields (time: «س / د») |
| Low | «شهري / سنوي» above and «المدة» in the request form were two separate choices | one value: either one changes the other |

Not a finding: the consent box sits inside its label (the browser tool showed its value «on» as its name).
Tests: unit all green (round14 44/44 with 6 new); server e2e `dashboard-new-merchant`, `plans`, `round8-customer`,
`customer-phone`, `design-rules`: 22 passed, 0 failed, 2 skipped. Not tried live: saving to Apple / Google Wallet,
pushes on a real phone, the camera, staff accounts, automations.

## 2. Measured

| | Before | After |
| --- | --- | --- |
| Builder from a template, phone | ~13 screens | design 2.4 → info 3.2 → settings **2.4** (was 6) |
| «بطاقتك جاهزة» on 375px | 394px wide | inside the screen |
| Home with no visits, phone | 6 screens | ~2.5 screens |
| Motion, CPU ×4 | — | 95th percentile frame 13.8 ms (phone) / 17 ms (desktop) ≈ 59–72 fps; ≥ 24 fps held |

## 3. Not done, and why

- **Live e-mail confirmation test (plan A5):** typing a password into the live site's sign-up is not something I do.
  The owner can sign up at silah.win/signup with `support@silah.win`; I then check Cloudflare's log and the account,
  and delete it on the owner's yes.
- **Alignment («خطوط محاذاة أقل»):** the design-rules test does not measure edges yet. No page failed by eye; a
  measured edge count is a follow-up.
- **`.hl`:** ready but unused (no inline highlight in the UI today).
- **Rail labels on desktop:** left as they are (owner decision 7).

## 4. Verification

- PC: `tsc` and `eslint .` clean.
- Locally:
  - the public design-rules checks passed at 320 / 375 / 1440, plus the preview check;
  - screenshots in `compare/round22/`;
  - throw-away accounts deleted (0 `@silah.test`).
**Server** (copy `/opt/silah/r22`, secrets blanked with `VAR=`):
- Unit: 10/10 files.
- Full desktop e2e: **98 passed, 3 failed, 2 skipped**. The failures, all fixed:
  - `auth-account` expected the old wording «الشروط والأحكام» (changed on purpose; test updated);
  - the new welcome test assumed the helper's type id `cafe` is a stored type (it is not; test loosened);
  - a real rule break: «ر.س» beside the dashboard's big numbers was 13.6px at weight 300. `Money` now sets it to
    weight 400.
- Re-runs:
  - `design-rules` + `dashboard-new-merchant` + `auth-account` + `dashboard-polish`: 16 passed, 1 failed. The failure
    was Next's development overlay button sitting over «المزيد» on the test server; the test now presses it with the
    keyboard.
  - `dashboard-new-merchant`: the messages test then found real code text, the preview sentence «المتغيرات مثل
    {customerFirstName} …» and `{…}` tooltips on the variable buttons. Both are now Arabic: «المتغيرات (مثل الاسم
    الأول)…» and «يُدرج … في مكان المؤشر».
  - Final run: **4/4**.
- Afterwards: the copy and temporary files deleted, :3101 stopped. Production: 0 `@silah.test` merchants, 1 merchant,
  3 customer cards.
