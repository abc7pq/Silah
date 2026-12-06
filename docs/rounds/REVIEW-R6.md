# Round 6 review: evaluate and critique everything (2026-12-06)

This file was written before any code changed in round 6.

**How the review was done**
- Four read-only reviews ran in parallel against the shared dev server on :3000.
- **Engines:** desktop Chrome (1280 / 1536), desktop WebKit, iPhone 15 (WebKit) and Pixel 7 (Chrome).
- **Roles:** merchant (the demo Business trial, plus fresh and Start-plan merchants), staff (owner and limited managers), customer and anonymous visitor.
- **Compared against:** the live highlightcards.co.uk landing, `reference/*.jpg` and `app-tour/notes.md`.

**Where the detail is**

| Review | File | Findings |
| --- | --- | --- |
| Security, data, scheduler, performance audit | `review-r6/review-audit.md` | 32 (A1–A32): 2 P0, 14 P1, 16 P2. 13 were proven with a live repro. |
| Landing and public pages vs the live site | `review-r6/review-landing.md` | 25 (L1–L25): 9 P1, 16 P2 |
| Merchant dashboard and onboarding vs the reference | `review-r6/review-dashboard.md` | 35 (D1–D35): 12 P1, 23 P2 |
| Staff scanner and customer pages | `review-r6/review-staff-customer.md` | 24 (S1–S16, K1–K8): 1 P0, 8 P1, 15 P2 |

**Total: 116 findings: 3 P0, 43 P1, 70 P2.**

**Before screenshots:** `compare/before-round6/` (258 files: `r6-landing-*`, `r6-dash-*`, `r6-scan-*`, `r6-cust-*`). Their screenshots stay in the scratchpad and are never published.

**Priorities**
- **P0:** broken, exploitable, money or data loss.
- **P1:** a merchant or customer would clearly notice or be harmed.
- **P2:** polish and hardening.

## P0
| id | where | finding | proof |
| --- | --- | --- | --- |
| A1 | `api/scanner/action` (same pattern in dashboard adjust, inbox +1, referral payout = A9) | Balance changes are read-modify-write with no transaction. Concurrent operations double-redeem or lose stamps. | 6 parallel redeems of 1 reward → 2 succeeded. 10 parallel adds → 10 transactions written, stamps ended at 3. |
| A2 | referral share link `/join/{slug}?ref={serial}` | The share link carries the card's serial, which is the bearer key for `/app/{serial}`, pass download, remove and redeem at the counter. | Anonymous `GET /app/{serial}` → card. `POST /api/pass/{serial}/remove` → removed. |
| S1 | `/scanner` kiosk mode | The customer-facing kiosk searches customers by name and opens the full staff card screen. It shows phone, email and birthday, a quantity up to 99, and «صرف». The default kiosk setup (auto-add off) opens that screen on every scan. | `before-round6/r6-scan-kiosk-name-search-pixel7-chrome.png`, `r6-scan-kiosk-card-pixel7-chrome.png` |

## P1 (43), grouped
**Money, plan and abuse**
- **A7 / D3:** «تمديد» adds 30 trial days per click, which means free Business. Proven at 104 days.
- **A8:** public join has no rate limit. Proven: referral stamps farmed with random phone numbers. A count-then-create race also lets joins exceed `maxCards`.
- **K1:** joining a gift card through the public link grants 250 ر.س; a membership join grants a free gold membership.
- **A10:** anonymous feedback spam is accepted, and each rating runs the merchant's automations. Joining with an existing phone resends the SMS every 2 minutes.
- **D2:** fast-forward and run-cycle developer buttons are shown to merchants. One click sends days of drip messages at once.
- **D11:** a mass push goes out with no confirmation.

**Tenant isolation and auth**
- **A3:** a customer name containing another merchant's serial reroutes a push across tenants. Proven.
- **A4:** the lockout can be raced. Proven: the correct password succeeded after more than 5 failures.
- **A6:** anyone can lock any owner out indefinitely.
- **A5:** per-IP limits trust a spoofable `X-Forwarded-For`, and are skipped when it is absent.
- **A12:** 30-day stateless sessions survive logout and password changes.
- **A13 / L3:** no password reset and no email verification.
- **A11:** remote logo fetch follows redirects to internal addresses (SSRF). Code reading only.

**Scheduler and performance**
- **A14:** a scheduled push that fails partway resends to everyone already reached, and a restart can leave it stuck in "sending".
- **A15:** date-based automation triggers stop at the first 500 customers.
- **A16:** segments load whole tables on every keystroke.
- **D12:** the templates page is 4.1 MB of HTML and takes 2.6–4.9 s.

