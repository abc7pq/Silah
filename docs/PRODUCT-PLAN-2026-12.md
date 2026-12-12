# Silah product review and keep / simplify / remove plan (2026-12-12)

Status: the owner approved the direction and round 16 on 2026-12-12 (`docs/rounds/CHANGES-ROUND16.md`). **Later the
same day the owner narrowed what comes next: real e-mail sign-up, two-factor login and SMS through Twilio, and no other
new features.** §11 critiques the plan against that and gives the revised rounds; it replaces §7, §9 and §10 where they
differ.

## 0. The answer in one paragraph

Silah does not have too few features; it has **too many that pretend**. About a third of what a merchant can click is
either a screen that saves a setting nothing reads, or a "send" that only writes a log line. Those are what feel broken.
The core (card → join → wallet → scan → reward → push) works well and is better than most competitors at this price.

**Recommendation: be complete for one job, not wide.** Silah's job is "bring my customers back". Everything a café or
salon needs for that job should be in Silah, done properly, so they never need a second loyalty tool. Everything outside
that job (an e-mail marketing platform, a CRM inbox, a developer API) should go until it can be built for real. That is
how the products that won this market started (Square Loyalty, Stamp Me and Loopy all launched as a wallet stamp card),
and the one competitor that ships everything on every plan (Boomerangme) is the one reviewers call "complicated… so
many features".

So "a full app that gives you everything" and "it is too much" are both right: **full depth on the core, nothing fake
around it.**

## 1. How this review was done

- **Hands-on in the local app** (production database, throw-away merchant `review-2026-12-12@silah.test`, deleted
  afterwards, 0 test merchants left): sign-up, onboarding, templates, the 4-step card builder, draft and activation,
  the customer join page, the web card, the wallet buttons, the scanner search and «أضف ختمًا», and every settings,
  messages and automation page.
- **Code inventory** of every route, setting and sender (which features really deliver, which only log, which are
  mock).
- **Market research**: Loopy Loyalty, Stamp Me, Boomerangme, Square Loyalty, Kangaroo, PassKit, and in the Gulf Bonat,
  Foodics, Marn, Rewaa, Gameball; Saudi phone share, WhatsApp, SMS rules, PDPL.

## 2. What works well (keep, and make it the centre)

| Feature | Verdict |
| --- | --- |
| Sign-up and 14-day trial | Works. |
| Card builder (live phone preview, autosave, draft → activate) | Works; too many options (see §4). |
| Join page (form, consent, referral and UTM links) | Works. |
| Web card + Apple Wallet + Google Wallet buttons | Works (Apple live; Google waits for the Android test). |
| Scanner (search, camera, add, redeem, undo, offline queue, kiosk) | Works and is the strongest part of the app. |
| Push to customers (one-off, scheduled, preset rules) | Works; really delivered. |
| Customers list, profile, CSV import / export, segments | Works. |
| Dashboard stats, weekly summary | Works. |
| Locations with geo messages | Works on iPhone (Apple Wallet) only. |
| Staff with permissions and report | Works. |
| Reviews (customer rating → Google review link) | Works; valuable. |
| Poster and marketing kit | Works. |
| Manual subscriptions + owner admin `/admin` | Works. |

## 3. What is broken or fake (the "not working" feeling)

Ordered by how much it hurts a real merchant.

