# Round 21: a shorter landing page (2026-12-14)

The owner asked for an evaluation of https://silah.win/ (2026-12-14), then for a plan («سوي خطة»), then to critique and
improve it, then approved version 2 with my suggestions on its five decisions («خلاص حسن و عدل»). Plan:
`docs/PLAN-2026-12-LANDING.md`. Layout reference: `docs/LANDING-SPEC.md` v3.

## 0. Evaluation (before)

| Measured on the live page | Phone 375×812 | Desktop 1440×900 |
| --- | --- | --- |
| Page height | 18,192 px (22 screens) | 14,423 px (16 screens) |
| Prices start | 11,779 px (15th screen) | 8,800 px (10th screen) |

The biggest blocks on a phone:
- the card types: 5,013 px (eight phones stacked);
- the steps: 3,154 px (five large cards);
- the pinned wallet sequence: 1,868 px.

| # | Finding | Severity |
| --- | --- | --- |
| 1 | Page about twice as long as it needs to be; empty bands where the pinned wallet runs and where sections wait to fade in | High (conversion) |
| 2 | The five tools and five steps hid their text behind «+» («مجانية وبلا حدود» was invisible unless clicked) | High |
| 3 | Trust band repeated the hero and showed six invented merchants | Medium |
| 4 | The free-first-card offer in four places; the floating phone bar covered content (the end of the plan list) and said «من خبرائنا» | Medium |
| 5 | «عرض تجريبي» did not say what it does (opens a card to try on your phone) | Low |
| 6 | «الرياض» named in the footer, a sample boarding pass, a sample merchant and a form placeholder (owner: name no city) | Owner rule |
| 7 | No structured data; 16 duplicate hidden headings in the card types | Low |
| 8 | Page weight: 372 KB HTML (46 KB gzipped), 244 KB JS gzipped, 52 script tags | Low |

## 1. What was done

**Shorter**
- **Wallet sequence:**
  - desktop: pinned over 140vh, was 230vh;
  - phones: not pinned, the card shown open (what reduced motion already did).
  - `globals.css` `.lp-pin`; `HeroWallet` sets `--p` to 1 below 768px.
- **Card types** (`Showcase.tsx`):
  - phones: one swipeable row (CSS scroll-snap, «اسحب لترى الأنواع الثمانية ←»);
  - md: 2 columns; lg: 4 columns;
  - card footer: name + badge, then «جرّبها» beside the «+» (no truncated names at 4 columns);
  - the details face's name is a `<p>`, not a second `<h3>`.
- **Trust band removed** (section, `TrustCards`, `TRUST_BENEFITS`, ~110 lines of `tc-*` CSS).
- **Steps:** five numbered lines (title + one line), 5 columns on desktop; «شاهد جولة سريعة» keeps the five demos.
- **Section padding:** `py-12 md:py-16`, was `py-20 md:py-28`.

**Text visible**
- `ExpandCard` → `FeatureCard`: title, one line, bullets and demo, no «+».
- Phones scale the demo to 74% (negative margin) so showing the text does not lengthen the section.
- Birthday text cut to two lines.

**No empty screens:** reveals start a quarter screen before a block enters the viewport (`rootMargin` +25%, was −6%; the
fallback check uses 1.25 × the viewport). The motion itself is unchanged.

**Offer and trust**
- The floating phone bar (`LeadBar`) and «أو اطلب بطاقتك الأولى مجهّزة مجانًا» under the FAQ were removed. The offer now
  sits in the promo bar and in the trust lines.
- Under the price card: «فريق سعودي يساعدك في الإعداد.» · «نجهّز بطاقتك الأولى مجانًا خلال التجربة. اطلبها» ·
  «اشتراك شهري أو سنوي، تلغيه متى شئت.»
- Under the FAQ: «ما زال لديك سؤال؟ اترك رقمك ونتصل بك» (the call-back form → Telegram alert).

**Words**
- Menu: البطاقات / المزايا / الأسعار / الأسئلة (was المنتج / الأسعار / عرض تجريبي / الأسئلة).
- Hero button «جرّبها على جوالك».
- Headline `text-balance` («دائمين» no longer alone on a line).
- FAQ trial answer: «وحين تريد الاشتراك: من الإعدادات ← الاشتراك اختر شهري أو سنوي وأرسل الطلب، ونتواصل معك لتفعيله.»
  (was a promise to contact every trial before it ends).

**No city**
- Footer «فريق سعودي.».
- Boarding pass «الدمام ← جدة».
- Lead form placeholder «جدة».
- The «قهوة الواحة · الرياض» card left with the trust band.

**Structured data:** one `application/ld+json` block in `src/app/page.tsx`:
- `Organization` (name, url, logo, `support@silah.win`, no address);
- `FAQPage` from the same `FAQ` array;
- `<` escaped.

