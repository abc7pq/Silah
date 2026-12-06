# Round 4 — real Apple Wallet and Google Wallet passes (2026-12-06)

> Superseded in part by rounds 5–6 (`CHANGES-ROUND6.md`): the Google save callback now exists (`/api/wallet/google/callback`,
> «installed via Google» is confirmed by it, not by opening the link), and the wallet routes have e2e tests
> (`tests/e2e/wallet.spec.ts`, `wallet-lifecycle.spec.ts`). The rest of this file still describes the design.

Request: "the cards actually work on Apple Wallet and Google Wallet — a real working app, not just talking".

## Honest starting point
Every wallet button was a disguised PWA install (README/GAPS said so). Nothing produced a `.pkpass`, nothing talked to
Google Wallet, no device registration, no update after a scan. And there is a hard limit no code can bypass: iPhones only
accept passes signed with a Pass Type ID certificate that Apple issues to a paid developer account, and Google only accepts
a save link signed by a service-account key from the merchant's own Wallet Console. Those credentials cannot be generated
here. So this round builds the **entire** pipeline, proves each piece with throwaway keys, and switches on the moment the
real credentials are pasted into `.env.local`.

## Status
| Item | Before | After | Status |
| --- | --- | --- | --- |
| Apple `.pkpass` | none | signed on the server: pass.json (storeCard, header/secondary/aux/back fields, `changeMessage`, barcode QR/PDF417, colours, expiry, `voided`, `locations` + `relevantText`), icon/logo/strip @1x/2x/3x, manifest SHA-1, PKCS#7 detached signature with WWDR | ✅ `src/lib/wallet/apple.ts` |
| Pass images | none | sharp renders icon, logo and the strip with the **live stamp grid** (same layout/icons/colours as the web card; RTL order; gift on the last slot; offer sentence) | ✅ `src/lib/wallet/images.ts` |
| Apple web service | none | register / unregister device, `passesUpdatedSince`, latest pass with `If-Modified-Since` → 304, log endpoint; `ApplePass` token per customer card (timing-safe) | ✅ `src/app/api/wallet/apple/v1/**` |
| Updates after a scan | none | `syncWallets()` after every customer-card write (scanner add/redeem/undo, dashboard adjust, inbox actions, automations, referral bonus, restore, remove) → bumps `walletUpdatedAt`, APNs push over HTTP/2 with the pass certificate, Google object PATCH | ✅ `src/lib/wallet/sync.ts`, `apns.ts` (14 hook sites) |
| Push messages on passes | none | outbox push → Apple: changing back field (`changeMessage: %@`) = lock-screen notification; Google: `addMessage` TEXT_AND_NOTIFY | ✅ `src/lib/outbox.ts` |
| Google Wallet | none | `LoyaltyClass` per card, `LoyaltyObject` per customer card (points, secondary points, text modules, barcode, validity, state, strip image module with cache-busting), service-account OAuth, insert/patch, signed save JWT with API-first + embedded fallback | ✅ `src/lib/wallet/google.ts` |
| Public pass images for Google | none | `/api/wallet/img/{cardId}/logo.png|icon.png|strip.png?serial=` | ✅ |
| Customer UI | fake buttons + "قيد التجهيز" note | iPhone sees Apple, Android sees Google, desktop both — only when configured; otherwise honest PWA copy. After issuing, `WalletHandoff` opens the wallet once; wallet buttons on the card and details pages | ✅ `WalletButtons.tsx`, join/app/details pages |
| Dashboard | nothing | **الإعدادات › المحافظ الرقمية**: parsed certificate facts (subject/issuer/expiry/team/UID/key match), missing env list with meanings, dev-credential warnings, https-origin check, install counts, registered devices, test downloads, manual sync with per-provider result, last operations log | ✅ `settings/wallets/page.tsx` |
| Geo-push (iOS) | stub | locations assigned to a card are on the Apple pass | ✅ |
| Schema | — | `CustomerCard.walletToken`, `walletUpdatedAt`; `AppleDeviceRegistration`; `WalletSyncLog` (migration `wallet_passes`) | ✅ |
| Docs | "not generated" | `app/docs/WALLETS.md` (step-by-step Apple + Google setup, OpenSSL commands, how updates work), `.env.example`, README, GAPS, SPEC | ✅ |
| Real credentials | — | **Owner must supply**: Apple Developer Pass Type ID cert + key + WWDR G4; Google issuer ID + service-account JSON | ⏳ owner |

## Verification
- `npx tsc --noEmit` clean; `npx eslint src scripts` → only the 16 pre-existing React-19 hook errors in 6 untouched UI files.
- `npm run wallet:selftest` (self-signed chain): 12-entry `.pkpass` (137 KB), every manifest SHA-1 correct, PKCS#7 with
  leaf + WWDR and one signer, **OpenSSL `smime -verify` → "Verification successful"**, image sizes 375×123 / 1125×369 / 58×58,
  Google save JWT RS256 verified against the public key with the right claims, APNs push over HTTP/2 to a local stand-in
  with the pass certificate as client cert.
- Live server: `GET /api/pass/{serial}/apple` → `application/vnd.apple.pkpass` 123 KB; `GET …/google?json=1` → save link
  (REST reaches Google OAuth and fails only with "account not found" for the dev key, then falls back to the embedded link);
  web service: register 201 → again 200 → wrong token 401 → `passesUpdatedSince=0` lists the serial → pass GET → conditional
  GET 304 → manual sync → conditional GET 200 → unregister 200. Join page: iPhone UA shows «إضافة إلى Apple Wallet»,
  Android UA «إضافة إلى Google Wallet», no "قيد التجهيز" left. Card page shows the buttons; the rendered strip matches the
  web card (8 of 10 lit). Dashboard page renders with «شهادة تجريبية» / «مفتاح تجريبي» badges for the dev keys.

## Decisions I made
- Dev credentials (`npm run wallet:dev-keys -- --write`) are in `.env.local` so the whole flow is visible locally; the
  dashboard labels them as dev and says real phones reject them. Replace the values, restart, done.
- `installedVia` becomes `apple` on the first web-service registration (the only proof the pass is in Wallet) and
  `google` when the save link is opened (Google has no save callback without extra console setup); either upgrades a
  `pwa` install.
- The Google strip is an object-level image module (per-customer stamps) rather than the class hero image (shared).
- Apple field digests use SHA-1 with a SHA-256 certificate signature, the combination Wallet is known to accept.

## Not done / needs the owner
- Real credentials (see above). Until then: passes build and sign, but an iPhone refuses the dev chain and Google refuses
  the dev key. The public origin must be https (`NEXT_PUBLIC_APP_URL`) for Apple's web service and Google's image fetches.
- Google save callbacks (`callbackOptions`) and Apple's official "Add to Apple Wallet" badge asset are not included.
- No automated e2e test for the wallet routes beyond the self-test script.