| # | Where | What the merchant sees | What really happens | Proposal |
| --- | --- | --- | --- | --- |
| B1 | «نسيت كلمة المرور» | "You'll get an e-mail in minutes" | Nothing is sent (log only) | **Fix**: connect an e-mail provider (Resend), or until then say "contact us" |
| B2 | Join page, phone already registered | "We sent your card link by SMS" | Nothing is sent | **Fix**: show "ask the cashier to find your card" + reopen by scanner search; SMS later |
| B3 | الرسائل › البريد الوارد (the first page under Messages) | An inbox | Nothing can ever arrive; replies are only logged | **Remove** |
| B4 | الرسائل › الحملات (SMS / e-mail campaigns) | Campaigns with SMS/e-mail balance | Fake provider, fake balance, log only | **Remove** until WhatsApp/SMS is real |
| B5 | الإعدادات › الخدمات (Twilio, Mailgun, SMTP, Telegram, Resend, Unifonic) | "Connect" buttons | Only flips a flag | **Remove** |
| B6 | الإعدادات › Webhooks | Add URLs, pick events | Events are never sent | **Hide** (keep code) |
| B7 | الإعدادات › التكاملات | An API key and "3 available" | No API exists | **Remove** the page; keep «واجهة API — قريبًا» on pricing |
| B8 | الإعدادات › الإشعارات (weekly report by e-mail / Telegram) | Toggles | Nothing reads them | **Remove** |
| B9 | Birthday, in 4 places | "Birthday stamps", "birthday rule", "push with a gift" | Only the push is sent; no stamp or gift is ever granted | **Merge into one** birthday setting that really grants the gift |
| B10 | الأتمتة: default flow «توصيل البطاقة» made for every new merchant | "Active, 1 waiting" | All its steps are e-mail / SMS → log only | **Stop creating it** |
| B11 | الأتمتة triggers | 20 triggers | 9 never fire (stamps reached, points reached, card expired, RFM moved, expiring stamps…) | **Remove** the flow editor (see §5) |
| B12 | العروض (promotions) | Image, usage limit, per-member limit | Image not shown; limits not enforced | **Keep only** dates + start/end push |
| B13 | Staff «إرسال بيانات الدخول بالبريد» | E-mail sent | Log only | **Replace** with "copy" / "share on WhatsApp" |
| B14 | Saved but ignored settings | Personal timezone, currency, date format, language; card «رابط بعد التثبيت»; card-settings birthday rule | Nothing reads them | **Remove the fields** |
| B15 | Membership card type | Tiers, upgrades | Only one free-text tier; "tier upgrade" push never fires | **Remove** the type (or rebuild later) |
| B16 | Card builder: «متابعة» from the type step | Expected: settings | Jumps to design, skipping settings | **Fix** |

Also found (compliance, not a bug today): the card setting for the marketing checkbox says it is «محددة مسبقًا»
(pre-ticked) when enabled. PDPL needs an opt-in, so this option should be removed: the box must always start empty.
(It was not pre-ticked on the default join page tested.)

## 4. What is too much (simplify, don't delete)

| Area | Today | Proposal |
| --- | --- | --- |
| Templates | 118 | **~12**: 1–2 per business type (café, restaurant, bakery, barber, beauty salon, spa, car wash, gym, retail, flowers, clinic) |
| Card types | 8 | **5 visible**: الأختام (stamps), النقاط (points), الاسترداد النقدي (cashback), الباقة المسبقة (prepaid visits — strong for salons, car washes, gyms), الكوبون (coupon). **Remove**: العضوية (half-built), الخصم المتدرّج (overlaps cashback/points), الهدية (a gift card needs selling and payment; later) |
| Builder › الإعدادات | ~20 sections on one page | **Basic** (how to earn, reward, expiry, join-form fields, locations) + one collapsed **«خيارات متقدمة»** (barcode type, happy hours, stamp expiry, Hijri date, daily limit, UTM links, analytics IDs, require amount/comment) |
| Number and date format | 5 thousands separators, 4 decimal separators, 4 date formats | **Remove**: follow the card language automatically |
| Customers filters | 22 filters | Keep, but show 5 common ones first (new, returning, at risk, birthday this month, reward ready) |
| RFM settings page | 9 editable segments | Keep the segments; hide the editing page under advanced |
| Onboarding | A map step before the first card | Let the merchant make the first card first; ask for the location later |

## 5. Merge the duplicates

**Push messages: 5 places today → 2.**

