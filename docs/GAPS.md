# GAPS: reference vs mockups vs Silah, screen by screen

Sources: `reference/screens/*.jpg` (read-only tour, layout only), `design/mockups.html` (28 Silah RTL mockups, the visual target), `reference/app-tour/notes.md` (hands-on tour), `SCREENS.md`, `FEATURES.md`.
Columns: **Gap** = what the reference or tour shows that Silah v1 (milestone 1) did not have. **Plan** = how Silah closes it. **Status** shows where it stands after the tour build: ✅ done · 🟡 partial/stubbed (reason) · ⏳ in progress.

The boundary holds on every screen: Silah name, logo, teal/gold colours (`#0E3B43` / `#D9A441`, brand v2), Readex Pro for Arabic and Latin, RTL, and our own Arabic copy. No reference text, logos or images are used.

## Shell
| Gap | Plan | Status |
| --- | --- | --- |
| Visual theme differs from the live app (navy/amber, 9–12px radii, Inter) | App-scoped `.hc` theme in `globals.css`: reference layout and sizes (64px header + sub-bar, 56px icon rail, 4px white cards, 32px/300 numbers, Manrope digits) in Silah colours (navy/amber at the time; teal/gold + Readex Pro since brand v2 on 2026-12-06, see BRAND.md). Landing and customer pages keep the brand tokens. Before/after: `compare/after.html` | ✅ (2026-12-05) |
| Header has "Current card" switcher, bell, info, language, profile | Card switcher (cookie), notifications popover, help, language (English "قريباً"), avatar | ✅ |
| Floating Tour + chat widget | Guided 3–5 step tour overlay + FAQ help panel (no live chat backend) | ✅ |
| Onboarding map search + marker | Leaflet + on-demand Nominatim search, draggable marker, creates the first location | ✅ |

## 01 Dashboard (`01-dashboard-top.jpg`, `01-dashboard-kpis.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| Custom date range chip | Date range inputs | ✅ |
| Hourly line chart with gross/loyalty/referral split; referral column | SVG line chart; referral via `CustomerCard.referredById` | ✅ |
| % change pill per KPI vs previous period | Previous-period computation | ✅ |
| Sections: Performance, Program members (age × gender, gender donut, top 5), Reputation, Points, Referral, Real timeline | All sections with "لا توجد بيانات كافية بعد" empty states and skeleton loaders | ✅ |

## 02 Cards: templates (`02-cards-templates.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| ~115 industry templates with themed strips and icons, category filter | 118 industry templates (52 general in `templates.ts` + 66 Saudi in `industries-sa.ts`) with themed SVG strips, 8 category chips + «الكل» | ✅ (118) |

## 02 Card builder (`02-card-builder-type.jpg` + tour)
| Gap | Plan | Status |
| --- | --- | --- |
| 4 steps (type → settings → design → information); v1 had 5 with a separate form step | Merge the form into Settings | ✅ |
| Draft on first Continue, URL `/cards/{id}/edit/…`, autosave, inline errors + orange toast | `?step=` URLs, debounced autosave, validation | ✅ |
| Settings: PDF417/QR/none, reward tiers (amount/%/custom), happy hours with weekdays, promotion modal, expiration modes, stamp life, separators, comment-required, field types (10) with Unique, UTM links with welcome stamps, phone country, Google/PWA toggles, limits, analytics ids | All stored in card JSON and enforced in `applyScan()` | ✅ |
| Design: 1–30 stamp circles, icon library search, PNG validation, 7 colours with hex, field labels | Built-in SVG icon library, validated uploads | ✅ |
| Previews: Apple storeCard, Google-style, notification bubble | Three preview modes in `WalletPass` | ✅ |
| Information: emoji picker, `{#}` validation, multi-rewards, referral pills, links, post-install redirect, numbered terms | All fields | ✅ |
| Finish modal: PDF poster, marketing kit | Print-optimised poster + downloadable assets | ✅ |

## 02 Cards: settings (`02-cards-settings.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| Birthday-bonus rule (4 options) | Removed in round 16 (nothing granted it); the birthday push stays | — |

