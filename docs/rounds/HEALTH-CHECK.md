# Health check — 6 December 2026, 11:21–11:45 (Riyadh)

Run on the combined code after the other sessions went idle: the Wallet integration, the React 19 lint fixes, Project visibility and the Prisma indexes. No edits had been made since 11:15. Nothing was changed in `app/src` to make these pass.

## Summary

**Everything runs. One real bug was found: an intermittent race in the scanner's customer search (details below). There are no build, type, lint, database or server errors.**

| Check | Result |
|---|---|
| Other sessions | Wallet, React 19 lint, Project visibility and Prisma indexes were all **idle** at 11:21. The last source edit was `src/lib/wallet/sync.ts` at 11:15. |
| Dev server `localhost:3000` | **Up** (restarted by another session at 11:08). Between 11:02 and about 11:08 every page returned **500** while the wallet session was mid-edit: `./src/lib/wallet/google.ts:43:3 Expected ')', got 'const'`. That cleared when the session finished the file. |
| Scheduler | **Running** since 11:08 (16 ticks at 11:23), last tick 0 failed / 0 retried, not disabled. |
| Web push | VAPID keys set in `.env.local`. The public key is inlined into the card page bundle. Recent outbox entries: push `no_subscription` (demo customer has no device) and SMS `logged`. No push errors. |
| `tsc --noEmit` | **Clean** (0 errors) |
| `eslint .` | **0 problems** (it was 22 this morning; the React 19 lint session fixed them) |
| `prisma migrate status` | **6 migrations, schema up to date** |
| `npm run build` (side folder `.next-perf`, `SCHEDULER_DISABLED=1`) | **Passes**, no warnings |
| Every page route (43 `page.tsx`) + 6 endpoints, signed in as the demo owner | **0 server errors.** 40 × 200, 4 × 307 as designed (`/login` and `/signup` → dashboard when signed in, `/c/{slug}` → join page with `utm_source=qr`, `/app/{serial}/push` → card, `/p/{id}` → card). `/dashboard/no-such-page` shows the in-app 404 with HTTP 200 (a known streaming side effect). The Apple pass downloads (200) and the Google save link redirects (302). |
| e2e, 4 projects (desktop Chrome, iPhone Chrome, iPhone 15 WebKit, Pixel 7), 100 tests | **94 passed, 1 failed, 5 skipped.** Skipped by design: 2 phone-only tests on desktop, and 3 new wallet API tests that run once, in desktop only. |

## What failed and why

1. **e2e `[desktop] scanner-flow › mobile flow Android 360×800`** (1 of 100). After a stamp, searching the same phone number showed «نتيجة واحدة» but did not open the card.
   - **Cause:** a race in the scanner's search dialog (`src/components/scanner/ScannerApp.tsx:64-86`, last edited 00:55, Round 4 copy fix only).
   - The as-you-type search runs 300 ms after the last change. Its effect depends on `run`, and `run` depends on `onPick`. `onPick` is a new arrow function on every render, so every render re-arms the 300 ms timer. That timer can fire after the «بحث» press, and its result replaces the explicit search, which never auto-opens.
   - Intermittent: the same test then passed **24/24** with `--repeat-each=3` on all four projects.
   - Not caused by another session. **Fix in Round 5:** cancel the pending timer on submit and keep `run` stable (`onPick` through a ref).
2. **Not a failure, but bad data from a wallet test:** the demo customer card `566475-852-793` holds `extra.walletMessage = "??????? ????? ?"`. Arabic text was written through a non-UTF-8 shell. It shows as question marks in that customer's Google pass message.
   - It is data only; the wallet code passes the text through correctly.
   - Left for the Wallet integration session, which owns that data. Clearing the key fixes it.

## Side effects of this check (cleaned)

- The route check opened the Google save link once. That stamped `extra.googleSavedAt` on demo card `566475-852-793`, which I removed; the card's `installedVia` stayed `apple`.
- The route-check script no longer opens the Google link.
- e2e test merchants clean themselves up; none are left.
