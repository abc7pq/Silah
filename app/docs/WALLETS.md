# Apple Wallet & Google Wallet — setup guide

Silah generates real wallet passes on the server. Everything in the code is done; what you must supply are the
credentials that only you can obtain. Nothing can replace them: iPhones verify the pass signature up to Apple's
root certificate, and Google verifies the save link against your service account.

| | Apple Wallet | Google Wallet |
| --- | --- | --- |
| Account | Apple Developer Program (paid, yearly) | Google Pay & Wallet Console (free) + a Google Cloud project |
| Credential | Pass Type ID certificate + private key + Apple WWDR G4 certificate | Issuer ID + service-account JSON key |
| Env vars | `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`, `APPLE_PASS_CERT`, `APPLE_PASS_KEY`, `APPLE_PASS_KEY_PASSWORD` (optional), `APPLE_WWDR_CERT` | `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SERVICE_ACCOUNT` |
| Updates after a scan | APNs push → the iPhone re-downloads the pass from `/api/wallet/apple` | `PATCH loyaltyObject` through the Wallet Objects API |
| Push messages | A changing back field (`changeMessage`) → lock-screen notification | `addMessage` on the object |

Each secret can be given as the PEM/JSON text, as the text with `\n` escapes on one line, as base64 of it, or as a
path to a file. The dashboard page **الإعدادات › المحافظ الرقمية** shows what is configured, parses the certificate,
and flags mismatches (wrong team, key does not match the certificate, expired, self-signed dev chain).

The public origin (`NEXT_PUBLIC_APP_URL`) must be **https** and reachable from phones: Apple requires an https
`webServiceURL`, and Google fetches the pass images from `/api/wallet/img/...` on that origin.

## When the files arrive: one command

Whatever Apple and Google hand you (`.cer` DER files, a Keychain `.p12`, PEM, the service-account `.json`), one
command converts them, checks they belong together, copies them to `./certs/` and rewrites `.env.local` (the
self-signed DEV lines are replaced). The Team ID and the Pass Type ID are read from the certificate, so nothing is typed:

```powershell
npm run wallet:install -- --apple-cert pass.cer --apple-key pass-key.pem --wwdr AppleWWDRCAG4.cer --google wallet-service-account.json --issuer 3388000000012345678 --origin https://silah.sa
```

- Keychain export instead of CSR + key: `--apple-p12 Certificates.p12 --password "<export password>"`.
- No WWDR file at hand: `--fetch-wwdr` downloads Apple's G4 intermediate.
- `--dry-run` shows what would be written; Apple and Google can be installed in separate runs.

It refuses a certificate that is not a Pass Type ID certificate, a key that does not belong to it, an expired
certificate, a WWDR file that did not issue it, and a JSON that is not a service-account key. Then restart the
server and run the readiness check:

```powershell
npm run wallet:preflight -- --live
```

Offline it checks the files (parse, key ↔ certificate, UID = pass type id, OU = team id, expiry, WWDR chain, Apple
issuer, service-account key, issuer id format, https origin). With `--live` it also talks to Apple's push gateway
with the certificate (a `BadDeviceToken` answer for a dummy token proves Apple accepts it), gets an OAuth token for
the service account, reads the issuer through the Wallet API (403 → the account is not added as Developer in the
console; 404 → wrong issuer id), fetches Google's callback root keys and calls the public origin. The same list is
on the dashboard page **الإعدادات › المحافظ الرقمية › جاهزية الربط** (offline on load, «فحص الاتصال الحقيقي» for the live
checks). Exit code 0 means both wallets are ready for real phones.

## Apple Wallet

1. Enroll at <https://developer.apple.com/programs/> and note your **Team ID** (Membership details).
2. Certificates, Identifiers & Profiles → Identifiers → **+** → *Pass Type IDs* → create e.g. `pass.sa.silah.loyalty`.
3. Create a certificate signing request on a Mac (Keychain Access → Certificate Assistant → Request a Certificate
   from a Certificate Authority → save to disk) or with OpenSSL:
   ```powershell
   openssl req -new -newkey rsa:2048 -nodes -keyout pass-key.pem -out pass.csr -subj "/CN=Silah Pass/O=Silah/C=SA"
   ```