## Customer side (tour)
| Gap | Plan | Status |
| --- | --- | --- |
| Short link → issue page with `utm_source=qr` | `/c/{slug}` → `/join/{slug}?utm_source=qr` | ✅ |
| Country picker, segmented DOB, accent border on filled fields, device-specific button, info/privacy/terms modals | IssueForm rebuild | ✅ |
| Push opt-in (from the join tap since round 17; no separate page) | Opt-in stored on `CustomerCard.pushOptIn` with a real Web Push subscription (welcome push is real since round 2; only browser push-service endpoints are accepted since round 6) | ✅ |
| Dark PWA card, install bottom sheet + guide, details back (referral share, remove card, "updated X ago") | `/app/{serial}` + manifest (the old `/p/{id}` redirect was removed in round 31) | ✅ |
| Apple / Google wallet passes | Real: signed `.pkpass` + Wallet web service + APNs updates; Google Wallet API objects + signed save links + signed save/delete callback; strip images with the live stamp grid rendered on the server. Switches on with the merchant's own credentials (`docs/WALLETS.md`, dashboard › المحافظ الرقمية) | ✅ (2026-12-06; needs credentials) |

## Scanner (tour)
| Gap | Plan | Status |
| --- | --- | --- |
| Top bar with menu (home, kiosk, settings, logout) | Drawer menu | ✅ |
| Search dialog with live results by serial/name/phone/email | Debounced lookup | ✅ |
| Full card screen: stepper, Add/Redeem, purchase + comment when required, customer and card info sections | Card screen | ✅ |
| Settings: vibration, beep, show result, copy | localStorage | ✅ |
| Kiosk mode: repeat delay, per-card auto-accrue | Kiosk screen | ✅ |
| Reference bug: silently disabled button on a non-activated card | Explicit Arabic banner | ✅ |

## 03 Customers (`03-customers.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| Health / Loyalty / RFM / Communication pills with counts | Segment engine `src/lib/segments.ts` | ✅ |
| (+) drawer with 22 filters, save as filter or segment | `SavedFilter` | ✅ |
| Checkbox selection, bulk delete / issue cards, column settings | Bulk actions | ✅ |
| Import (v1 was a stub) | CSV import with mapping preview | ✅ |
| Profile tabs: Profile / Send push / Information / Feedbacks; full stat tiles; transactions table with device, balance, comment | Profile rebuild | ✅ |

## 04 Messages (5 references)
| Gap | Plan | Status |
| --- | --- | --- |
| Inbox: two-pane with counters (v1 static) | Removed in round 16 (nothing could arrive) | ➖ |
| Mailings: provider banner, disabled create until connected | Removed in round 16 (fake provider, log-only) | ➖ |
| Send push: segment rule builder + live recipient count | `countSegment` API | ✅ |
| Push automation per card: 4 presets + 9 RFM blocks, "disable all" | `AutoPushRule` preset config | ✅ |
| Custom auto-push: 13 triggers, number + unit + before/after, cards multiselect | Custom rules + test evaluator | ✅ |

## 05 Automations (`05-automations.jpg` + tour)
| Gap | Plan | Status |
| --- | --- | --- |
| Flow editor, default "Card Delivery" flow, run / duplicate / share | Removed in round 16 (log-only steps, 9 triggers that never fired); the push pages cover the real part | ➖ |

## 06 Locations (`06-locations.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| Map with pin and radius, address autocomplete, apply-to-cards chips, active toggle | Leaflet + OSM tiles, Nominatim on demand | ✅ |
| Geo-push delivery | Locations assigned to a card become `locations` + `relevantText` on the Apple pass (lock-screen message near the branch); Google dropped geo notifications | ✅ Apple (2026-12-06) |

## 07 Managers (`07-managers.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| Add-manager modal (phone, password eye, repeat) | Round 16: the log-only access e-mail became a login message to copy or send on WhatsApp | ✅ |

## 08 Settings (`08-settings-plan.jpg`, `08-settings-rfm.jpg`, `08-settings-services.jpg`)
| Gap | Plan | Status |
| --- | --- | --- |
| Payments / Buy | 🟡 No online payments by design (round 13): subscribe request (a month or a year, one plan since round 20) → owner activates with a code or on `/admin` | 🟡 |
| Services connect cards | Removed in round 16 (only flipped a flag) | ➖ |
| RFM 9 segments editor | Hidden 2026-12-20 (owner): defaults only, URL redirects to settings | ➖ |

## Reference bugs to avoid (tour)
| Bug | Silah rule |
| --- | --- |
| "Updated 7 undefined ago" | Arabic relative time helper; never render undefined/NaN |
| Placeholder text concatenated into values | Placeholders are hints only; `fillTemplate` leaves unknown keys visible and the editor flags them |
| Silently disabled scanner button on a non-activated card | Explicit Arabic reason banners |

