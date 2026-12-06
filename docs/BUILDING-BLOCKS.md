# Building blocks — صِلة | Silah

One block per feature: data model, routes, components, acceptance criteria. Code lives in `app/`.
Shared pieces: `src/lib/cardModel.ts` (card config, pass view-model, scan rules), `src/components/WalletPass.tsx` (pass + phone frames), `src/components/Icon.tsx`, `src/config/plans.ts`, `src/config/cardTypes.ts`, `src/config/templates.ts`.

## 1. Auth & onboarding
- **Data:** `Merchant` (email, passwordHash, companyName, businessType, onboarded, plan, trial, trialEndsAt).
- **Routes:** `/signup`, `/login`, `POST /api/auth/signup|login|logout`, `POST /api/onboarding`.
- **Components:** `AuthForm`, `OnboardingModal` (company name, business type; Skip / Next).
- **Accept:** sign up creates merchant with 14-day trial on the Business plan and a signed HTTP-only cookie; dashboard redirects to `/login` without a session; onboarding modal shows until completed or skipped.

## 2. Plans & trial
- **Data:** `Merchant.plan`, `trial`, `trialEndsAt`. Prices/limits only in `src/config/plans.ts` (placeholder SAR 59/119/229; limits 1/3/10 cards, 1/10/50 scanners, 1/3/10 locations).
- **Routes:** landing pricing section, `/dashboard/settings` (plan tab).
- **Accept:** changing a number in `plans.ts` updates landing + settings + limit checks; no real payment ("اشترك" switches plan locally after trial message); limits enforced when activating cards, adding managers, adding locations.

## 3. Card types
- **Data:** `Card.type` ∈ stamp, reward, discount, cashback, membership, gift, coupon, multipass; JSON `design`, `settings`, `info`, `formFields`.
- **Code:** `passView()` renders each type; `applyScan()` holds each type's earn/redeem rule.
- **Accept:** every type renders a pass and supports its scanner action (stamps, points, discount purchase, cashback earn/spend, membership check-in/renew, gift top-up/spend, coupon one-time use, multipass visit/renew).

## 4. Card builder
- **Routes:** `/dashboard/cards/new?type=&template=`, `/dashboard/cards/[id]/edit`; `POST /api/cards`, `PUT /api/cards/[id]`, `POST /api/cards/[id]/status`, duplicate.
- **Components:** `CardBuilder` (5 steps: type → design → settings → issuing form → information), live `WalletPass` preview with iPhone/Android toggle, "حفظ ومعاينة" modal with QR + link + print.
- **Accept:** create, edit, activate/pause, duplicate; logo upload (data URL ≤ 300 KB); stamp icons; colours; form fields add/rename/delete/required/unique (phone locked).

## 5. Customer issue page + web pass
- **Data:** `Customer` (unique merchant+phone), `CustomerCard` (code, stamps, points, balance, totalSpend, visits, rewards, used, expiresAt), `Transaction(kind=issue)`.
- **Routes:** `/c/[slug]` (issuing form), `POST /api/issue/[slug]`, `/p/[id]` (web pass with QR, auto-refresh), `/p/[id]/manifest.webmanifest`.
- **Accept:** submitting the form creates/returns the customer card and redirects to `/p/[id]`; duplicate phone returns the existing card; inactive card can issue up to 10 test cards; "Add to Apple/Google Wallet" disabled with "قريباً".

## 6. Scanner
- **Routes:** `/scanner` (login or home), `/scanner/scan`, `POST /api/scanner/login|logout|lookup|action`.
- **Components:** `ScannerApp` (html5-qrcode camera, manual code / phone lookup, action sheet with ± quantity, purchase amount, add / redeem).
- **Accept:** manager (or owner) logs in; scanning or typing a code loads the card; actions update the card and write a `Transaction` that appears in dashboard stats and customer history; invalid/expired cards show an error.

## 7. Dashboard stats
- **Routes:** `/dashboard?period=`.
- **Accept:** period chips; revenue/visits chart by hour/day from transactions; new vs repeat visits; KPI tiles (gross revenue, loyalty revenue, CLV, ROI); collapsible sections.

## 8. Customers
- **Routes:** `/dashboard/customers?q=&page=&size=`, `/dashboard/customers/[id]`, `/dashboard/customers/feedback`, `POST /api/customers` (add), `/api/customers/export` (CSV), manual adjust from the profile.
- **Accept:** tiles, filter chips, search by name/phone, page size 10/20/50/100, profile with cards + transaction history and manual adjust.

## 9. Messages & push
- **Data:** `PushMessage`, `AutoPushRule`, `Campaign`.
- **Routes:** `/dashboard/messages` (inbox), `/campaigns`, `/push`, `/auto-push`, `/custom-push`.
- **Accept:** compose push (card, audience, schedule) stored with recipient count and listed in history (delivery stubbed); preset auto-push toggles and custom rules stored; lock-screen preview.

## 10. Automations
- **Data:** `Automation`. **Route:** `/dashboard/automations`. **Accept:** list with default "توصيل البطاقة", create, duplicate, delete, toggle status (execution stubbed).

## 11. Locations
- **Data:** `Location`. **Route:** `/dashboard/locations`. **Accept:** add/edit/delete within plan limit; geo push text stored (delivery stubbed).

## 12. Managers (scanner users)
- **Data:** `Manager`. **Route:** `/dashboard/managers`. **Accept:** add/edit/disable/delete within plan limit; link to scanner app; CSV report download.

## 13. Settings
- **Routes:** `/dashboard/settings` (plan), `/personal`, `/integrations`, `/services`, `/webhooks`, `/rfm`, `/notifications`; card settings `/dashboard/cards/settings` (birthday rule), promotions `/dashboard/cards/promotions`.
- **Accept:** each tab renders and saves its values (merchant `settings` JSON, `Webhook`, `Promotion`); service connections stubbed.

## 14. Landing
- **Route:** `/`. Spec: `LANDING-SPEC.md`.
- **Accept:** promo bar, sticky header, hero with realistic iPhone + iPhone/Android tabs, card-type showcase (8 cards, "جرّبها" → seeded demo card issue page, "+" expands), tools, pricing from `plans.ts`, steps, FAQ, CTA, sticky mobile lead bar → lead modal stored in `Lead`.