4. Open the Pass Type ID → **Create Certificate** → upload the CSR → download `pass.cer`, then convert it:
   ```powershell
   openssl x509 -inform DER -in pass.cer -out pass.pem
   ```
   (If you exported a `.p12` from Keychain instead: `openssl pkcs12 -in Certificates.p12 -clcerts -nokeys -out pass.pem`
   and `openssl pkcs12 -in Certificates.p12 -nocerts -out pass-key.pem`, then put the export password in
   `APPLE_PASS_KEY_PASSWORD`.)
5. Download the **Worldwide Developer Relations - G4** certificate from <https://www.apple.com/certificateauthority/>
   and convert it: `openssl x509 -inform DER -in AppleWWDRCAG4.cer -out wwdr-g4.pem`.
6. Set the env vars (file paths are fine) and restart the server:
   ```
   APPLE_PASS_TYPE_ID="pass.sa.silah.loyalty"
   APPLE_TEAM_ID="ABCDE12345"
   APPLE_PASS_CERT="./certs/pass.pem"
   APPLE_PASS_KEY="./certs/pass-key.pem"
   APPLE_WWDR_CERT="./certs/wwdr-g4.pem"
   ```
7. Open the dashboard page: the badge must read **مفعّل** with the certificate's subject `Pass Type ID: pass.sa...`.
   Download a `.pkpass` from the test list and AirDrop / open it on an iPhone: it must show the "Add" sheet.

What happens on the phone: adding the pass makes Wallet call
`POST /api/wallet/apple/v1/devices/{device}/registrations/{passTypeId}/{serial}` with the device push token. After
every scan Silah sends an empty APNs notification to that token (HTTP/2, authenticated with the same certificate);
Wallet then calls `GET .../passes/{passTypeId}/{serial}` with `If-Modified-Since` and gets the new pass (or 304).
Field changes with `changeMessage` ("الأختام: %@") appear as lock-screen notifications. Locations assigned to the card
in **المواقع** become `locations` on the pass, so the card surfaces on the lock screen near the branch with its message.

### Renewing the Pass Type ID certificate

Apple issues it for about a year (the production one, "Silah Pass", expires **2028-01-06**); it does not renew itself.
The server watchdog (`deploy/silah-watch.sh`, round 38) sends the owner a Telegram alert once a day from 60 days before
the date in the installed certificate. To renew, on the server as user `silah` in `/opt/silah/repo/app`:

1. A new signing request from a **new** key (the old key keeps working until the swap, nothing is interrupted):
   `openssl req -new -newkey rsa:2048 -nodes -keyout certs/pass-key.new.pem -out certs/pass.csr -subj "/CN=Silah Pass/O=Silah/C=SA"`
   and `chmod 600 certs/pass-key.new.pem`. The key never leaves the server.
2. In the developer portal open the **same** Pass Type ID → **Create Certificate** → upload `certs/pass.csr` (copy its
   text out; it holds no secret) → download the new `pass.cer` → `scp` it to the server as `certs/pass.cer`.
3. Install and restart (the command from DEPLOY.md › Wallet credentials, with the new key):
   `sudo -u silah npm run wallet:install -- --apple-cert certs/pass.cer --apple-key certs/pass-key.new.pem --fetch-wwdr`
   then `systemctl restart silah`. `wallet:install` refuses a certificate that does not match the key or the Pass Type ID.
4. Check: `npm run wallet:preflight -- --live` shows `apple: READY` with the new expiry; the dashboard page
   **الإعدادات › المحافظ الرقمية** shows the new date; the watchdog sends its «🟢» on its next run. Then remove the old
   key file and update the expiry date in CLAUDE.md §5 and DEPLOY.md.

Passes already in customers' Wallets keep working: they are updated through the same Pass Type ID, signed with the new
certificate from the next sync on.

## Google Wallet

1. Go to <https://pay.google.com/business/console/> → **Google Wallet API** → create an issuer account and note the
   **Issuer ID** (a long number). New accounts start in *test mode*: only test users you add under *Test users* can
   save passes until you request production access (a one-time review).