**Test:** new `tests/e2e/landing.spec.ts` (read-only, submits nothing). It checks:
- no «الرياض» or «خبرائنا», and «فريق سعودي» is there;
- menu links;
- no tool «+»;
- 5 steps;
- the trust lines;
- the FAQ wording;
- the JSON-LD matches the FAQ on the page;
- «جرّبها على جوالك» and «اترك رقمك ونتصل بك» open their dialogs;
- a card type flips;
- the prices' position;
- phone: the row scrolls sideways and the page does not;
- no floating bar;
- page height.

## 1b. Deployed 2026-12-14

- Owner: «ارفع وانشر». b5ffc70, no migration.
- **Live checks:**
  - /, /login, /signup, /admin/login, /join/demo-stamp, /privacy, /terms, /data-protection and /forgot-password all
    answer 200; /dashboard 307; a cross-site POST gets 403; 0 warnings; 0 console errors on the landing page.
  - Live phone page: 9,365 px, prices at 6,289 px, no trust section, 5 steps.
- **Weight, live:**

  | | Before | After |
  | --- | --- | --- |
  | HTML | 371,814 bytes raw / 46,483 gzipped | 263,918 raw / 35,095 gzipped (−29% / −25%) |
  | JavaScript (14 files, gzipped) | 243,504 bytes | 243,165 bytes, unchanged |
  | `<script>` tags | 52 | 43 |

  The targets (HTML under 220 KB raw, JS under 200 KB gzipped) were **not met**. The JS is the shared app bundle
  (React, Next, the wallet pass renderer), not landing sections; shrinking it is separate work.
- **zstd: tried and reverted.**
  - Caddy 2.6's zstd made the landing JS *larger* than gzip (257,707 vs 243,165 bytes); the HTML gained only 5%.
  - Browsers prefer zstd when offered, so it would have slowed the page.
  - `/etc/caddy/Caddyfile` is back to `encode gzip` (identical to the backup taken before the change, which was then
    deleted).
  - `deploy/Caddyfile` and DEPLOY.md record it.
- «الرياض» search on the live HTML: one hit, inside «الأندية الرياضية» (membership card description), not the city.

## 2. Not done, and why

- **Rendering a card's details only when opened** (plan ب1/ب7): built, then reverted. The first server run failed
  `referral-gift.spec.ts` (it checks the gift wording in the page HTML), and the bullets are worth keeping in the HTML
  for search engines. The details face is in the HTML again, hidden until «+».
- **Dots under the swipeable row** (plan ب1): left out. The edge of the next card and the «اسحب» line show there is more,
  and dots need scroll tracking in JS.
- **«نموذج نتصل بك يرسل»:** the test opens the form but does not submit it, so it leaves no `Lead` row in production.
  No test submits it (none did before either); the form and `/api/leads` are unchanged in this round.
- **Terms §16 jurisdiction** («مدينة الرياض») kept (owner decision 4: legal text, the decision was about the landing page).
- **WhatsApp button:** later (plan §7), not on the site.
- **Targets:**
  - phone met: 11.5 screens;
  - prices at 6,289 px: the start of the 8th phone screen, against a target of the 7th; the plan's estimate for the
    tools section was 300 px low.
  - Desktop met.

## 3. Verification

| | Phone 375×812 | Desktop 1440×900 |
| --- | --- | --- |
| Page height | **9,362 px (11.5 screens)**, was 18,192 | **9,054 px (10 screens)**, was 14,423 |
| Prices start | **6,289 px (8th screen)**, was 11,779 (15th) | **6,195 px (7th screen)**, was 8,800 (10th) |

- PC: `tsc` and `eslint` clean; `landing.spec.ts` 2/2 against the local dev server.
- Looked at on phone and desktop in the browser pane: card row swipes, 4 columns fit «الاسترداد النقدي», flip works,
  0 console errors.
- Before / after full-page captures (reduced motion, so every block shows): `compare/round21/`.
**Server** (copy `/opt/silah/r21`, secrets blanked with `VAR=`):
- Unit: 10/10 files.
- Full desktop e2e: **93 passed, 1 failed, 2 skipped**. The failure was `referral-gift.spec.ts` (the gift wording was no
  longer in the HTML, see §2); fixed.
- Re-run of the affected specs:
  - first run: `plans.spec.ts` hit a strict-mode clash: the page's loading skeleton is a second `<main>` while a
    dashboard page streams in. The test now waits for the skeleton to go (test-only fix in two places).
  - `plans` + `permissions`: 9/9.
  - Final `landing` + `referral-gift` + `plans`: **11/11**.
- Afterwards: the copy, `.next-review`, the patch and `/tmp/wallet-dev.env` deleted; :3101 stopped.
- Production: 0 `@silah.test` merchants, 1 merchant, 3 customer cards, 0 new leads.