| Today | After |
| --- | --- |
| «إرسال إشعار» (one-off) | **«إرسال رسالة»**: one-off or scheduled, to everyone or a segment |
| Customer profile → send push | stays (it is the same sender, one customer) |
| «أتمتة الإشعارات» (4 presets + RFM blocks) | **«الرسائل التلقائية»**: one page of ready rules with on/off and editable text: welcome, reward ready, birthday (with gift), we miss you (win-back), stamps about to expire, + «قاعدة مخصصة» for the rest (today's custom-push triggers, which do work) |
| «إشعارات مخصصة» (13 triggers) | merged into the page above |
| «الأتمتة» flow editor (20 triggers, 10 actions, ~3,700 lines) | **removed** — everything it can really do is covered by the two pages above |

**Promotions: 2 creators → 1** (the builder's full one).

**Navigation after the cleanup (8 items → 6):**
لوحة التحكم · البطاقات · العملاء · الرسائل (إرسال / تلقائية) · الماسح والموظفون · الإعدادات (الباقة، الحساب، المحافظ،
المواقع).

## 6. The notifications screen (owner's message, 2026-12-12)

The owner asked for notifications to be on automatically, without asking the customer.

- **Web notifications cannot be enabled silently.** Every browser shows its own permission prompt, and on iPhone web
  notifications only work after "add to home screen". No app can skip that.
- **Wallet cards are the automatic path.** A card in Apple Wallet or Google Wallet receives updates and lock-screen
  messages with no prompt at all.

Proposal:
1. Remove Silah's own «تفعيل الإشعارات؟» screen. After joining, the browser's prompt appears directly (one step
   instead of two), and «لا شكرًا» disappears.
2. On the join result page, make **«أضف إلى Apple Wallet» / «أضف إلى Google Wallet»** the big main button (by phone
   type), and the web card the fallback.
3. Marketing messages still need the customer's opt-in checkbox (PDPL); card updates (stamp added, reward ready) do not.

## 7. What to add (only two things, both on the core job)

1. **WhatsApp** as the second channel after push (over 94% of people in Saudi Arabia use it; SMS needs sender
   registration, an «-AD» suffix and quiet hours). It would also fix B1, B2 and B13 in one go. Needs a provider
   (e.g. Unifonic or Twilio WhatsApp) — owner decision and cost.
2. **Foodics integration** (later): in Saudi Arabia, cafés and restaurants reach loyalty apps through the Foodics and
   Marn marketplaces (that is how Bonat grows). This is distribution, not a feature, and should wait until the core is
   clean.

Not proposed: e-mail marketing, a CRM inbox, a public API, webhooks. They can come back when there is demand and a real
sender behind them.

## 8. Plans and pricing

Today the plans differ by features (auto push, referral, custom fields on Grow; custom push, API, staff roles on
Business), and 3 listed features (`unlimited_customers`, `unlimited_push`, `reviews`) are never checked in code.

Competitors gate by **size, not features** (Loopy: 1/3/10 card designs, 1/3/10 locations, 3/10/50 staff; customers
unlimited on every plan). Proposal for the owner to consider:

| | Starter 59 | Grow 119 | Business 229 |
| --- | --- | --- | --- |
| Active cards | 1 | 3 | 10 |
| Locations | 1 | 3 | 10 |
| Staff logins | 2 | 5 | 20 |
| Customers, push, automatic messages, reviews | all | all | all |
| Custom rules, segments, branch reports | – | ✓ | ✓ |

Prices stay as they are (they are at or below Loopy and Stamp Me).

## 9. Phased plan

| Round | What | Size | Risk |
| --- | --- | --- | --- |
| **16 — Honesty** | Remove or hide B3–B8, B10, B11 (flow editor), B14, B15; fix B16; remove the pre-ticked option; stop the default flow; new navigation; honest text for B1/B2/B13 until a sender exists | 2–3 days, mostly deleting | Low: removes code; e2e suite updated |
| **17 — Simplify** | Templates → ~12; card types → 5; builder basic/advanced; formats automatic; promotions single form; merge push into «إرسال رسالة» + «الرسائل التلقائية»; real birthday gift (B9); notifications screen (§6) | 3–5 days | Medium: touches the builder and push rules; full e2e on the server |
| **18 — Make the core real** | E-mail provider for password reset; Google Wallet verified on Android; WhatsApp provider (if approved) | depends on providers | Needs owner accounts |
| **Later** | Foodics, re-adding anything removed if merchants ask | – | – |

Removing is reversible: the code stays in git history, so anything can come back.

## 10. Decisions for the owner

1. The overall direction: "complete for the core job, nothing fake" (§0).
2. Remove list B3–B8, B10, B11, B14, B15 (§3).
3. Card types: keep 5, remove membership, tiered discount and gift (§4).
4. Push: merge to two pages and remove the flow editor (§5).
5. Notifications screen: remove Silah's pre-prompt and lead with the wallet buttons (§6).
6. WhatsApp provider: yes / later (§7).
7. Plans by size instead of features (§8): yes / keep as is.
8. Start with round 16.

## 11. Revised plan after the owner's direction (2026-12-12)

The owner's words: after the round 16 fixes, make **e-mail sign-up real**, add **two-factor login (2FA)** and **SMS
login codes through Twilio**. "That's it, the other features we won't do."

### 11.1 Critique of the plan above

| # | Point | Verdict |
| --- | --- | --- |
| C1 | §7 proposed WhatsApp and Foodics; §8 proposed plans by size | **Dropped** (owner). Plans and prices stay as they are |
| C2 | §9 round 18 put e-mail last and behind "if approved" providers | **Wrong order for the owner's goal.** Real e-mail is now the next feature round, not the last |
| C3 | Round 17 (simplify) mixes two kinds of work: new shape (12 templates, 5 types, builder basic/advanced, push merge) and **leftover fake claims** (B9 birthday gift never granted, B12 promotion image and limits ignored, B15 membership tiers) | If all of round 17 is dropped, three fake claims stay and break the rule "nothing fake". **Keep the leftover fakes as a small round; drop the rest** |
| C4 | The «تفعيل الإشعارات؟» pre-screen (§6) was the owner's own request, filed under round 17 | Keep it in the small round (it removes a screen, it adds nothing) |
| C5 | The plan never said how 2FA accounts get back in when a phone is lost | **Gap.** Needs backup codes plus an owner reset on `/admin`, or the owner gets locked-out merchants with no way to help |
| C6 | SMS as the only second factor is the weakest kind (SIM swap) and costs money per login; Twilio SMS to Saudi numbers needs a registered sender name and is open to SMS-pumping fraud | Use **Twilio Verify** (it handles the sender, retries and fraud blocking), allow Saudi numbers only, rate-limit, and offer the **free authenticator app** as the main method with SMS as the alternative |
| C7 | Making e-mail "real" changes the sign-up flow that every e2e test uses | Keep a **log-only mode when no provider key is set** (PC and the :3101 test server); tests read the code from the database. **No test bypass** in production code |
| C8 | Twilio and an e-mail provider receive merchants' phone numbers and e-mails abroad | The privacy policy (approved 2026-12-08) must name these processors (PDPL). Small text change; the owner approves it |
| C9 | Open items from round 11 that touch login | Fix inside the same rounds: sign-up e-mail enumeration (M6) and stateless logout (`sessionVersion` already exists; check every session reads it) |

### 11.2 What already exists (less work than it looks)

- `Merchant.emailVerifiedAt` is in the database and shown on `/admin` (signups list: «بريد غير مؤكد»), but nothing
  sets it yet.
- `Merchant.sessionVersion` signs a merchant out everywhere on password change.
- `src/lib/totp.ts` is the authenticator-app code `/admin` already uses; merchant 2FA reuses it.
- Merchant phone is collected at sign-up (round 15).

### 11.3 Revised rounds

| Round | What | Owner needs to provide |
| --- | --- | --- |
| **16 — Honesty** (done, waiting for deploy) | As in §9 | "Deploy" |
| **17 — Finish honesty** (small, ~1 day) | B9: birthday says only what really happens (the push), or the gift is really granted · B12: hide promotion image and limits · B15: no new membership cards (existing cards keep working) · §6: remove the pre-screen and make the wallet button the main one | Nothing |
| **18 — Real e-mail** | E-mail provider + `noreply@silah.win` (SPF, DKIM, DMARC on the domain) · sign-up sends a confirmation link; the dashboard works before confirming, but **a card can only go live after the e-mail is confirmed** · password reset by e-mail again (replaces round 16's "the owner will contact you"; Telegram alert removed) · staff invite by e-mail as well as WhatsApp · sign-up no longer reveals registered e-mails | Provider account (recommended: **Resend**; or Twilio SendGrid to keep one vendor) and access to the domain's DNS |
| **19 — Phone and 2FA (Twilio)** | Twilio Verify: confirm the merchant's phone by SMS code at sign-up · **2FA for the business owner**: authenticator app (free) or SMS code at login, with 10 one-time backup codes · «تذكّر هذا الجهاز 30 يومًا» · `/admin`: reset a merchant's 2FA, see phone confirmed · rate limits per phone and IP, Saudi numbers only · staff (scanner) logins unchanged | Twilio account (upgraded from trial), a Verify service, a registered Saudi sender name; keys go in on the server only |

Not doing (owner, 2026-12-12): WhatsApp, Foodics, plans by size, templates 118 → 12, card types 8 → 5 (apart from
hiding membership), builder basic/advanced, merging the push pages, automatic number formats. They stay in §4–§8 as
reference only.

### 11.4 Decisions (replace §10)

**Decided 2026-12-12: the owner took all 5 recommended answers** (the bold option in each line below).

1. Round 17 "finish honesty" (C3, C4): **yes** (recommended) / skip.
2. E-mail provider: **Resend** (recommended, simplest) / SendGrid (same company as Twilio).
3. Before confirming the e-mail: **dashboard works, cards cannot go live** (recommended) / nothing works until confirmed.
4. 2FA for business owners: **optional, encouraged on the dashboard** (recommended) / required for everyone.
5. SMS codes are for: **phone confirmation + 2FA** (recommended) / also password-free login by SMS (costs per login,
   weaker) / also customers at join (costs per customer).
