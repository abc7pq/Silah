# Review round 2: what changed

Status of every item in the round-2 review brief. Each item is ✅ done, 🟡 done with a stated limit, or ❌ not done. Before/after screenshots: `compare/before-round2/` (before) and `compare/silah/` (after, same file names); the side-by-side page is `compare/index.html`.

Checks after the round (2026-12-05): `npx tsc --noEmit` clean · `npm run build` exit 0 · 49-route smoke run: all 200, 0 console errors, no "undefined"/"NaN" · 375px sweep: no horizontal overflow on any dashboard page, `/join`, `/app` or `/scanner` · accessibility scan: 0 buttons/links/fields without a name on 28 routes.

## A. Brand

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| A1 | Logo only: amber ص tile + "صِلة", no "CARDS"/"Silah" text | ✅ | `Wordmark` now draws the same lockup as `Logo`; header, login/signup, scanner, 404 all use it. "CARDS" appears nowhere in `src/`. Dark top bar + icon rail kept. BRAND.md §5.1 updated. |

## B. Engine and card behaviour

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| B2 | Real background scheduler started with `npm run dev` | ✅ | `src/instrumentation.ts` starts `lib/scheduler.ts` (every 60 s, one loop guarded on `globalThis`). Each tick: due `ScheduledJob`s (claimed atomically, 3 attempts with backoff), waiting `AutomationRun`s resumed from their cursor, push rules every 15 min (next visit, birthday, feedback, expiring stamps/points, RFM, custom) as deduped jobs, scheduled `PushMessage`s, promotion start/end pushes. Automation "Wait" steps now really park the run (`waiting` + `resumeAt`), including the «توصيل البطاقة» flow. Fast-forward: «تقديم الوقت ⏩» per run/job and «تقديم الكل» in the editor log and the new «المهام المجدولة» panel; `POST /api/scheduler/tick`. Verified: a push scheduled ~1 min ahead was sent by the interval tick with no manual action. |
| B3 | Real Web Push (VAPID), only to devices that opted in via /join | ✅ | `public/sw.js`, opt-in on `/app/{serial}/push` and the notify bar → `PushSubscription` row → real `web-push` delivery (`lib/webpush.ts`). Every push path (send push, rules, automation step, customer profile, welcome, promotions) goes through it; 404/410 remove the subscription. Email/SMS/HTTP/Meta stay log-only. Verified in headed Chrome: FCM answered 201 and the notification was shown. Limits: headless Chrome cannot receive pushes (FCM 410); one browser holds one card subscription at a time (unique endpoint). |
| B4 | Real scannable PDF417 (bwip-js) | ✅ | Builder preview, `/app/{serial}` and the details page draw real PDF417 / Code128 of the serial; only the two encoders are bundled and loaded on demand. Decoded with the scanner's own library (html5-qrcode) from both a generated PNG and screenshots of the preview and the PWA card. Scanner also uses the browser's barcode detector when available. |
| B5 | Stamp life + number/date formats on the card and PWA | ✅ | `stampLife()` in `cardModel.ts`: each stamp expires N days after it was earned. The PWA card, builder preview, details page, scanner (lookup, action and card screen), customer profile and inbox pane count only active stamps and show "تنتهي X أختام في dd/mm" / "انتهت صلاحية …". Thousands/decimal separators (incl. ٬ ٫), date format and card language apply to the preview, PWA, details and issue pages. |