**Staff**
- **S2:** the «إصدار» and «إشعارات» permissions do nothing. The reference scanner has neither feature.
- **S3:** Arabic-Indic digits find nothing in scanner search.
- **S4:** the per-staff report counts undone and test operations, leaves out the owner, loses deleted managers, and has no date range. The reference does have a manager report.
- **S5:** the scanner can't open offline.
- **S6:** a missing permission looks like "customer not found".
- **S7:** 2 extra taps per customer after a search.

**Merchant UX**
- **D1:** KPI pills show red ▼100% every morning and use the server's timezone.
- **D4:** phones typed in Arabic-Indic digits are rejected.
- **D5:** marketing consent is pre-ticked in «إضافة عملاء». This is a PDPL issue.
- **D8 / D9:** the card builder on phones has an off-screen sideways stepper, its preview is about 5,400 px down, and the form table is clipped.
- **D10:** on Start, a blocked automation still says «مفعّلة».
- **D13:** the WebKit floating tanween appears in messages, feedback and automations; the normaliser only runs on card config.
- **D19:** dialogs don't take or keep focus.

**Public side**
- **L1:** the mobile menu hides the logo and the close button.
- **L2:** landing dialogs don't move or trap focus.
- **L4:** native validation messages appear in English.
- **L5:** login hangs on «لحظة…» if the network drops.
- **L6:** no Terms/privacy acceptance at sign-up and no notice on the lead form.
- **L7:** `/terms` is a 4-line stub.
- **L8:** there is no contact channel anywhere.
- **L9:** claims we can't back yet: «موثوق لدى…», «الأكثر طلبًا», and Visa/Mastercard/Apple Pay badges.

**Customer**
- **K2:** the welcome toast covers the wallet «إضافة» banner.

**P2 (70)** are in the four files. The recurring ones:
- bidi isolation of phone numbers and Latin words
- tap targets under 44 px
- native `confirm()`
- Arabic final-vowel violations (6 spots)
- security headers / CSP / `Referrer-Policy`
- missing indexes
- soft 404s
- the no-JS `.reveal` gate
- og:image
- open redirect in settings
- bidi controls in names
- unbounded purchase amounts
- the offline queue shared by all users of a device

## Pause and reflect

**What keeps recurring across rounds**
1. **Fixes land in one entry point while the same data arrives through others.**
   - Round 5's digit fix covered `NumberInput`, but phones, birthdays and scanner search go through other code (D4, S3).
   - The tanween fix covers card config but not push, inbox, feedback or automation text (D13).
   - Permission checks cover scanner add and redeem, but kiosk mode reuses the same screen with no checks (S1).
   - The pattern: **we fix the screen we were shown, not the data path.**
2. **"Works for one user at a time."** Every balance write, the lockout, referral payouts, `maxCards` and the scheduled-push fan-out assume no concurrency (A1, A4, A8, A9, A14). Nothing caught it because every test is sequential.
3. **Test and dev affordances leak into production.** Fast-forward buttons, «الوضع المحلي» notes, «تمديد» trial, the scheduler status API, `X-Forwarded-For` trust and loopback skips (D2, D32, A7, A17, A5). Each was added to test something and never gated.
4. **The serial is used as both a display number and a secret.** It is typed at the counter, printed, put in share links and used as the bearer key (A2, A19, K4).
5. **Public endpoints were built for the happy path.** Join, feedback, issue SMS and pass downloads have no limits and no verification (A8, A10, K1).

**What we fixed only on the surface**
- **Round 5 permissions:**
  - The UI hid tabs, but kiosk mode bypassed all of it.
  - Two permissions guard nothing.
  - The staff report doesn't respect undo, test operations or deleted staff.
- **Round 5 lockout:** added a counter but not an atomic one, and created a new denial-of-service on owners.
- **Round 5 plan gates:** server gates exist, but the screens still show "active" for blocked automations, and «تمديد» undoes every gate.
- **PDPL:** consent records exist, but the dashboard pre-ticks marketing consent (D5), merchant sign-up has no terms acceptance (L6), and erasure leaves scheduled-job payloads (A25).

**What matters most for a real Saudi merchant**
- **Money:** customers' stamps and rewards must be exact under a lunch rush with two cashiers, and rewards must not be redeemable by whoever received a referral link (A1, A2, S1, K1).
- **Not being locked out of their own shop**, and a way back in when they forget the password (A6, A13).
- **No accidental mass messages:** fast-forward buttons, no confirmation on mass send, and resends to everyone on retry (D2, D11, A14).
- **The shop's phone in Arabic digits works everywhere** (D4, S3), and the morning dashboard doesn't say ▼100% (D1).
- **The cashier task is quick:** 5 taps per customer today → 3 (S7).
- **They can phone or WhatsApp us, and the landing makes only true claims** (L8, L9).

