# Round 23: a lighter home page (2026-12-14)

The owner asked for the remaining improvements one at a time, easiest first («كلهن بس وحدة وحدة خلنا نبدأ في الاسهل»).
Plan: `docs/PLAN-2026-12-LANDING-JS.md`. The owner approved it with a narrower scope for the QR change
(«الصفحة الرئيسية فقط»).

Before this, the same session:
- deleted the live-walkthrough test merchant «مقهى التجربة» from `/admin`;
- confirmed the showcase merchant's e-mail by hand;
- re-checked the round 11 open items (CLAUDE.md §10).

## 0. Evaluation (before)

Measured on silah.win and with `next analyze` (Turbopack, Next 16.5) on the PC.

- **The home page loaded 238 KB of JavaScript, gzipped** (751 KB raw), in 14 files. It also loaded 24 KB of CSS and 35 KB of HTML.
- **About 155 KB of that is React and Next themselves** (react-dom, the App Router client), which every page needs.
- Three of our own modules did nothing for the home page:

| Module | Gzipped | Why it was there | Severity |
| --- | --- | --- | --- |
| `config/industries-sa.ts` + `config/templates.ts` | ~17 KB | `<Showcase>` imported every template to pick one per type | M |
| `qrcode` | ~12 KB | `WalletPass` imported `QrSvg`, but every home page card uses PDF417, so it never drew a QR | M |
| `cardModel`, stamp icons, barcode core | ~11 KB | needed to draw the sample cards | — (kept) |

## 1. What was done

1. **Card-type examples are built on the server.**
   - New `src/components/landing/showcaseItems.ts` builds the eight examples (one template per type).
   - `app/page.tsx` (a server component) passes them to `<Showcase items>`.
   - The browser no longer receives the templates or the industries file. The output looks exactly the same.
2. **The QR encoder is only loaded where it is drawn.**
   - `QrSvg` moved from `barcodeCore.tsx` to its own file, `builder/qrSvg.tsx`. `barcodeCore` no longer imports `qrcode`.
   - `WalletPass` draws its preview QR through `<QrSlot>` (`builder/QrSlot.tsx`).
   - Under `<QrSyncProvider>`, `QrSlot` draws the QR at once, on the server too, exactly as before. The dashboard layout sets that provider up.
   - Anywhere else, `QrSlot` loads the encoder in its own chunk when it is needed, with a same-size placeholder meanwhile. The home page never needs it.
   - The customer card (`/app/{serial}`) was never affected: its QR is an image the server makes. The poster, kit and `StartHere` pages also keep their direct server-side QR.
   - `QrSlot` calls the renderer as a function, not as a component chosen at render time, because the React lint rule `react-hooks/static-components` forbids the latter.

## 1b. Result

Same build, `next analyze`, the home route's initial JavaScript:

| | Gzipped | Raw |
| --- | --- | --- |
| Before | 246.4 KB | 647.6 KB |
| After | **217.6 KB** (−28.8 KB, −12%) | **562.4 KB** (−85 KB) |

After the change, the home route's initial JavaScript contains none of `industries-sa`, `config/templates` or `qrcode`.

## 2. Not done, and why

- **React and Next (~155 KB):** cannot be removed without changing the framework.
- **CSS (24 KB, one file for the whole site):** Tailwind builds one stylesheet. Splitting it per area is a large change with a small gain.

## 3. Verification

- **PC:**
  - `npx tsc --noEmit` clean; ESLint clean on the changed files.
  - In the local browser pane, the home page shows the eight card types with their barcodes, no console errors, no QR file requested, and no placeholder shown.
- **Server** (copy of the live checkout + this patch, run detached; secrets blanked with `VAR=`):
  - `npm run test:unit`: all 10 files passed.
  - Full desktop e2e on :3101: **106 passed, 0 failed, 2 skipped** (11.6 min). This includes the landing, design-rules, builder and dashboard specs.
  - Afterwards: the :3101 server was stopped, and the copy and `/tmp/wallet-dev.env` were deleted. Production has 1 merchant, 3 customer cards and 0 `@silah.test` merchants.
- **Deployed 2026-12-14** (5c9b9d1, owner: «ارفع وانشر»):
  - `/`, `/login`, `/admin/login` and `/join/demo-stamp` return 200; `/dashboard` returns 307; a cross-site POST returns 403; 0 warnings in the journal.
  - **Live home page JavaScript: 238 → 212.5 KB gzipped, 14 → 13 files.**
  - On silah.win: the eight card types with their barcodes, no placeholder, and no QR file requested.