## C. Fixes and polish

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| C6 | Arabic tab title per page | ✅ | Root template `%s — صِلة`; 26 metadata layouts across the dashboard; customer page shows the customer's name. Checked 34 titles, none doubled. Limit: the automation editor tab says «محرر الأتمتة», not the automation's name. |
| C7 | Arabic branded 404 + short-path redirects | ✅ | `app/not-found.tsx` (logo, message, home/dashboard links) and a dashboard 404 inside the shell. `/cards`, `/customers`, `/messages`, `/automations`, `/locations`, `/managers`, `/settings` (and `/templates`) redirect to their `/dashboard` routes. |
| C8 | Onboarding prefilled from signup | ✅ | Signup now asks for the business name (required) and type (optional); the onboarding modal fills both and says so. |
| C9 | Unambiguous issuing-form toggles; phone row locked | ✅ | One switch style in the builder: on = amber track with the knob at the start side, off = grey; `role="switch"` + Arabic labels. The phone row shows both switches on with a lock icon and tooltip, and a lock instead of the delete bin. |
| C10 | Sidebar tooltips beside the rail | 🟡 | Tooltips sit beside the rail, centred on the icon, also on keyboard focus. Limit: the first icon is level with the page heading, so its tooltip briefly covers the heading's first word. |
| C11 | "من قالب / من الصفر" everywhere | ✅ | Templates tile and helper text on both pages. |
| C12 | Owner session opens /scanner directly | ✅ | Without a scanner session, the owner's dashboard session is used ("المالك"). Scanner sign-out shows the manager login without signing the owner out of the dashboard. |
| C13 | Landing: hero text visible, coupon not cut, heading contrast ≥ 4.5:1 | ✅ | Hero captions no longer fade with scroll. Coupon offer shortened and pass fields wrap (no clipping at 1280/1024/768/390/375). The page fades the background itself and picks the text colour on the same frame; lowest measured heading contrast across a full scroll: 4.58:1 desktop, 4.61:1 mobile. Some section colours were darkened to get there. |

## D. Content and screens

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| D14 | Templates 52 → 115+ | ✅ | 118 templates (+66 Saudi industries in `config/industries-sa.ts`), each with its own SVG strip, icon, colours and Arabic copy, across all 8 card types. Two new categories: خدمات منزلية, رحلات وتخييم (older laundry/cleaning/hotel/travel templates moved there). All 126 incl. showcase pass `validateConfig()`. |
| D15 | Inbox details pane | ✅ | Fourth pane (≥1280px; below the reading pane on smaller screens): customer, phone, join date, last rating, every card with balance, progress, rewards, last visit and serial; quick actions open profile, send push, and add stamp/visit (stays on the inbox, shows the result, gives an Arabic reason when it can't). |
| D16 | One segmented dd/mm/yyyy picker everywhere | ✅ | `components/ui/DateField.tsx` (dd / mm / yyyy, optional HH:MM 24h, calendar popup, min/max, Arabic hints, ISO in and out) and `TimeField`. Replaced all 17 native date/time inputs: dashboard custom range, customer filters, profile push schedule, send-push schedule, promotions (page + modal + its push times), card expiry, happy hours, automation date/time fields and conditions, segment rules. No `type="date"`, `datetime-local` or `type="time"` remains. |

## E. Mobile and accessibility

| # | Item | Status | What changed |
| --- | --- | --- | --- |
| E17 | Every page at 375px | ✅ | Under 768px the rail becomes a navy bottom bar with Arabic labels; header menus become full-width panels. Fixed overflow on the customer profile (copy-link grid), integrations (API key + table), the plan page (date/time row wraps) and the push opt-in page (decorative glow clipped). Sweep of all dashboard pages, profile tabs, card editor, `/join`, `/app`, `/app/…/push`, `/scanner`: scrollWidth = 375 everywhere. Screenshots: `compare/silah/r2-m375-*.png`. |
| E18 | Visible focus rings; Arabic aria-labels on icon-only buttons | ✅ | `app/a11y.css`: 2px amber `:focus-visible` ring (navy on amber controls), skip-to-content link. Added labels to promotions row actions, card actions, personal-settings and RFM fields, map pin. Scan of 28 routes: 0 unnamed controls. |

## Also done

- Parity gaps from round 1: RFM segment cards each have a Save button; the inbox has its details pane; the plan page shows date, time (Riyadh) and days left. Reference parity is now 16 ✅ / 1 🟡 / 0 🔴 (was 10 / 7 / 0); the one 🟡 is the missing help (?) button on the customers sub-bar.
- Customer-profile push copy no longer says "test mode" now that push is real.
- Fixed a build break mid-round (the `web-push` default import).

## Not done / limits

- C10: the first rail icon's tooltip can still cover the start of the page heading (moving the rail or content would be needed).
- Automations list page has no "waiting" indicator; fast-forward lives in the editor log and the «المهام المجدولة» panel.
- If two automation branches run in parallel, a Wait on one pauses the whole run.
- Promotion pushes are queued by the scheduler within a minute of saving, not at save time.
- Web push needs a real (headed) browser; one browser = one subscribed card.