## Round 6 list (what will be done)
**Must (P0 and the highest P1)**
1. **Atomic balances** (A1, A9, A26): every balance change is a guarded update in one transaction with its Transaction row, using a `version` on CustomerCard. Purchase and delta are bounded.
2. **Separate referral code** (A2): `refCode` on CustomerCard is used in share links and `?ref=`. Old serial links still credit the referrer but never expose the card.
3. **Kiosk mode** (S1): search by code or serial only, masked view, one stamp per scan, no «صرف». The server enforces this for kiosk devices.
4. **Remove the trial self-extension and gate developer tools** (A7/D3, D2, D32, A17): no «تمديد» for merchants; fast-forward, run-cycle and scheduler internals only outside production.
5. **Push target scoped to the merchant** (A3).
6. **Lockout and limits** (A4, A5, A6, A10, A8, K1):
   - Atomic attempt reservation.
   - The lock is keyed by email + client, so an attacker can't lock the owner out from elsewhere.
   - Trusted client-IP resolution.
   - Limits on join, feedback, issue-SMS and pass routes.
   - Referral payouts capped.
   - Gift and membership values not granted by self-join unless the merchant turns it on.
7. **Accounts** (A12, A13/L3): session versioning (logout everywhere on password change), and password reset by email token (log-only delivery today, as for every other email).
8. **Scheduler** (A14, A15): per-recipient jobs with dedupe for scheduled pushes, recovery of stuck sends, and paging instead of the 500 cap.

**Should (the rest of the P1)**
- **Staff:**
  - Remove the «إصدار» and «إشعارات» permissions, since the reference scanner has neither (S2).
  - Fix the staff report: real operations only, include the owner, keep deleted managers by name snapshot, add a date range (S4).
  - Scanner offline shell (S5), Arabic digits (S3), clear permission messages (S6), «بحث عن عميل آخر» (S7).
- **Merchant:**
  - Fix the KPI comparison and the Riyadh day (D1).
  - Normalise Arabic digits in every phone and birthday path (D4).
  - No pre-ticked consent (D5); confirm before a mass push (D11).
  - Show automations as locked on Start (D10).
  - Normalise tanween in every stored text, and fix the demo data (D13).
  - Builder on phones: a sticky step bar and a preview sheet (D8/D9).
  - Lighter templates page (D12).
  - One shared accessible dialog (D19, L2).
- **Public:**
  - Mobile menu (L1), Arabic auth validation and error handling (L4/L5).
  - Sign-up terms acceptance and a lead-form notice (L6).
  - Full Terms on the privacy layout (L7).
  - Contact block driven by config, with placeholders until the owner gives the real numbers (L8).
  - True claims only (L9).
- **Customer:** the welcome toast no longer covers the wallet banner (K2).
- **Performance:** segment counts in SQL for the common rules (A16). Indexes (A29).

**Also required by the brief**
- **Fonts:** Manrope comes from `app/layout.tsx`. Round 2 chose it to match the reference's dashboard Latin face. It will be replaced by the brand's Inter.
- **Polish gaps kept in round 5:**
  - **S8 (Manrope weights in WebKit):** goes away with Inter.
  - **S14 (compact floaters):** the «جولة» and chat floaters now cover content (D28), so they will be fixed.
  - **P7 (single save on RFM):** stays.
  - **P8 (no third-party logos):** stays.
- **Wallet gaps:** the Wallet session has been editing wallet files in the last hour (sync, images, pass routes, settings/wallets, rateLimit, scanner, scheduler). These 8 gaps are done only after it is idle, or left to it if it is already doing them.
- **The demo card's "???????" wallet message:** fixed in the data once the Wallet session is idle.

**As many P2 as sensible:**
- bidi isolation
- final-vowel copy
- tap targets
- native `confirm()` replaced
- security headers
- 404s
- the no-JS `.reveal` gate
- og:image
- open redirect
- names stripped of bidi controls
- the offline queue keyed per user
- pricing contrast
- skip link and landmarks
- the soft-404 status

**Not in this round** (larger product decisions; listed for the owner):
- Real phone OTP at join.
- Email verification enforcement beyond a banner.
- Rendering barcodes on the server to drop the 945 kB bwip-js chunk (A31).
- Moving the kiosk to its own scanner session (A20).
- Fetching remote logos once at save time instead of on every render (A11). Hardened in place instead: no redirects, private ranges blocked, byte cap. This touches the Wallet session's `images.ts`, so it is done only when that session is idle.