2. In Google Cloud (<https://console.cloud.google.com/>): enable the **Google Wallet API**, create a **service account**,
   and create a **JSON key** for it.
3. Back in the Wallet console → *Users* → add the service account's email with the *Developer* role.
4. Set the env vars and restart:
   ```
   GOOGLE_WALLET_ISSUER_ID="3388000000012345678"
   GOOGLE_WALLET_SERVICE_ACCOUNT="./certs/wallet-service-account.json"
   ```
5. On an Android phone open a join link: the button reads **إضافة إلى Google Wallet** and the save page opens.

What happens: Silah creates one `LoyaltyClass` per card (`{issuerId}.{cardId}`) and one `LoyaltyObject` per customer
card through the REST API, then opens `https://pay.google.com/gp/v/save/{jwt}` signed with the service account.
If the API is unreachable, the class and object are embedded in the JWT instead, so the save still works. After every
scan the object is patched (points, fields, the strip image with the live stamp grid), and push messages are sent as
`addMessage` (TEXT_AND_NOTIFY).

When the public origin is https, the class also carries `callbackOptions.url = {origin}/api/wallet/google/callback`.
Google then POSTs a signed message (protocol `ECv2SigningOnly`, verified against Google's root keys at
`pay.google.com/gp/m/issuer/keys` for your issuer id) every time a customer **saves** or **deletes** the pass. A save
writes the save evidence on the customer card (`extra.googleConfirmedAt`, plus the one-word summary
`installedVia = "google"` unless a registered iPhone already holds the word «apple»); a delete removes the evidence and
stops the object updates. Nothing to configure in the console — Google reads the URL from the class.

## Where a card is (round 35)

`installedVia` is a one-word summary («apple» / «google» / «pwa» / «»), used by the counts, segments and exports. The
truth is `walletState(cc)` in `src/lib/wallet/state.ts`: Apple = registered devices (`AppleDeviceRegistration` rows),
Google = a confirmed save (`extra.googleConfirmedAt`; rows saved before round 35 carry only the word «google», which still
counts), web = the word «pwa». The word is repaired (`reconcileInstalledVia`) whenever evidence changes: the Wallet
unregister call (the customer deleted the pass from the iPhone), a dead APNs token (410 / BadDeviceToken /
Unregistered), Google's save or delete callback. The customer's «إزالة البطاقة» keeps the Apple registrations: the pass
is served voided while the card is removed, Wallet unregisters the device itself if the customer deletes it, and a
restore from the same phone reaches the pass again. A membership awaiting activation («بانتظار التفعيل») is a live pass
with no expiry date on both wallets. When a card or a customer is deleted, one `google_void` job per Google-tracked holder
(`ScheduledJob`, dedupe key `gvoid:<customerCardId>`, payload `{ objectId }`) marks the object INACTIVE by id; the
scheduler retries it like any job, runs it even for a stopped or suspended account, and a 404 from Google counts as done
(«إلغاء بطاقة محذوفة في Google Wallet» in «المهام المجدولة»). A merchant delete voids the objects synchronously instead
(its jobs would be cascaded away with the merchant). Apple keeps the voided pass 30 days (`VoidedPass`, round 17C),
disclosed in the privacy policy since round 35.

## Local development without accounts

```powershell
npm run wallet:dev-keys -- --write    # appends self-signed DEV credentials to .env.local (restart the dev server)
npm run wallet:selftest               # builds + signs a pass, verifies hashes and signature (OpenSSL), Google JWT, APNs push
```

With the dev credentials the whole flow runs locally — join page buttons, `.pkpass` download, web-service
registration, update pushes to a local stand-in, Google save links — and the dashboard labels them **شهادة تجريبية**
/ **مفتاح تجريبي**. Real phones reject passes signed with them. Replace the values with the real ones from the steps
above; no code changes are needed.

## Endpoints

| Route | Purpose |
| --- | --- |
| `GET /api/pass/{serial}/apple` | The signed `.pkpass` (download / Wallet sheet on iPhone) |
| `GET /api/pass/{serial}/google` | 302 to the signed "Save to Google Wallet" link (`?json=1` returns it) |
| `POST/DELETE /api/wallet/apple/v1/devices/{device}/registrations/{passType}/{serial}` | Device registration (Wallet web service) |
| `GET /api/wallet/apple/v1/devices/{device}/registrations/{passType}?passesUpdatedSince=` | Serials updated since the tag |
| `GET /api/wallet/apple/v1/passes/{passType}/{serial}` | Latest pass (`Authorization: ApplePass <token>`, 304 support) |
| `POST /api/wallet/apple/v1/log` | Wallet error logs → server console; a message that names a serial is also kept as a `device-log` row on that card (30/min per address, 50/hour per card) |
| `GET /api/wallet/img/{cardId}/logo.png|icon.png|strip.png?serial=` | Public PNGs rendered from the card design |
| `POST /api/wallet/google/callback` | Google's signed save/delete callback (ECv2SigningOnly) |
| `POST /api/wallet/admin` | Merchant-only: `{ serial }` manual sync of one card; `{ serial, message }` a test message to that customer (consent-checked, written to the send log, 10 per merchant per 10 min, delivered through the outbox like any push); `{ op: "preflight", live? }` readiness checklist |

## Behaviour worth knowing

- **Who sees the credential details.** The certificate subject / issuer / expiry, the Google issuer id and the
  service-account e-mail are platform configuration. On «الإعدادات › المحافظ الرقمية» and in «جاهزية الربط» they are
  shown only to the dashboard e-mails listed in `WALLET_ADMIN_EMAILS` (comma-separated); every other merchant sees the
  per-item status only, and the live check is limited to 3 runs per 10 minutes per merchant. The origin probe uses
  `NEXT_PUBLIC_APP_URL` and is reported as not configured when it is unset (it never follows the request host).

- **Images are cached**: logo / icon / strip PNGs are memoised by their inputs (design, brand, stamp grid, text, size)
  for 10 minutes, so a pass build after a push costs one render, not nine, and `/api/wallet/img/...` answers 304 to
  `If-None-Match`.
- **Google calls are minimal**: class and object are PATCHed first (POST only on 404), and an unchanged class is not
  sent again for 10 minutes. The save link waits at most 6 s for the API; after that the class + object travel inside
  the signed JWT and the API work finishes in the background.
- **Rate limits**: `.pkpass` downloads and save links are limited to 30 per minute per address (loopback exempt).
- **APNs connection is shared**: one HTTP/2 session serves every push and closes after 60 s idle (Apple throttles
  connection churn); each push carries `apns-expiration` (24 h, so a phone that is offline still gets it) and
  `apns-collapse-id` (several updates of one pass collapse into one notification).
- **One notification per update**: only the header field («الأختام: 5 من 10») and the message field carry a
  `changeMessage`; a scan that also moves two secondary fields rings once, not three times.
- **Google messages**: a push message reaches the object only through `addMessage` (the PATCH never sends
  `messages`, which would replace Google's history and show the latest one twice).
- **Save intent expires**: opening the save link keeps the object in sync for 30 days; the signed save callback
  (needs https) makes it permanent. Without a callback the customer evidently did not add the pass.
- **Background syncs are queued**: at most 5 run at once, and a plain sync of a card already waiting is dropped
  (the sync reads the card when it runs), so a 1,000-recipient push does not open hundreds of connections.
- **`extra` is written under the version guard**: wallet message, Google save intent and callback results go
  through `patchCardExtra` (where `{id, version}`, retried), so they never overwrite a scanner write or get overwritten by it.
- **`wallet:install` keeps a backup**: the previous `.env.local` is saved as `.env.local.bak-<timestamp>` (mode 600);
  the key / .p12 password may be given as `WALLET_KEY_PASSWORD` instead of `--password`.
- **Operations log**: Wallet's own device log messages (`POST /api/wallet/apple/v1/log`) that name a serial are kept as
  `device-log` rows on that card (the only feedback a real iPhone gives when a pass fails); rows older than 60 days are
  pruned automatically.
