# Screen map of the reference app (toured 2026-12-05)

Read-only tour of the logged-in dashboard. Nothing was saved, created or changed.
Screenshots are in `reference/screens/`. They are for layout reference only: our version uses its own name, logo, colours and copy.
Screens with personal data (personal settings, API key) were not saved.

## Layout shell
- Dark top bar: logo left, "Hi, <name>" with company switcher, then bell, info, language, account icons on the right.
- Narrow icon sidebar on the left: Dashboard, Cards, Customers, Messages, Automations, Locations, Managers, Settings.
- Dark sub-bar under the top bar with pill tabs for the current section.
- Light grey content area, white cards with thin borders, black primary buttons, small grey uppercase table headers.
- Floating "Tour" button and chat bubble bottom right.
- Many pages have a phone mock-up on the right that previews the card or push message live.
- First-login modal: "Tell us about your company" with a Google Map search to auto-fill company details, Skip / Next.

## Pages
| Route | Screen | What's on it | Screenshot |
| --- | --- | --- | --- |
| `/` | Dashboard | Period filter (Today, 7 days, 4 weeks, 6 months, 12 months, month to date, custom). Revenue / Visits chart toggle with gross, loyalty and referral revenue; new visits, repeat visits, referrals. KPI tiles: gross revenue, loyalty revenue, customer lifetime value, ROI ("each $1 generates $X"). Collapsible sections: Finance (total revenue split by repeat / new / referral / unknown, added revenue, average order value), Visits, Performance, Program members, Reputation management, Customer segments (RFM), Points analytics, Referral analytics, Real timeline. | 01-dashboard-*.jpg |
| `/cards` | Cards → Templates | Grid of card programs with Active badge; "Create card" tile with Template / From scratch. | 02-cards-templates.jpg |
| `/cards/promotions` | Cards → Promotions | Table: name, description, status, date, customers count, usages count, revenue. "Create promotion". | — |
| `/cards/settings` | Cards → Settings | Birthday bonus rule: oldest program, card with last transaction, selected program, or all programs. | 02-cards-settings.jpg |
| `/cards/create` | Card builder | Top bar: card name field, step pills Card type → Settings → Design → Information, "Save and preview", QR icon. Step 1 grid of 8 types with tags (Stamp, Reward, Membership, Discount, Cashback = "High retention"; Coupon, Multipass, Gift = "Best for acquisition"). Right: phone preview of the card (stamps grid, "stamps until reward", "available rewards", barcode), Apple / Watch / message preview toggles, Inactive badge, Activate button, "max 10 cards before activation". Steps 2–4 not opened (would risk saving a draft); their fields are in FEATURES.md from the docs. | 02-card-builder-type.jpg |
| `/clients` | Customers | Tabs Customers / Feedbacks. Export, Import, Add Customers. Tiles: customers total, cards installed, card transactions, feedback rating (stars). Filter chips: My filters, My segments, Health, Loyalty, RFM segments, Communication. Actions menu + search. Table: user name, created, birthdate, phone, feedback rating, UTM, device, customer's cards, segment, custom fields. Page size 10/20/50/100. | 03-customers.jpg |
| `/mailings/inbox` | Messages → Inbox | Three panes: folders (your conversations, favourites, sent, received, opened, unread, replied with counts), conversation list, conversation, details. | 04-messages-inbox.jpg |
| `/mailings` | Messages → Mailings | Tiles: customers in base, Push "Free", SMS balance, email balance. Banner to connect SMS / email provider. Table: name, created, recipients, mailing type, status. | 04-messages-mailings.jpg |
| `/mailings/push` | Messages → Send push | Pick card, all customers or a segment, recipient count, schedule toggle, message, Send, history. Phone lock-screen preview. | 04-messages-send-push.jpg |
| `/mailings/auto-push` | Messages → Push automation | Pick card, then preset automatic pushes (special occasions, feedback, win-back). | 04-messages-push-automation.jpg |
| `/mailings/user-push` | Messages → Custom auto-push | Rule builder: trigger + delay + message. Triggers: become RFM segment, status card upgrade, number of bonuses reached, expiring bonuses, card period expired, card install, review sent, referral added, number of rewards reached / used, number of stamps reached, expiring stamps, reminder about next visit. | 04-messages-custom-auto-push.jpg |
| `/automations` | Automations | Table: name, created, number of triggers, status ("Need configuration"), actions edit / run / duplicate / share / delete. "Create automation". A default "Card Delivery" automation exists. | 05-automations.jpg |
| `/locations` | Locations | Geo-push within 100 m, plan limit (10 locations), "Add location", phone preview. Geo-push iOS only. | 06-locations.jpg |
| `/managers` | Managers | Scanner App link, Download report, Add manager. Table: user name, created, notes, location, status. | 07-managers.jpg |
| `/settings` | Settings → Plan | Current plan, price, next payment date, days left, Extend. Plan cards Start $19 / Grow $35 / Business $69 per month (annual), with limits on active cards, scanner logins and geo locations. Full comparison table, payment period, Buy. Payments history. | 08-settings-plan.jpg |
| `/settings/personal` | Personal settings | Avatar, first / last name, contact info, company name, email, phone with country code, password, date format, country, language, timezone, currency, company category, Save, Delete account. | (not saved: personal data) |
| `/settings/integrations` | Integrations | Plan integration count, API key with Copy, active apps table (name, template ID, accrual rule, delivery channels). | (not saved: shows API key) |
| `/settings/services` | Services | Connect cards for Twilio SMS, Mailgun, Custom SMTP, Telegram Bot, Resend. | 08-settings-services.jpg |
| `/settings/webhooks` | Webhooks | Table: URL, status, events count. Add webhook. | — |
| `/settings/rfm-segments` (hidden since 2026-12-20, defaults only) | RFM | 9 segments (Need attention, Loyal-Regular, Champions, At risk, Medium, Growths, Sleeping, Doubtful, Beginners), each with frequency from/to and recency from/to, Save. | 08-settings-rfm.jpg |
| `/settings/notifications` | Notifications | Weekly stats report by email / Telegram; customer transactional emails. | — |

## Not toured
- Card builder steps Settings, Design, Information (only reachable via Continue, which may save a draft).
- Scanner app (`/scanner-app/login`, needs a manager login).
- Customer-facing card install page (needs an active card).

## Added after the hands-on tour (2026-12-05, see `reference/app-tour/notes.md`)
The "Not toured" screens above were later opened with a test account. Their full field lists are in `reference/app-tour/notes.md`. Silah's routes:

| Screen | Silah route |
| --- | --- |
| Builder steps 1–4 (type, settings, design, information) | `/dashboard/cards/new`, then `/dashboard/cards/{id}/edit?step=…` |
| Save & preview modal (QR, short link, PDF poster, marketing kit, activate) | Opened from the builder's top bar |
| Templates gallery (industries, category filter) | `/dashboard/cards/templates` |
| Short link | `/c/{slug}`, which redirects to `/join/{slug}?utm_source=qr` |
| Issue page (form fields, country picker, device-specific button, consent, info/privacy/terms modals) | `/join/{slug}` |
| Push opt-in page | Removed in round 17 (redirects to the card) |
| PWA card + details (back of card) + install guide | `/app/{serial}` (serial `NNNNNN-NNN-NNN`) |
| Scanner: login, home, search alert, card screen, menu, settings, kiosk | `/scanner` |
| Customer profile tabs (profile, send push, information, feedbacks) | `/dashboard/customers/{id}` |
| Automation flow editor (20 triggers, 10 actions) | Removed in round 16 (redirects to «أتمتة الإشعارات») |
