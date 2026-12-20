# Loyalty card builder: feature map

Step 1 of the cloning method: every feature of Highlightcards, mapped from its public docs
(https://highlightcards.gitbook.io/getting-started, index at /llms.txt) on 2026-12-05.
We clone the features and flows, not the name, logo, text or images. Our app ships with its own branding.

> **Planning snapshot of 2026-12-05.** The "Now / Later" phases below are the original plan; the current status of every item is in `SPEC.md`. Since then: all 8 card types, wallet passes, kiosk mode and Apple geo-push are built; sessions are HMAC-signed cookies (not Auth.js); Apple passes are signed with `node-forge` (not `passkit-generator`); push is real Web Push while e-mail / SMS / webhooks stay log-only.

Legend: **MVP** = first build. **Later** = after the MVP works.

## 1. Card types
| Card type | What it does | Phase |
| --- | --- | --- |
| Stamp | Collect N stamps, get a reward (e.g. free coffee) | MVP |
| Cashback | Earn points as % of purchase, spend them later | MVP |
| Discount | Fixed or tiered % discount shown on the card | MVP |
| Membership | Access to benefits for a period; tiers, trial, renewal | Later |
| Reward | Rewards for frequent customers | Later |
| Multipass | Prepaid stamp card (buy 10 visits) | Later |
| Gift | Prepaid balance card, issued to a customer | Later |
| Coupon | One-off offer for acquiring new customers via QR / ads | Later |

## 2. Card builder (business dashboard), 5 steps
1. **Card type:** pick one of the types above (from a template or from scratch).
2. **Settings** (stamp card example; other types are similar):
   - Barcode type (QR, etc.)
   - How to earn: by spend amount, per visit, or manual stamps
   - Limit to 1 check-in per day
   - Reward name and cost
   - Happy hours (time window with extra stamps)
   - Card expiry: unlimited, fixed end date, or N days after issue
   - Stamp life (stamps expire individually)
   - Locations (addresses for geo push)
   - Card language, date format, phone country prefix
   - Require purchase amount at scan
   - Card issuing form builder: add, rename and delete fields; Required / Unique flags; phone or email always required
   - UTM-tagged install links + QR code
   - Privacy policy checkbox (editable text); since 2026-12-20 no separate marketing box: a fixed line says the offers are included and can be stopped from the card details page
   - Google Wallet button, "install as web app" button
   - Limits and bonuses: max cards issued, max stamps per day, starting stamps (birthday stamps removed in round 17)
   - Custom analytics script
3. **Design:**
   - Stamp count, active and inactive stamp icons (pick or upload)
   - Logo, push icon, background image under stamps
   - Colours: card background, text, stamp background, outline, active and inactive stamp, strip background
   - Field labels shown on the card
   - Show logo / background colour on the issuing form
   - **Live preview** of the card next to the form
4. **Information:**
   - Card description, how to earn, company name, reward details
   - Messages for "stamp earned" and "reward earned"
   - Multi-rewards at several thresholds (e.g. 3,6,9), auto-redeem
   - Referral program: when the bonus is given, bonus for referrer and new customer
   - Links (URL / phone / email / address), feedback and review links
   - Terms of use; issuer info (name, email, phone) on the back of the card
5. **Save and preview:** activate, show the card QR code, copy the install link.

## 3. Customer side
- Public install page per card: issuing form → card created
- Add to Apple Wallet (.pkpass), Google Wallet, or install as a web app (PWA) **(MVP: web app card; Wallet passes Later)**
- Card shows the stamp count or balance, what's left to the next reward, and a QR code for scanning
- Card updates live after each scan

## 4. Scanner app (staff)
- Mobile web app at /scanner, login per manager, add to home screen
- Scan the card QR with the camera
- Add stamps / points, or redeem a reward; optional purchase amount
- Shows whether the card is valid or expired
- Kiosk mode **(Later)**

## 5. Business dashboard
- Cards list (create, edit, duplicate, pause)
- Customers: list, profile, history of transactions, manual adjust, renew / change tier
- Segments from UTM sources **(Later)**
- Managers: add, edit, delete scanner logins
- Distribution: online share links, printable QR posters
- Analytics: cards issued, scans, rewards redeemed **(MVP: basic counts)**

## 6. Marketing and automation (Later)
- Push notifications: manual, scheduled / automated, triggered by events, geo-based (100 m)
- Promotions, referral program, feedback collection after visits
- Automations (action chains), webhooks, public API
- Integrations: SMTP / Mailgun email, Twilio SMS, Telegram bot
- Stripe for paid memberships and auto-renewal

## 7. Proposed building blocks
| Need | Choice |
| --- | --- |
| App framework | Next.js (App Router) + TypeScript + Tailwind |
| Database (local first) | SQLite via Prisma; switch to Postgres / Supabase for hosting |
| Auth (business + managers) | Auth.js (credentials) |
| QR codes | `qrcode` (generate), `html5-qrcode` or similar (scan in the browser) |
| Customer card | PWA page per issued card |
| Wallet passes (Later) | `passkit-generator` for Apple (needs an Apple Developer account and certificate), Google Wallet API |
| Push (Later) | Web Push for the PWA; Wallet pass updates |
| Payments (Later) | Stripe |

## Open questions
- App name and brand colours for our version
- Which card types matter most to you for the MVP?
- Screenshots of the logged-in Highlightcards dashboard (for step 2, the design clone)

## 8. Additions from the hands-on tour (2026-12-05)
The full lists are in `reference/app-tour/notes.md`. Phases for Silah are now:
- **Builder:** 4 steps (type, settings, design, information) with autosave, inline validation and an orange toast. Settings include reward tiers, happy hours, a promotion modal, form-field table, UTM links, limits and toggles. Design has 7 colours, 1–30 stamps, an icon library or upload, and Apple, Google-style and notification previews. **MVP**
- **Customer:** short link → issue page with a device-specific button → PWA card (round 17: the browser asks for notifications in the join tap; no opt-in page) with a details back (referral share, remove card, install guide). Apple/Google wallet passes are **Later**; the PWA is the delivery channel.
- **Scanner:** search dialog, full card screen with Add/Redeem and a stepper, purchase and comment when required, a menu, settings (vibration, beep, result, copy) and kiosk mode with auto-accrue. **MVP**
- **Customers:** Health, Loyalty, RFM and Communication pills, a 22-field filter drawer, saved filters and segments, bulk delete/issue, CSV import, and profile tabs. **MVP**
- **Messages:** segment builder with a live count, per-card push automation (4 presets plus 9 RFM blocks), 13 custom triggers. Push delivery is real. (Mailings and the inbox were removed in round 16.)
- **Automations:** removed in round 16 (the flow editor only sent log-only e-mail / SMS); the push pages cover what it really did.
- **Locations:** map with pin, radius and cards. Geo-push delivery is **Later**.
- **Dashboard:** all collapsible sections with empty states and skeletons. **MVP**
