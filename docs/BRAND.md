# صِلة | Silah — هوية البراند (النسخة المعتمدة)

> Final brand identity provided by the owner on 2026-12-05. The product is Arabic-first (RTL), with English as a second language.

## 1. الاسم والهوية الأساسية
- **الاسم:** صِلة | Silah
- **النطاق:** silah.sa (مع إعادة توجيه sila.sa وأي صيغ شائعة)، والحسابات @silah_sa
- **الجوهر:** ربط التاجر بعميله داخل محفظة الجوال بسلاسة، وتحويل كل زيارة إلى خطوة نحو العلاقة الدائمة.
- **الرؤية:** أن تكون صِلة الخيار الأول للمشاريع التجارية في المنطقة لإدارة الولاء والتواصل الذكي مع العملاء دون تعقيد.
- **الرسالة:** تمكين أصحاب المشاريع من إطلاق بطاقات ولاء رقمية داخل Apple Wallet و Google Wallet تعمل بكفاءة عالية عند الكاشير وتحافظ على تواصل ذكي مع العملاء دون إرهاقهم أو إرباك الهوامش الربحية.
- **عرض القيمة (UVP):** بطاقات ولاء رقمية فورية في Apple Wallet و Google Wallet بدون تطبيقات إضافية، مع مسح سريع عند الكاشير وتنبيهات ذكية مصممة لحماية هامش الربح وزيادة تكرار الزيارة.

## 2. الهوية اللفظية
- **الشعار اللفظي:** صِلة — ولاء يقرّبك من عميلك.
- **رسائل داعمة:**
  - بطاقة ولاء داخل محفظة جواله.. بلا كروت ورقية ولا تطبيقات زائدة.
  - مسح سريع وقت الدفع، وتنبيهات ذكية تحافظ على ربحك وتزيد زياراته.
  - اجعل متجرك حاضراً في لحظة القرار، لا بالصدفة.
- **نبرة الصوت:** واضحة وعملية، متزنة وواقعية (بلا وعود مبالغ فيها)، ودودة ومحترفة.

## 3. الشرائح المستهدفة
- **المقاهي والمطاعم السريعة:** أختام ونقاط سريعة، إضافة البطاقة بمسح QR، تسجيل الزيارة في ثوانٍ عبر جوال الكاشير أو POS، مكافآت تراعي الهامش (نقاط مضاعفة في أوقات الهدوء، أصناف مختارة).
- **المتاجر والخدمات والعيادات والصالونات:** رصيد كاش باك وعضويات، تنبيهات مواعيد وعروض مستهدفة.

## 4. آلية التشغيل
1. **إعداد البطاقة:** التاجر يصمم البطاقة ويحدد شروط المكافأة والتنبيهات من لوحة التحكم خلال دقائق.
2. **حفظها في المحفظة:** العميل يمسح QR فتُضاف البطاقة إلى Apple Wallet أو Google Wallet.
3. **التشغيل اليومي:** الموظف يمسح البطاقة عبر تطبيق المسح أو نظام الكاشير، مع تنبيهات تذكيرية أو جغرافية مجدولة دون إزعاج.