## Still open after the tour build (SPEC.md marks the partial ones `[~]`; wallet passes and sending are `[x]` there because the code is complete and only the owner's credentials are missing)
| Item | Why |
| --- | --- |
| Apple / Google Wallet credentials | **Google: connected in production 2026-12-06** (issuer `3388000000023256076`, `wallet:preflight -- --live` → google READY; publishing access under Google's review — see `docs/rounds/CHANGES-ROUND10.md`). **Apple: live since 2026-12-07** (Pass Type ID `pass.win.silah.loyalty`, certificate until 2028-01-06; Google publishing access granted the same day). Code complete for both (rounds 4–6, e2e-tested). Installing them is one command (`npm run wallet:install`) and `npm run wallet:preflight -- --live` / dashboard «جاهزية الربط» prove Apple and Google accept them (`app/docs/WALLETS.md`); until then the PWA card is the channel |
| SMS / email / webhook delivery | Log-only (`OutboxLog`) by design until provider keys exist. **Push is real** since round 2 (Web Push / VAPID). **Account e-mail** (confirmation, reset, staff invite) is real through Resend (`RESEND_API_KEY`, since 2026-12-18) or SendGrid (`SENDGRID_API_KEY`, round 18); SMS codes (phone confirmation, two-step sign-in) are real through Twilio Verify once the `TWILIO_*` keys are installed (round 19) |
| ~~Background scheduler~~ | Done in round 2 (`src/lib/scheduler.ts`): waits park, scheduled / birthday triggers, rule pushes, promotion pushes |
| ~~PDF417 encoding~~ | Done in round 2 (bwip-js) |
| ~~Analytics IDs~~ | Done 2026-12-06: GA4 / GTM / Meta / TikTok load on the issue and card pages after a consent banner («موافق» / «رفض», remembered per merchant on the device; GPC honoured); sign-up counted once per new card. The free-form custom script stays stored-only |
| ~~Install-via-shared-link toggle~~ | Enforced since round 8: with «مشاركة بالرابط» off the customer card shows no share block and a join carrying a referral code answers 403 (stamp life and number / date formats are enforced since round 2) |
| Payments, account self-delete, avatar upload, public API docs | Out of scope locally / marked "قريباً" |
| Round 6 part E leftovers (component and query work) | Mostly closed in round 8 (`rounds/CHANGES-ROUND8.md`: kiosk dialogs, feedback box, service-worker cache, push subscription per card, prune indexes, feedback × cards loop). Still open as described: the customers list and CSV export in JS. Originally: found by the 2026-12-06 audits, not changed because the files were being restyled or the fix is a larger refactor: the customers page and CSV export still load every customer and filter in JS (`components/customers/query.ts`); push-rule evaluation (scheduler step c) still loads a merchant's customers, cards, feedback and 60 days of transactions every 15 minutes; the kiosk dialogs have no focus management or live region (`components/scanner/Kiosk.tsx`); the feedback box thanks the customer even when the post failed (`CardClient.tsx`); the service worker keeps a removed card's page and old `_next/static` assets until the cache version changes; one browser push subscription can belong to one card only (`PushSubscription.endpoint @unique`); `WalletLog` pruning by `createdAt` has no index. The `prisma` CLI in `dependencies` pulls `deepmerge-ts` / `effect` advisories (build-time only; the fix is Prisma 7, a breaking upgrade) |
| ~~Database on the server's disk (SQLite)~~ | Done in round 9 (2026-12-06, `rounds/CHANGES-ROUND9.md`): Supabase Postgres (transaction pooler for the app, session pooler for migrations and the nightly `pg_dump`), new migration baseline, the six raw statistics queries rewritten, text searches case-insensitive (`mode: "insensitive"`). Watch: free-plan pausing after 7 idle days, pooled connection limits, off-site copies of the backups (`app/docs/DEPLOY.md` › Database) |
| Plan v2 rounds 36–38 (`PLAN-2026-12-REVIEW2-FIXES.md` §3) | Round 35 (wallet state: M4, L9, M5, M3, M19, L36) is deployed (d7cb582, 2026-12-20; the owner's iPhone steps in `rounds/CHANGES-ROUND35.md` §5 still to do; review item R35-4 deferred until a live Google object exists); round 36 (scanner + kiosk: M13, L23, M14, L20, L21, L25) is **deployed** (bd21e58, 2026-12-20; `rounds/CHANGES-ROUND36.md`, the owner's tablet steps in its §5 still to do); round 37 (admin + account: M15 + L28 `planMerchantEdit`, L30 Arabic digits in authenticator codes, L26 honest SMS-down step, L31 admin sign-out ends a genuine impersonation, L34 `joinClosed` for a suspended merchant, L35 masked e-mail in the delete audit) is **deployed** (ae6ec62, 2026-12-20; `rounds/CHANGES-ROUND37.md`; the owner's 3-minute /admin steps in its §5 still to do); round 38 (deploy script with health wait + rollback, watchdog: scheduler `disabled` + Apple certificate 60 days, the scheduler-status fix) is **deployed** (ae32ba0, 2026-12-21; the new root-owned `/opt/silah/deploy.sh` installed on the owner's yes and used for two deploys; `rounds/CHANGES-ROUND38.md`). Plan v2 is complete except its after-launch list. **Round 39** (fixes from the 2026-12-21 workflow verification `REVIEW-2026-12-21-WORKFLOWS.md`: ADM-1, SCN-1, AUT-1, DASH-2, ONB-2, DASH-1, SCN-2, ONB-1, selftest assertions, docs drift) is **deployed** (608a199, 2026-12-21; `rounds/CHANGES-ROUND39.md`); its five deferred items (ONB-3, W1, W2, AUT-2, AUT-3) and the 41 findings of the second hunt (`REVIEW-2026-12-21B-HUNT.md`) are **round 40, deployed 2026-12-21 (9fa4bbb)** (`rounds/CHANGES-ROUND40.md`; new root `deploy.sh` and the Caddyfile body limit installed the same day). Nothing is deferred (CLAUDE.md rule 18). The third hunt (`REVIEW-2026-12-21C-HUNT.md`, 42 findings: accessibility, time, performance at growth, authorization, data lifecycle, wallet protocol, unusual input) is **round 41, deployed 2026-12-21 (530064c)** (`rounds/CHANGES-ROUND41.md`); its one live check (Google keeps ≤ 9 messages, WALLETPROTO-4) waits for the first Android customer. The QA retest of 2026-12-20 (`REVIEW-2026-12-20-QA2.md`): its quick group is **round 36b, deployed 2026-12-20** (SIL-04 copy, SIL-06 activation feedback, SIL-07 refresh on return, SIL-11 tour controls, SIL-01 `/seen` hardening, SIL-03 server assertion, SIL-12 caption; `rounds/CHANGES-ROUND36B.md`); the two owner decisions SIL-02 / SIL-10 stay open. Round 35 leaves `installedVia` as the one-word channel for counts, segments, exports and `stats.ts` (a card in both wallets counts once, as Apple); the Google void path cannot be exercised against Google from the test server (its API refuses the throw-away keys) |
| External QA report 2026-12-20, two owner decisions (`REVIEW-2026-12-20-QA.md` §2) | **SIL-02:** a prepaid (multipass) card issues the full package at self-join, before any payment; proposed: a «بانتظار الشراء» marker that the scanner activates (with round 35 M3 / round 36). **SIL-10:** joins on the landing «جرّبها» cards create real customers of the showcase merchant, unlabelled and never cleaned (10 in the week before the report); proposed: a demo label, a phone-only form and a retention of 7 days. Everything else in that report is fixed (round 34b) or by design. The QA footprint itself (two QA merchants, the owner's test account «a», two QA customers on the showcase) was deleted through /admin on 2026-12-21 with the owner's yes: production holds 1 merchant, 4 customers, 4 cards |
| Dashboard data loading at scale | The weekly summary and `dashboardStats` count in SQL since 2026-12-06 (`rounds/AUDIT-R7.md`); the customers list still loads every customer of the merchant per view (a job of its own, see AUDIT-R7 §6); the scheduler's stamp-pass refresh and rule evaluation are capped and staggered per tick since round 8 |
| ~~Geo-push~~ | Done 2026-12-06 on iPhone: locations assigned to a card become `locations` + `relevantText` on the Apple pass (see 06 Locations above); Google Wallet dropped location notifications |
| ~~Inbound automation webhook secret~~ | Done 2026-12-06: `POST /api/automations/hook/{id}` needs `?token=` (or `x-silah-token`), derived from the id and `AUTH_SECRET`; shown in the editor |
| ~~Database indexes on foreign keys~~ | Done 2026-12-06: migrations `20261206080044_fk_indexes` + `20261206124846_fk_indexes_2` (32 `@@index` declarations in the schema, on every queried foreign key: `Transaction(customerCardId, createdAt)`, `Transaction(merchantId, createdAt)`, `Transaction(managerId)`, `CustomerCard(cardId / customerId / referredById)`, `OutboxLog(merchantId, createdAt)`, `AutomationRun(merchantId / automationId)`, `merchantId` on the other per-merchant models), then `20261206124846_fk_indexes_2` after a query audit: `Feedback(merchantId, createdAt)` + `Feedback(customerId)`, `InboxMessage(merchantId, createdAt)` (lists are always ordered by `createdAt`). Rounds 5–6 added `PushSubscription(customerCardId)`, `Transaction(merchantId, kind)`, `ConsentRecord`, `AuthToken` |
