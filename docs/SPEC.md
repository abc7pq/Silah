# SPEC: Silah build checklist

The single checklist for the Silah build. Sources are briefs 1–4 (from the project coordinator), `reference/app-tour/notes.md`, `LANDING-SPEC.md` (v1 + v2), `FEATURES.md`, `SCREENS.md` and `GAPS.md`.
Legend: `[x]` done and verified in the browser · `[~]` stubbed or partial, with the reason · `[ ]` not done.
App: `app/` · Run: http://localhost:3000 · Demo logins are in `app/README.md`.

## 0. Stack and ground rules
- [x] Next.js 16 App Router + TypeScript + Tailwind v4, Prisma 6 + SQLite, npm, app in `app/`
- [x] Email + password auth (HMAC-signed cookie, bcrypt); separate scanner session
- [x] `qrcode` (server-side QR), `html5-qrcode` (scanner camera: QR, PDF417, Code128)
- [x] Brand: Silah name and logo per `BRAND.md` («حلقة الوصل», 2026-12-06: Gulf teal #0E3B43, date gold #D9A441, sea green #1F7A74, Readex Pro), `dir=rtl lang=ar`, our own Arabic copy
- [x] Dashboard theme `.hc` follows the reference layout in Silah colours (BRAND.md 5.1, owner's decision)
- [x] No reference logos, images or text; no real third-party brand logos (wallet buttons are neutral text buttons)
- [x] Existing files in the folder kept; no git until 2026-12-06 evening, then pushed to https://github.com/abc7pq/Silah (public, branch `main`; secrets, databases, build output and the third-party reference screenshots stay out via `.gitignore`)
- [x] Email / SMS / HTTP / Meta sends are **log-only** (`OutboxLog` + server console, `src/lib/outbox.ts`). Choice: a visible audit trail instead of a mock provider. Push is **really delivered** (Web Push / VAPID, `src/lib/webpush.ts`, round 2) and logged with its outcome.
- [x] Background scheduler (`src/instrumentation.ts` → `src/lib/scheduler.ts`, every 60 s, round 2): due jobs, parked automation waits, push rules, scheduled pushes, promotion pushes, birthday / scheduled triggers. `SCHEDULER_DISABLED=1` turns it off; it never starts inside `next build`.
- [x] Public password endpoints (owner login, scanner login, kiosk exit, sign-up, landing leads) are rate limited (`src/lib/rateLimit.ts`; the client address is read from the right end of `x-forwarded-for`, `TRUSTED_PROXY_HOPS`, round 6); `AUTH_SECRET` is required in production and session cookies are `secure` there.
- [x] No real payments: manual subscriptions (round 13): trial → «اطلب الاشتراك» → owner activates (code or `/admin`); 3 grace days, then the account locks
- [x] `npm run build` passes (see §12)

## 1. Landing page (LANDING-SPEC v1 + v2 + v3)
- [x] One plan in `src/config/plans.ts` since round 20 (owner 2026-12-13): «الباقة الكاملة», every feature, no limits shown (a fair-use ceiling of 1000 cards / scanner logins / locations), SAR 69.99 a month or 499.99 a year, final price; 14-day trial with everything. Before round 20: Start / Grow / Business (59 / 119 / 229)
- [x] 11 sections since round 21 (was 14), each with its own body-background colour in sequence; the page is about half as long (phone 9,362 px, was 18,192)
- [x] Hero with iPhone mockup + device tabs; scroll-linked wallet stack of **fictional** cards
- [x] Card-type showcase (8 types) with "جرّبها" links to live demo cards (`/join/demo-<type>`); a swipeable row on phones, 4 columns on wide screens (round 21)
- [x] Reveal-on-scroll effects; `prefers-reduced-motion` respected
- [x] Lead modal → `Lead` table (`/api/leads`), opened from the promo bar, the trust lines under the price and «اترك رقمك ونتصل بك»; the sticky mobile lead bar was removed in round 21 (it covered content)
- [x] Our own photo-style SVG scenes in `public/samples/` (spa, coffee, barber, flowers, restaurant, gym, beauty, bakery) + 110 template strips `tpl-*`
- [x] Footer legal pages `/privacy`, `/terms`, `/data-protection` (marked as a draft for legal review)
- [~] "شاهد فيديو" is a slideshow; there is no video asset
- [x] ~~The trust band~~ removed in round 21; three true trust lines sit under the price card instead («فريق سعودي…»). Real customer logos are the owner's call
- [x] Tools and steps show their text without a «+» (round 21); no city is named on the page; `Organization` + `FAQPage` structured data
- [x] Payment-method badges were removed from the landing page (round 6, L9)

## 2. Sign-up, login, onboarding, shell
- [x] `/signup`, `/login`, logout; sessions; redirect to /login when signed out
- [x] Passwords and account e-mails are Latin only (2026-12-20, owner): printable ASCII, no edge spaces; live hint while typing on sign-up / reset / staff forms, the same sentence from every route and server action (`src/lib/latin.ts`); login does not re-validate
- [x] Round 18: e-mail confirmation link at sign-up (`/verify-email`), password reset by e-mail, staff invite e-mail, dashboard strip with resend, a card's first activation waits for the confirmation; all only while `SENDGRID_API_KEY` is set (log-only otherwise). /admin can confirm an e-mail by hand
- [x] Round 19: optional two-step sign-in for the business owner on «الإعدادات الشخصية › الأمان»: authenticator app (QR) or SMS code to the confirmed Saudi mobile (Twilio Verify, only while configured), 10 one-time backup codes, «تذكّر هذا الجهاز 30 يومًا», phone confirmation by SMS; the scanner's owner login needs the dashboard session when 2FA is on; a reset link no longer signs a 2FA account in; /admin shows phone confirmation and 2FA and can turn 2FA off. Staff logins unchanged
- [x] Onboarding modal: company name, business type, map with address search (OSM/Leaflet, Nominatim on demand), draggable marker, Skip / Next → creates the first location. Round 22: it asks only what sign-up did not (the name never again; the type only if none), and becomes «أين يقع نشاطك؟»
- [x] Round 22: phone bottom bar = الرئيسية، البطاقات، **الماسح** (raised, gold)، العملاء، الرسائل، **المزيد** (المواقع، الموظفون، الإعدادات); desktop rail unchanged. Design rules for the whole site (BRAND.md §5.1b): brand-hue greys, tinted shadows, eased gradients, a visible focus ring, no wrapped buttons, svh, no sideways scroll; `tests/e2e/design-rules.spec.ts`
- [x] Header: greeting + account menu, "البطاقة الحالية" switcher (cookie; dashboard stats filter by it), bell popover with recent events, info menu, language (English marked "قريباً"), avatar
- [x] RTL icon rail + section sub-bar; floating "جولة" (5-step guided tour) + FAQ help panel
- [~] Live chat: the panel says live chat is not available yet (needs a support backend)

## 3. Dashboard home
- [x] Round 22: until 10 visits in 28 days the home is short: «ابدأ هنا» + one box (share the card, «اعرض التقارير الآن» → `?full=1`); no period chips, weekly summary, hero or tiles; «المالية» and «الزيارات» folded
- [x] Sticky period chips: today, 7 days, 4 weeks, 6 months, 12 months, month to date, custom range
- [x] Hero: revenue / visits toggle; gross, loyalty and referral revenue; hourly, daily or monthly SVG line chart with tooltip; new visits, repeat visits, referrals
- [x] KPI row: gross revenue, loyalty revenue, CLV, ROI "1 ر.س ← X ر.س", each with a % change vs the previous period ("جديد" when the previous period is 0)
- [x] Collapsible sections: Finance, Visits, Performance, Program members (age × gender, gender donut, top 5), Reputation, RFM, Points, Referral, Real-time timeline
- [x] Round 39: «شرائح العملاء» counts people (visits summed over all their cards, last visit the latest), like the customers list and the profile; only customers holding a live card are counted, like «إجمالي العملاء»
- [x] Round 40: the weekly «على بُعد ختم أو ختمين» insight is computed per stamp card with that card's goal; the manual stamp adjust on a customer earns rewards exactly like the scanner (milestones, «صرف تلقائي»)
- [x] Round 41: «استعادة البطاقة» on the customer profile brings back a card the customer removed (the merchant checks the person, then sends the card link); a single issue of a removed card points there, and the bulk issue and the import count removed cards apart; the customers list pages in SQL; age groups use the Riyadh calendar with month and day and read the birthday entered in the dashboard; `{customerFirstName}` keeps «عبد الله» / «أبو بكر» whole and says «عميلنا» for a customer without a name
- [x] Arabic empty states ("لا توجد بيانات كافية بعد") + Suspense skeletons; no NaN/undefined
- Formulas: loyalty revenue = purchases on repeat visits; referral revenue = purchases from referred cards; investment = plan price × period; ROI = (repeat + referral revenue) ÷ investment

## 4. Cards: list, templates, builder
- [x] Cards list: status, duplicate, pause/activate, delete, edit, poster, kit
- [x] Round 40: a stamp card has ONE reward name (the former tiers with a kind and a value were never granted); the consent box is always shown and recorded (its texts stay editable); happy hours may cross midnight (22:00–01:00 belongs to the day it started); the builder's «المواقع» chips reach the passes; a fixed expiry date change moves the holders who carry the old date (to the new date, or to no expiry); a prepaid pack cannot shrink below a holder's used visits; the dashboard issue refuses a passed fixed date
- [x] Round 41: the builder warns (without blocking) when the text colour reads below 4.5:1 on the card or strip background and offers a readable colour; errors are tied to their fields and focus moves to the first one; stamp life ends at the end of the Riyadh day the card prints; the Ramadan preset ends the day before 1 Shawwal
- [x] Templates gallery `/dashboard/cards/templates`: "إنشاء بطاقة" tile (قالب / من البداية), **118** industry templates (52 general + 66 Saudi industries, `src/config/{templates,industries-sa}.ts`) in 8 category chips plus «الكل», phone previews; opening one prefills the builder.
- [x] Builder in 4 steps (round 22: type → design → information → settings; a template and an existing card open on design; settings show the basics, the rest folded under «إعدادات متقدمة» and opened by an error); card name required; stepper with green, amber and red states; help modal; QR icon
- [x] Draft on first "متابعة" → `/dashboard/cards/{id}/edit?step=…` (survives reload); debounced autosave with "تم الحفظ"; inline red errors + orange toast; `validateConfig()`
- [x] Step 1: 8 types with badges (ولاء أعلى / لجذب عملاء جدد)
- [x] Step 2 settings, all from notes.md:
  - barcode PDF417 / QR / none
  - earn mode: manual / spend / visit, with once-per-day; happy hours may cross midnight (round 40: the window belongs to the weekday it started on)
  - reward tiers: amount off / % off / custom
  - happy hours: multiplier, time window, weekdays
  - promotion modal (Setup / Preview: name, merchant-only description, dates, start and end push; round 17 removed the image, custom fields and usage limits, which customers never saw and nothing enforced)
  - expiration: unlimited / fixed date / term after issue
  - stamp life
  - locations
  - language, date format, separators
  - purchase-required and comment-required at the scanner
  - issuing-form table with 10 field types, required / unique, phone locked; the consent texts are editable but the box itself is always shown (round 40)
  - UTM links (welcome stamps, expiry override, copy link)
  - phone country; privacy consent text + full text
  - Google Wallet and PWA button toggles
  - limits: issue limit, daily accrual limit, stamps on issue (birthday stamps removed in round 17: never granted)
  - analytics IDs (GA4 / GTM / Meta Pixel / TikTok Pixel: loaded on the issue and card pages only after the visitor's consent, round 6)
- [x] Step 3 design: 1–30 stamp circles; searchable library of 56 SVG icons or PNG upload (≥200×200, ≤3 MB, downscaled); logo / icon / strip uploads; 7 colours with swatch + hex + palettes; on-card labels; issuing-form logo / background toggles
- [x] Previews: Apple storeCard, Google-style card, notification bubble; real scannable QR
- [x] Step 4 information:
  - description, how to earn, company, reward details
  - stamp message must contain `{#}`; reward message
  - multi-rewards "3,5,7"; auto-redeem
  - referral (trigger, 0–10 pills)
  - links rows, buttons-under-card, feedback links, post-install redirect
  - numbered terms + T&C link; issuer details
  - emoji picker
- [x] Finish: toast "تم تحديث البطاقة" + preview modal with big QR to `/c/{slug}?utm_source=qr`, short link + copy, PDF poster (A4 print page), marketing kit (`/kit`: QR PNG/SVG, story, post, sticker, captions), activate, close
- [x] Activation refuses only on a locked account (or past the fair-use ceiling); up to 10 test cards before activation, with an explicit message
- [x] `applyScan()` enforces daily limit, purchase / comment required, happy hours, spend / visit modes, multi-rewards, auto-redeem; `initialState()` handles stamps on issue + UTM override
- [x] PDF417 / Code128 are real, scannable barcodes (bwip-js, loaded on demand; round 2); QR is the default
- [x] Stamp life, number / date formats and promotion start/end pushes are enforced (rounds 2–3; the scheduler queues the promotion pushes). Round 34: a push saved without a time goes out at 09:00 of the first day / 17:00 of the last (Riyadh), shown in the builder summary; deleting a promotion or its card deletes the promotion's pending push jobs (a card delete deletes its promotions outright); a job for a vanished promotion ends «تم», not «فشل»
- [x] Send-time guards (round 34, `src/lib/sendGuard.ts`): every customer push (scheduled message, promotion push, rule send, the profile's send form) is checked again at send time: consent, the customer card still held, the programme live. A **paused** card makes the send wait up to 48 h after its time (scheduled messages keep their time and are re-checked every tick; jobs re-check every 15 min, «ينتظر إعادة تفعيلها»), then it ends as a visible **«لم تُرسل»** (status `skipped` on `PushMessage` and `ScheduledJob`, grey) in the push history, the customer profile and «المهام المجدولة»; a withdrawn consent, a removed card, a test card or a deleted card end it «لم تُرسل» at once, with no `OutboxLog` row. A customer's push goes to their first still-held card with push on. Deleting a card strips the customer name from its holders' log rows («name · serial» → «serial»). Segment date filters read a bare date as a Riyadh day; 29/02 birthdays are celebrated on 28/02 in a common year
- [x] Analytics IDs are live on the customer pages behind a consent banner (round 6): well-formed ids only, nothing loads before «موافق», «رفض» remembered per merchant on the device, one sign-up conversion per new card; the free-form custom script is never injected
- [~] Stored but not yet enforced: the install-via-shared-link toggle
- [x] Cards → promotions table (created from a card's settings since the 2026-12-12 review; the quick form made promotions with no card and no pushes). Cards → settings (birthday-bonus rule): removed in round 16

## 5. Customer side
- [x] Short link `/c/{slug}` → `/join/{slug}?utm_source=qr` (the old `/p/{id}` redirect was removed in round 31: it exposed the serial)
- [x] Round 40: inside an in-app browser (Instagram, Snapchat, TikTok, Facebook, X, an Android WebView) the join issues the web card and shows how to open the link in Safari / Chrome for the wallet; the join button stays disabled until the page is hydrated and the request times out after 20 s with a retry sentence; the pass back and Google «Member ID» show the scan code under the barcode, never the serial; the «آخر تحديث» note measures age on the phone's own clock; a phone-typed join for a profile whose first card is still being created never overwrites it or receives another device's serial
- [x] Round 41: the join button keeps the merchant's colour, darkened until white text reads at 4.5:1; web-card labels use a computed muted colour (4.6:1), not opacity; an English card shows English labels and «No expiry» with `lang="en"`; Google's «del» callback makes the card a web card again (the notification bar comes back); a repeated identical message still raises the Apple lock-screen note; a Code 128 pass carries a QR fallback for Apple Watch
- [x] Issue page `/join/{slug}`:
  - card-colour background, description title, strip with stamps; the consent box is always required (round 40), with the fixed offers line under it
  - form fields from the builder; phone country picker; dd/mm/yyyy segmented date of birth; amber border on filled fields
  - device-specific primary button (Apple / Google / home screen)
  - terms checkbox auto-checked on tap; since 2026-12-20 (owner) no separate marketing box: a fixed line under the consent says the offers are included and can be stopped from the card page; the join sets `Customer.marketing = true` and records a granted marketing consent (a customer who opted out themself stays off on a re-join)
  - footer: copy link + info / privacy / terms modals
- [x] Explicit Arabic messages for: test mode ("X of 10"), test limit reached, max cards reached, paused card; the pass back, the details page and Google's «Member ID» show «رقم البطاقة» = the scan code under the barcode (round 40), the serial stays the bearer key in the URL only
- [x] UTM stored as `source|medium|campaign`; device stored; phone unique per card (a returning phone gets its existing card back on the device that holds it; from any other device, or for another card of the same merchant, the link goes to the phone by SMS and the stored profile is neither shown nor changed — round 6); referral `?ref={refCode}` → `referredById` (+ bonus when the trigger is card issue; the serial never appears in share links since round 6)
- [x] Push opt-in (round 17: no separate page; the join tap asks the browser, `/app/{serial}/push` redirects to the card, the card keeps «تفعيل الإشعارات»; `Notification.requestPermission`; real Web Push welcome notification; only browser push-service endpoints are stored, five devices per card)
- [x] PWA card `/app/{serial}`: dark page, enable-notifications bar, wallet-style card with QR + serial `NNNNNN-NNN-NNN`, details button, star feedback, live refresh (8 s), install bottom sheet (`beforeinstallprompt`) + install guide with SVG steps; per-card manifest
- [x] Details `/app/{serial}/details`:
  - mini card, description, "آخر تحديث منذ …" (proper Arabic)
  - share card (`/join/{slug}?ref=`)
  - expiry, stamps, rewards, unused rewards, how to earn, terms, own fields, serial
  - "صُنعت هذه البطاقة بواسطة صِلة"
  - remove card (with confirm, restorable), add to home screen
- [x] Apple Wallet and Google Wallet passes are real (round 4): signed `.pkpass` + Wallet web service + APNs updates; Google Wallet API class/object + signed save links + Google's signed save/delete callback; server-rendered pass images; `tests/e2e/wallet.spec.ts`. They switch on with the merchant's own credentials (`app/docs/WALLETS.md`, dashboard › المحافظ الرقمية); until then the buttons install the web card and say so.
- [x] Real web push delivery (VAPID keys in `.env.local`, `public/sw.js`, one subscription per browser; 404/410 from the push service removes the subscription).
- [x] Wallet state (round 35, review 2 M4/L9/M5/M3/M19/L36): the card page, details, wallet buttons and the customer profile read where a card is from evidence (`walletState`: registered Apple devices, a confirmed Google save, the web-card word); `installedVia` is repaired when the last iPhone unregisters, an APNs token dies or Google reports a delete, so «في Apple Wallet ✓» and the notification bar follow reality; a later Apple registration no longer freezes a saved Google pass; «إزالة البطاقة» keeps the Apple registrations (the void reaches the phone, a restore from the same phone reaches the pass); a membership awaiting activation is a live pass saying «بانتظار التفعيل»; a deleted card's Google object is voided through a retried `google_void` job (synchronously on a merchant delete); the privacy policy discloses the 30-day voided Apple pass (policy version 2026-12-20) Opt-outs and denied permissions are recorded.

## 6. Scanner `/scanner`
- [x] Manager login (`Manager`) or owner login; PWA manifest
- [x] Top bar (camera / logo / menu); menu: home, kiosk, settings, logout
- [x] Home: logged-in-as, hint, big "مسح" tile (camera QR / PDF417 / Code128), "البحث عن عميل", today's scans / rewards
- [x] Search dialog with live results by card number (the scan code, full or prefix; a legacy 12-digit serial still matches), phone, name, email; every staff hint says «رقم البطاقة» (round 40)
- [x] Full card screen: header in card colours, Add | Redeem, big stepper, type-specific action labels, purchase + comment with inline validation (`scanRequirements`), customer info + card info sections
- [x] Explicit banners instead of silently disabled buttons (inactive, paused, removed, expired, used coupon, not enough stamps or points)
- [x] Result screen with the change + new balance; settings for vibration, beep, show result, copy serial (localStorage)
- [x] Kiosk mode: repeat delay (default 10 s), per-card auto-accrue, survives reload only while the server session is a kiosk (round 36), typed entry = the scan code under the barcode or the legacy serial, customer-worded block messages, exit by long-press + password (owner-password tries counted apart from /login)
- [x] Transactions record device (scanner / kiosk), comment, balance after, last reward / redeem dates; referral bonus paid on the first visit
- [x] Round 39: «زيارة واحدة في اليوم» limits the step that is the visit: the add on every type, the **spend** on a gift card (a top-up is never limited; the refusal says «يمكن الخصم من الرصيد مجددًا بعد منتصف الليل…، والشحن متاح الآن»); the kiosk refuses to start while offline operations are pending («أرسل العمليات المعلّقة أولا»)
- [x] Round 40: a cashback / gift spend without an amount is refused by the server (never 1 SAR by default); a discount card grants nothing below its lowest tier spend; a prepaid pack renewal («تجديد الباقة») starts the visits again and, with a day-based validity, gives the pack its days again from now (or from its current end), also when it had expired; the kiosk replays a lost add with the same request id (never twice); the copy option copies the raw scan code; every «الرقم التسلسلي» label became «رقم البطاقة»
- [x] Round 41: money fields read a comma before one or two final digits as the decimal mark («12,5» = 12.5), before three digits as thousands, and refuse anything ambiguous; the amount field shows what will be sent («سيُسجَّل / سيُخصم / سيُشحن 12.50 ر.س»); the name search folds أ/إ/آ/ا, ة/ه, ى/ي and tatweel and returns the 10 most recently visited matching cards; a membership awaiting activation shows «بانتظار التفعيل», never the join date as its expiry; a kiosk shows no «آخر العمليات»

## 7. Customers
- [x] Sub-tabs Customers | Feedbacks; filtered CSV export; CSV import (mapping, preview, dedupe on phone, optional card issue, summary); add-customer modal
- [x] KPI tiles: total, installed, transactions, rating
- [x] Chip bar: My filters, My segments, Health, Loyalty, RFM, Communication, (+); coloured pills with live counts; URL-driven so filters survive reload
- [x] (+) drawer with 22 filters + RFM, live match count, save as filter or segment (`SavedFilter`)
- [x] Table: checkbox + select all, avatar, created, birthday, masked phone, stars, UTM / device / install / card chips, RFM pill, custom fields, details; bulk delete / issue cards; column settings (localStorage); pager 10/20/50/100; empty state
- [x] Profile tabs: الملف (all stat tiles, ± manual adjust with comment, install + referral links, transactions table), إرسال إشعار (real push to that customer; needs their marketing consent since the 2026-12-12 review), المعلومات (edit / delete), التقييمات
- [ ] Settings → RFM editor: hidden since 2026-12-20 (owner); the 9 segments keep their default bands everywhere (`lib/rfm.ts`), `/dashboard/settings/rfm` redirects to the settings page

## 8. Messages
- [x] Sub-tabs: إرسال إشعار | أتمتة الإشعارات | إشعارات مخصصة; live lock-screen preview pane (round 16 removed البريد الوارد and الحملات)
- [x] Send push: card, all customers or a segment rule builder with a live "سيستلم N عميل" count, schedule, placeholders, inactive-card alert, history (real Web Push and wallet messages; one send-log row per recipient)
- [x] Push automation per card: "تعطيل الكل"; feedback request (1 h), next-visit reminder (28 d), birthday (2 d, warns when there is no date-of-birth field), referral reminder, 9 RFM blocks; our own Arabic defaults
- [x] Custom auto-push: 13 triggers, number + unit + before/after, thresholds, segment, cards multiselect, saved list
- [x] "تشغيل الآن (اختبار)" evaluator (`src/lib/pushRules.ts`) + send-log panel
- [removed, round 16] Mailings (SMS / e-mail campaigns with a fake test provider) and the inbox (nothing could arrive): both only pretended to send
- [x] RFM "segment change" (round 33): per customer (visits summed over cards), stateless. A band entered by a visit fires once, at the visit that moved the customer into it (walked in order, so a later visit in the same band does not erase it), on the card of that visit; a band entered by time passing fires at last visit + its first day, on the card of the last visit; «مبتدئ» fires once, at the issue of the customer's first card (a return to that band is not a second welcome). Thresholds (round 33): «بلوغ عدد من الأختام» once per lap (the completing stamp counts as the card's count); «صرف عدد من المكافآت» by ordinal; «بلوغ عدد من المكافآت» = rewards earned so far. Referral payouts count for thresholds, never as visits. The "status upgrade" trigger was removed in round 17 (membership has one level)

## 9. Automations

**Round 16: the editor, its list, its API and the default «توصيل البطاقة» flow were removed** (every merchant-visible part was log-only e-mail / SMS or a trigger that never fired). The engine (`src/lib/automations.ts`, `lib/events.ts`, scheduler steps b and f) was deleted in round 17C and its tables in round 20. The list below is **history**, not current features; the automatic pushes live in `src/lib/pushRules.ts` (§8).

- [x] List: create (name or import JSON), status pills, edit / run / duplicate / share / delete, search, pager
- [x] React Flow editor: dotted canvas, zoom, minimap, name, undo/redo, autosave, run, history panel, red "configure" banner
- [x] 20 triggers (incl. inbound webhook URL `/api/automations/hook/{id}?token=…`, token checked server-side), 10 actions (wait, condition yes/no, email, SMS, push, accrue, redeem, HTTP, Meta, change expiry)
- [x] Step nodes: icon, summary, enable toggle, ⋮ menu (edit / add after / delete), "حقول مطلوبة" warning; placeholders `{customerFirstName} {brandName} {templateName} {issueCardLink}` with unknown ones flagged
- [x] Default "توصيل البطاقة" flow with our own Arabic copy, created on signup and in the seed (+ birthday gift, 30-day win-back)
- [x] Live triggers wired: customer created, card issued, card installed, card scanned, coupon redeemed, review left, card deleted (`src/lib/events.ts`)
- [x] Waits really park the run (`waiting` + `resumeAt`, parallel paths each keep their own time) and the scheduler resumes them; scheduled / birthday triggers run once per customer per Riyadh day. Test runs fast-forward waits unless «انتظار حقيقي» is chosen; «تقديم الوقت ⏩» exists per run and for all

## 10. Locations, managers, settings
- [x] Locations: geo-push badge, no quota (a pass carries the first 10, the wallets' limit), add form (active, name, address search, lat/lng, Leaflet map with draggable pin + radius 50–1000 m, card chips, message), edit / delete / toggle, lock-screen preview "على iPhone فقط"
- [x] Geo-push on iPhone through the Apple pass (`locations` + `relevantText` from the card's assigned locations); not available on Google Wallet or the web card
- [x] Managers: scanner-app link, CSV report, add / edit modal (phone, password eye, repeat, location, notes, log-only access email), status toggle, delete, search, sort, pager
- [x] Settings: subscription (status, the one plan with a monthly / yearly switch, subscribe request for a month or a year, activation code), personal (with «اطلب حذف حسابي» since round 20; the owner deletes from `/admin`), wallets (the RFM editor was hidden on 2026-12-20, §7). Round 16 removed integrations (API key with no API), services (test connect), webhooks (events never sent) and notifications (nothing read them), plus the ignored personal fields (country, language, time zone, currency, date format)
- [x] Payments: none online by design; manual activation by the owner (round 13). Round 20 removed every «قريبًا» (API, English, avatar upload, self-delete: now a real request)
- [removed, round 20] Public REST API: never built; the «قريبًا» promise and `Merchant.apiKey` are gone

## 11. Seed data
- [x] Demo merchant + scanner manager (logins in `app/README.md`), active stamp card `alrukn-stamps`, inactive cashback card `alrukn-cashback`
- [x] Area seeds (`prisma/seeds/*.ts`): about 55 customers across all RFM segments, 12 months of transactions, referrals, feedback, saved filters, push rules / history (the seeds still create campaigns, inbox messages and automations that no screen shows since round 16), 2 locations, 2 managers, a promotion
- [x] Showcase merchant with 8 active demo cards `demo-<type>` for the landing

## 12. Verification
- [x] `npx tsc --noEmit` clean
- [x] Smoke run over 54 routes (round 6; landing, auth, every dashboard page, builder steps, poster, kit, customer profile tabs, automation editor (removed in round 16), `/join`, `/app`, details, push, redirects, scanner): all HTTP 200, **0 console errors**, no undefined/NaN text
- [x] End-to-end: signup → template card → activate → issue → scanner adds stamps → card updates live → dashboard counts (round 16: no default automation any more)
- [x] Playwright screenshots in `compare/silah/` (named like `reference/screens/*.jpg`, plus `x-*`, `m-*`, `landing-*`); `COMPARISON.md` + `compare/index.html`
- [x] `npm run build`: every round ends with a passing side build (`NEXT_DIST_DIR=… SCHEDULER_DISABLED=1 npx next build`, see each `CHANGES-ROUND*.md`); note that a side build skips type checking (`ignoreBuildErrors` when `NEXT_DIST_DIR` is set), which is why `npx tsc --noEmit` is run separately

## Reference bugs avoided
- [x] No "undefined ago": Arabic relative time helpers everywhere
- [x] Placeholders are hints only; templates leave unknown keys visible and editors flag them
- [x] No silently disabled buttons: scanner, send push, mailings, activation and locations all state the reason in Arabic
