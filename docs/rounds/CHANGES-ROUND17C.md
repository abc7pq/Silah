# Round 17C: the owner's decisions from the review (2026-12-12)

After round 17B the owner answered "Yes and do all the fixes": approve the privacy text and carry out every decision
in `CHANGES-ROUND17B.md` §3 with the recommended option, plus the open items.

## 1. What was done

| # | Decision / item | Done |
| --- | --- | --- |
| 1 | Privacy policy discloses the processors; terms announce changes in the dashboard | First deployed with the providers named (8e29677); the owner then asked **not to name them**, so the text now says «مزوّدي خدمات استضافة وقواعد بيانات يعالجونها نيابةً عنا فقط…» and that alerts reach the Silah team «عبر خدمة رسائل». `POLICY_VERSION` 2026-12-12; the two e2e checks read the constant |
| 2 | Kiosk mode enforced by the server | «ابدأ وضع الكشك» calls `POST /api/scanner/kiosk`, which re-issues the device's scanner cookie with `kiosk: true` and **signs the browser out of the dashboard**. A kiosk session: only «إضافة» (`scannerPerms` → earn), lookups by card code only, masked cards, no undo / reports, never the owner's dashboard session behind it. Leaving needs the password (`/api/scanner/verify`), which restores a normal scanner session. A device whose session is a kiosk opens in kiosk mode whatever local storage says |
| 3 | Barcode no longer carries the card's key | New `CustomerCard.scanCode` (12 characters, unique; migration fills existing cards). Wallet passes, the web card's QR / barcode and the number under it use it; the scanner finds cards by scan code **or** serial (passes already in wallets keep working and update to the new code on their next sync); the scanner shows «رقم البطاقة» = the scan code and never receives the serial |
| 4 | Apple: deleted cards show as void | New `VoidedPass` (30 days): before a card / customer is deleted its voided `.pkpass` (holder name and locations left out), the hash of its web-service token and its device ids are kept, and the iPhones are pushed directly. The web service answers from it (pass, updated-serials list, unregister); the scheduler prunes it after 30 days |
| 5 | Delete the automation engine | `lib/automations.ts`, `lib/events.ts` (and the 7 `emit()` calls on scan, issue, install, review, removal, Apple / Google install), `components/automations/model.ts`, scheduler steps (b) and (f), the run parts of the scheduled list and fast-forward, its seed and test. The `Automation` / `AutomationRun` tables stay (retention still prunes old runs); dropping them is a later migration |
| 6 | Purchase amount in the scanner | An optional «مبلغ الشراء (اختياري)» field sits under «أضف ختمًا» on stamp / points cards; one tap still works without it; «مبلغ أو تعليق» became «تعليق» there |
| 7 | Membership type | Kept (recommended) |
| 8 | Wallet messages | A push job now waits for the wallet update before it is "done", and lock-screen messages are never dropped by the wallet queue cap |
| 9 | Locked accounts' scheduled pushes | Stay «مجدول» and go out once the account is active again (they showed «sent» and were dropped) |
| 10 | Points rules | «بلوغ عدد معيّن من النقاط» fires once when the threshold is crossed (from the earning operation, with the balance before it), not on every later visit day |
| 11 | Scanner lookups | Rate-limited per scanner account (600 a minute; live search sends one per keystroke) |
| 12 | Staff e-mail clash | Neutral message when the address belongs to another business's staff |
| 13 | Merchant sessions | «تسجيل الخروج من كل الأجهزة الأخرى» on the personal settings page (bumps `sessionVersion`, keeps this browser) |

**Database:** migration `20261212170000_scan_code_voided_pass` (additive: a nullable unique column filled for existing
rows, a new table with RLS on and no policies, like every other table). Safe while the previous build still serves.
After it: run the Supabase advisors (rule 3).

## 2. Not done (recorded)

- CSP `script-src` with nonces (Next inline scripts; a mistake blanks pages: needs its own careful round).
- Drop the `Automation` / `AutomationRun` tables (now unused except retention).
- The three stamp-credit writers (scanner, welcome / referral bonus, dashboard adjust) still apply reward rules
  slightly differently (finding 31 of 17B); «صرف عدد معيّن من المكافآت» can still repeat after later redemptions.
- A locked account with more than 20 due scheduled pushes re-checks the same 20 each tick (fine at today's volume).
- Phone verification at join comes with round 19 (Twilio).

## 3. Verification

- PC: `npx tsc --noEmit` and `npx eslint src tests scripts next.config.ts prisma/seed.ts` clean.
- Tests changed with the behaviour: the kiosk test also proves the server refuses a redeem without the kiosk flag and
  that the tablet is signed out of the dashboard; the wallet-delete test proves the deleted card's pass is still served,
  marked void, and that removing it from the phone deletes the record; the wallet test expects the scan code in the
  barcode; the continuous-scan test expects the empty optional amount field.
- Server: unit 8/8 files. Desktop e2e: 84 passed, 2 skipped, 1 failed (the consent test still expected the old policy
  date); fixed to read POLICY_VERSION (moved to `lib/policyVersion.ts`, which the tests can import), then the privacy and
  account files 13/13. Migration applied first; Supabase advisors: only the usual INFO notes.
- Deployed 2026-12-12 (3adcaf9): pages 200, privacy page with no provider names, the web card shows the scan code,
  `/api/scanner/kiosk` without a session 401, cross-site POST 403, 0 warnings. The 3 wallet passes were re-synced: both
  Apple pushes 200, the Google object 200. 0 test merchants left.

## 4. Found while deploying: Google class updates were refused since 2026-12-07

The re-sync showed Google refusing every **class** update with 400 «Invalid review status "APPROVED". Use
"UNDER_REVIEW"». The PATCH left `reviewStatus` out, so Google merged the stored APPROVED value, which an update may not
carry. Since the classes were approved (2026-12-07), changes to a card's shared design (name, colours, logo, texts on
the class) never reached Google Wallet; customers' own passes (balance, barcode) kept updating. Fix in code: the PATCH
sends `reviewStatus: "UNDER_REVIEW"` (Google's documented rule for updating an approved class; it stays usable and is
approved again). **Deployed 2026-12-12 (f93bc87)** on the owner's yes: the class PATCH now answers 200 and
`wallet:google-status` still shows the class `approved`.
