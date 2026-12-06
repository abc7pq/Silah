# صِلة · Silah

> **صِلة** منصة ولاء رقمية عربية أولًا: يصمّم التاجر بطاقة ولاء (أختام، نقاط، كاش باك، عضوية وغيرها)، ويضيفها العميل إلى جواله ببطاقة ويب أو Apple Wallet / Google Wallet، ويمسحها الكاشير من جواله وقت الدفع. ومعها رسائل وإشعارات وأتمتة تعيد العميل إلى المتجر.
>
> «صِلة — ولاء يقرّبك من عميلك.»

Silah is an Arabic-first (RTL) loyalty SaaS for Saudi cafés, restaurants, shops, salons and clinics.
- Merchants design loyalty cards in eight types and send pushes and campaigns.
- Automations run on the merchant's behalf.
- Customers keep the card on their phone, as a web card (PWA) or in Apple / Google Wallet.
- Staff scan it with a phone scanner app.

This folder is a working local build, not a deployed product.

## Folder map

| Path | What it is |
| --- | --- |
| [`app/`](app/) | The Next.js 16 application: code, database schema, tests, scripts. **Start with [`app/README.md`](app/README.md).** |
| [`restart-dev.cmd`](restart-dev.cmd) | Double-click to (re)start the dev server on port 3000. It stops whatever holds the port, refreshes the database client, then runs `npm run dev`. |
| [`docs/`](docs/) | Product documents: [SPEC](docs/SPEC.md), [FEATURES](docs/FEATURES.md), [SCREENS](docs/SCREENS.md), [HOW-THEY-WORK](docs/HOW-THEY-WORK.md), [BRAND](docs/BRAND.md), [LANDING-SPEC](docs/LANDING-SPEC.md), [BUILDING-BLOCKS](docs/BUILDING-BLOCKS.md), [GAPS](docs/GAPS.md) (what is still missing), [GLOSSARY-AR](docs/GLOSSARY-AR.md) (Arabic terms). |
| [`docs/rounds/`](docs/rounds/) | One report per work round: `CHANGES-ROUND2…6`, `CHANGES-ROUND8`, `CHANGES-BRAND-V2`, and the reviews and audits (`REVIEW-2026-12-06`, `REVIEW-R6` + `review-r6/`, `AUDIT-R7`, `HEALTH-CHECK`, `HEALTH-CHECK-PROD`, `QA-REPORT`, `review-brand-v2/` screenshots). |
| [`docs/reference/`](docs/reference/) | Reference material: [COMPARISON.md](docs/reference/COMPARISON.md), the reference screenshots (`screens/`, layout study only, never used in the product) and the app-tour notes. |
| [`docs/design/`](docs/design/) | Early HTML mockups. |
| [`app/docs/WALLETS.md`](app/docs/WALLETS.md) | Step-by-step Apple Wallet / Google Wallet setup. |
| [`app/docs/DEPLOY.md`](app/docs/DEPLOY.md) | How the production server behind <https://silah.win> is set up and updated (`deploy/deploy.sh`). |
| [`compare/`](compare/) | Before/after screenshots of every round; open [`compare/index.html`](compare/index.html) in a browser. |

## Run it

On Windows, double-click **`restart-dev.cmd`** and leave its window open: that window is the server. Then open <http://localhost:3000>.

By hand:

```bash
cd app
npm install
cp .env.example .env       # first time only: put the Postgres URLs in it (Supabase since round 9)
npx prisma migrate deploy  # first time only: creates the tables; then npx prisma generate
npm run seed               # first time only: demo data (wipes the database)
npm run dev                # http://localhost:3000
```

- The first-time setup, including the npm 11 install-scripts step, is in [`app/README.md`](app/README.md), along with the checks: tsc, eslint, Playwright e2e on four devices, the automation tests and the wallet self-test.
- **Demo logins** for the merchant dashboard and the scanner are listed in [`app/README.md` › Demo logins](app/README.md#demo-logins-local-seed-data-only). They exist only in the local seed data.

## Brand

| | |
| --- | --- |
| Name | صِلة / Silah, wordmark «صِلة» only |
| Primary | Gulf teal `#0E3B43` |
| Accent | Date gold `#D9A441` |
| Secondary | Sea green `#1F7A74` |
| Font | Readex Pro (Arabic and Latin) |

All example businesses in the demo are fictional. The full guide is in [`docs/BRAND.md`](docs/BRAND.md).

## What is real and what is stubbed

**Real**
- Card builder (8 types).
- Customer web card (PWA).
- Staff scanner with kiosk mode.
- Atomic balances.
- Web Push notifications.
- Background scheduler and automations.
- Apple `.pkpass` signing with the Apple Wallet web service and APNs.
- Google Wallet objects and save links.
- Rate limiting and password reset tokens.

**Log-only (stub)**
- E-mail, SMS, outgoing webhooks and Meta conversions are written to the send log («سجل الإرسال») instead of being sent.
- There are no payments: plans can be switched, but there is no checkout.

**Needs real credentials**
- **Google Wallet is connected in production** (2026-12-06, issuer `3388000000023256076`; publishing access under Google's review, until then only the issuer's own accounts can save). **Apple Wallet** still runs on self-signed development keys until the owner's Pass Type ID certificate is installed (`npm run wallet:install`, see [`app/docs/WALLETS.md`](app/docs/WALLETS.md) and the state table in [`app/docs/DEPLOY.md`](app/docs/DEPLOY.md)).

## What the owner still needs to provide

- **Contact details** shown on the landing page: e-mail, WhatsApp, phone, CR and VAT numbers, working hours. They go in `app/src/config/contact.ts` or the `NEXT_PUBLIC_CONTACT_*` variables. Empty values stay hidden.
- **Prices and plan limits**: confirm the numbers in `app/src/config/plans.ts`, and decide on real payment methods (none are shown now).
- **Apple Wallet certificate**: enroll in the Apple Developer Program, create a Pass Type ID, upload the CSR that is
  already waiting on the server (`app/certs/pass.csr`) and hand over the resulting `pass.cer`. (Google Wallet and the
  https origin are done.)
- **Legal review** of `/terms` and `/privacy` (marked as drafts) before launch.
- **For a deployment**:
  - `NEXT_PUBLIC_APP_URL`;
  - a real `AUTH_SECRET`;
  - an e-mail and SMS provider (password reset and card-link SMS need them);
  - real customer logos for the landing page.

The longer list, with what each later round should pick up, is in [`docs/GAPS.md`](docs/GAPS.md) and at the end of [`docs/rounds/CHANGES-ROUND6.md`](docs/rounds/CHANGES-ROUND6.md).