## 5. الهوية البصرية — الإصدار الثاني «حلقة الوصل» (معتمد 2026-12-06)
اختارها المالك من ثلاثة اتجاهات (لوحة التصميم: https://claude.ai/artifact/123qoTagaqiS6Gr3eNwXsR). النسخة السابقة (ص كهرماني على كحلي) في `_backup-before-rebrand-*`.

| العنصر | القيمة |
| --- | --- |
| الشعار | بطاقتان بزوايا ناعمة متشابكتان كحلقة سلسلة: الذهبية للتاجر والنعناعية للعميل. داخل مربع تركوازي في الأيقونات، ووحده (بدون مربع) على الخلفيات الداكنة. الرسم في `app/src/components/Brand.tsx` و `app/public/icon.svg` |
| الكتابة | «صِلة» بخط Readex Pro عريض بجانب الرمز؛ بالإنجليزي «Silah» |
| أزرق الخليج (أساسي) | `#0E3B43` — الرأس، الأزرار الرئيسية، بطاقة Wallet الافتراضية |
| ذهبي التمر (تمييز) | `#D9A441` — زر الدعوة، الأختام، التنبيهات (نص تركوازي فوقه) |
| أخضر البحر (ثانوي) | `#1F7A74` — الرسوم البيانية، شريط البطاقة |
| نعناعي | `#8FD3C8` — الحلقة الثانية في الشعار فقط |
| رملي فاتح (خلفية) | `#F7F3EA` لصفحة الهبوط وصفحات العميل؛ لوحة التحكم `#F2F6F5` |
| النص | `#13252A`، الثانوي `#4D5F62` |
| الخط | Readex Pro للعربي والإنجليزي (OFL-1.1) |

Design tokens for code (the Tailwind names `navy` / `amber` are kept and now hold teal / gold; the `amber-50…900` scale is re-tuned to gold):
```css
--silah-navy: #0E3B43;   /* teal */
--silah-navy2: #145059;
--silah-amber: #D9A441;  /* gold */
--silah-sea: #1F7A74;
--silah-mint: #8FD3C8;
--silah-white: #FFFFFF;
--silah-surface: #F7F3EA;
--silah-text: #13252A;
--font-ar / --font-en: "Readex Pro" (next/font/google; pass images use app/assets/fonts/readex-pro/*.ttf)
```

### 5.1 ثيم التطبيق (لوحة التحكم، تسجيل الدخول)
The dashboard and auth screens are scoped with the `.hc` class (`app/src/app/globals.css`); layout, sizes and 4px corners follow the reference app, colours are the Silah brand.

| Element | Value |
| --- | --- |
| Header | teal `#0E3B43`, 64px; logo = bare interlocked links + "صِلة" in white |
| Sub-bar | `#145059`, 64px; pills 40px, radius 4px |
| Icon rail | 56px, `#EAF1F0`; active item teal with gold icon |
| Canvas / cards | `#F2F6F5` page, white cards, radius 4px, border `#D3DDDC`, shadow `0 4px 20px rgba(14,59,67,.05)` |
| Text | body `#13252A`, muted `#4D5F62` |
| Buttons | primary teal / white; gold CTA (`btn-am`) teal text; secondary `#E1EBE9` |
| Trial pill, badges, floaters | gold `#D9A441` with teal text |
| Fonts | Readex Pro everywhere (`.en` / `.kv` use the same family) |

### 5.1b قواعد التصميم (المالك، 2026-12-14، الجولة 22)
Applied once in `app/src/app/globals.css` (and `src/lib/easeGradient.ts`), checked by `tests/e2e/design-rules.spec.ts` and ESLint.

| Rule | How |
| --- | --- |
| Every neutral on the brand hue | Tailwind `slate-50…950` re-tinted to the teal's hue (189°) with the **same luminance** as the stock steps, so every contrast ratio is unchanged (slate-500 on white 4.75:1). `gray`/`zinc`/`neutral`/`stone` are blocked by ESLint. Named shades instead of hand-written hex: `sand #F7F3EA`, `sand-50 #FBF8F2`, `mint-50 #EEF6F3`, `navy-950 #061A1D`. Exceptions: the landing illustrations (art), device chrome in phone mock-ups, third-party brand colours (Google Wallet blue) |
| Shadows take the colour they sit on | `--shadow-sm…2xl` use `--shadow-color` (teal); the landing page mixes in the current section colour, a join page the card colour |
| Eased gradients | `easeGradient()` (8 stops on an ease-in-out curve, mixed in oklch) for card strips, the teal phone panel (`TEAL_PANEL`), the hero wallet cards; `.mask-fade-b` and `.scrim-strip` use the 13-stop "scrim" curve. Blurred decorative glows are left as they are |
| Focus ring always visible | one unlayered `:focus-visible` rule: 2px outline, navy on light, gold on dark (`--focus-ring`); text fields keep their own ring (`.inp`, navy at 45%) |
| Button text never wraps | `.btn`, `.chip`, `.bd`, `.lp-btn` are `nowrap`; rows of buttons wrap instead |
| No sideways scroll, `svh` not `vh` | `min-h-svh`, `*-[…svh]` / `dvh`; ESLint blocks `vh` and `*-screen` |
| No thin small text | no weight under 400 below 16px (checked by the test) |
| Urgency in words | required fields say «(إلزامي)» to screen readers, change pills say «ارتفاع/انخفاض», the trial pill says «تنتهي تجربتك بعد …: اشترك الآن» in its last 3 days |
| Slashed zero | `.zero` (card serials): Roboto Mono, whose zero is slashed (Readex Pro has none) |
| Fade overlapping things as one group | the hero wallet's fictional cards fade as one `.wl-stack` |
| Nothing starts hidden | reveal-on-scroll is a 24px slide only; no block waits at opacity 0 (iOS full-page captures and swipe rows showed blanks, 2026-12-14). No `content-visibility` and no CSS masks on scaled demos (iOS painted them blank / black) |
| Highlights / hanging quotes | `.hl` (padding past the word, cloned on every line) and `.quote` (hanging «) — customer comments are shown as quotes |
| Motion ≥ 24 fps | `app/scripts/fps-check.mjs`: CPU slowed 4×, 95% of frames ≤ 41.7 ms (2026-12-14: p95 13.8–17 ms) |

### 5.2 الأصول
`app/public/icon.svg`, `icon-192/512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `splash/*.png`, `app/src/app/{favicon.ico,apple-icon.png,opengraph-image.png}` — regenerated by `assets.js` (project files `highlightcards-clone/brand-v2/app-assets/`).

## 6. نصوص صفحة الهبوط
- **العنوان الرئيسي:** بطاقة ولاء لمتجرك داخل محفظة عميلك — بدون تطبيقات.
- **العنوان الفرعي:** أنشئ بطاقة رقمية لـ Apple Wallet و Google Wallet في دقائق، وامسحها بسرعة عند الكاشير، وابقَ على تواصل ذكي مع عملائك يحمي هوامش ربحك ويزيد تكرار الزيارة.
- **زر الدعوة:** ابدأ الآن
