# Hands-on app tour notes (2026-12-05)

## Onboarding
- Modal "Tell us about your company": map with search box, select marker, Skip / Next.
- Floating "Tour" button + chat widget bottom-right. Header: greeting + account dropdown, "Current card" switcher, bell, info, language, profile.

## Cards > Templates
- First tile "Create card" with buttons Template / From scratch. Then ~115 industry templates (ATV rental … Water delivery), each a phone preview of a stamp card with themed photo strip + themed stamp icons, and "Open". Category filter "All".
- Opening a template -> create page with template prefilled.

## Builder
- Top bar: card name input*, stepper Card type — Settings — Design — Information, (?) help, "Save and preview", QR icon. Right pane: live phone preview, status pill Inactive/Active, platform toggles (Apple / Android / push preview), "Activate" button + note "max 10 cards issued before activation".
- First Continue creates a draft: /cards/{id}/edit/settings. Autosave on change; validation errors inline red + orange toast.
### Step 1 Card type: 8 tiles: Stamp, Reward, Membership, Discount, Cashback (badge "High retention", green); Coupon, Multipass, Gift (badge "Best for acquisition", blue).
### Step 2 Settings (Stamp card)
- Barcode: PDF417 / QR / none.
- Reward program: Stamps (manual) / Spend ([amount] = [N] stamps) / Visit ([1 visit] = [N] stamps + "max 1 check-in per day").
- Rewards rows: name*, type (Order amount OFF / Order % OFF / Custom), value, trash; multiple tiers.
- Happy hours: multiplier ×1.5, from/till, days Mon..Sun.
- Create promotion modal (tabs Setup/Preview): name*, description, custom fields (type + name/value), push at start (datetime + text + active) and at end, image 960×252*, date from/to*, limit per member, max global usages.
- Card expiration: Unlimited / Fixed term / Fixed term after issuing. Stamp life: Unlimited / Fixed after earned.
- Locations list / Add location. Card language, date format, thousands/decimal separators.
- Toggles: purchase amount required in scanner; comment required when crediting.
- Issuing form table: Field type (First name/Last name/Phone/Email/Date of birth/Text/URL/Date/Number/Photo) | Field name | Required | Unique | trash; Phone unique by default; Add field.
- UTM links: source name, welcome stamps, expiry override.
- Phone mask country. Privacy consent text* + full text*.
- Google Wallet button toggle; PWA install button toggle.
- Issue limit (0=unlimited); install via shared link toggle; daily stamp accrual limit; stamps on issue; birthday stamps; analytics ids.
### Step 3 Design
- Stamp count circles 1..30. Active/inactive stamp: searchable icon library or PNG upload (min 200×200, ≤3MB).
- Logo 480×150, Icon 512×512, strip background 1125×432.
- 7 colours (swatch + hex): card bg, text, stamp bg, outline, active stamp, inactive stamp, strip bg. Live preview.
- On-card field labels ("Stamps until reward", "Available rewards"). Toggles: show logo / bg colour on issuing form.
### Preview modes
- Apple: storeCard layout (logo/name header; strip image with 2×5 stamp grid; two fields; barcode box "tap ••• for details").
- Android (Google Wallet): rounded card, circle logo + name, headline, two fields, barcode with number, hero image with stamps.
- Notification: lock-screen bubble "BRAND · now / text".
### Step 4 Information (emoji picker on text inputs)
- Description*, How to earn*, Company name*, Reward details*.
- Earned stamp message* (must contain {#}), Earned reward message* (sent as pushes).
- Multi rewards "3,5,7"; auto-redeem Yes/No.
- Referral: Active/Inactive; trigger first visit | card issue; stamps for referrer 0–10 and new customer 0–10 (pills).
- Active links rows (URL/Phone/Email/Address + link + text). Buttons under card toggle. Feedback (review) links. Post-install redirect link (Apple only).
- Terms* (auto-numbered), link to full T&C. Issuer: company, email, phone with country.
- Finish -> toast "Card updated", stepper green, Preview modal: big QR, short link + copy, Download PDF poster, Download marketing kit, Activate card, Close. Header QR icon reopens it.

## Customer side
- Short link -> issue page with utm_source=qr.
- Issue page: bg = card colour; title = description; strip with stamps; white rounded form (fields from step 2, phone country picker, DOB dd/mm/yyyy segments; filled fields get accent border). Button by device: iPhone "Add to Apple Wallet", Android "Add to Google Wallet", else "Install on Home screen" (PWA). Note that tapping checks all boxes. Checkboxes: terms; marketing consent (pre-checked). Footer: copy link; Card information / Privacy / Terms modals.
- Then push page: "Enable push notifications?" + sample bubble, Enable / No thanks.
- Then PWA card page: dark, "Enable notifications" top, wallet-style card (name, valid until ∞, strip, fields, barcode), "Details"; bottom sheet install prompt + how-to guide modal with step images.
- Details (back): mini card + description + "updated X ago"; Referral "Share card"; expiry; accrued stamps; accrued rewards; unused rewards; how to earn; reward details; terms; customer fields; card name; serial; "Card created with Silah"; Back; Remove card; Add to Home Screen; install guide.
- Serial format NNNNNN-NNN-NNN. Phone unique per card.

## Customers
- Sub-tabs Customers | Feedbacks. Buttons Export, Import, Add customers.
- KPI tiles: total customers, cards installed, card transactions, feedback rating.
- Filter chips: My Filters, My Segments, Health, Loyalty, RFM, Communication, (+), settings. Each chip expands coloured pills with counts:
  - Health: not installed | unknown gender | empty birthday.
  - Loyalty: installed | Apple Wallet | Wallet passes | Google | PWA.
  - RFM: Beginners, Growths, Champions, Sleeping, At risk, Need attention, Doubtful, Medium, Loyal-Regular.
  - Communication: birthday today | birthday next 30 days.
- (+) drawer with 22 filters: card balance, device type, serial, card status, UTM source/medium/campaign, stamps balance / available visits, registration date, email, gender, name, phone, available rewards, number of stamps, birthday, bonus balance, expiry date, last visit date, number of visits, purchase amount. Save as filter or segment.
- Actions on selected rows: Delete customers, Issue cards. Search, column settings.
- Columns: checkbox, name (initials avatar), created, birthdate, phone, rating stars, UTM chip, device chip, customer's cards chip, segment, custom fields, details. Pagination 10/20/50/100.
## Customer profile tabs: Profile | Send push | Information | Feedbacks
- Profile: name tile + registration date; card chips; stat tiles (some with +/− manual adjust): LTV, stamps earned, total visits, rewards earned, rewards available, rewards redeemed, last stamp, last reward earned/redeemed, stamps balance, referral stamps, segments, rating, status, serial, device, expiry, UTM, issue date, custom fields, promotions, install link, referral link.
- Last transactions table: date/time, device, event (card installed / stamp added / reward redeemed), amount, balance, purchase amount, manager, charging device, comment, details.
- Send push: card select, schedule, message, Send, live preview.
- Information: edit form, Save / Delete.

## Managers
- Header: Scanner App link, Download report, Add manager.
- Table: name, created, notes, location, status.
- Add manager modal: full name*, email*, phone*, password* (min 6, eye), repeat*, location, notes, "send access by email" toggle.

## Scanner app (mobile PWA): top bar camera icon / logo / menu
- Home: "logged in as name/email/phone", hint, huge dark "Scan" tile (camera QR/PDF417), outlined "Search customers".
- Search: iOS-style alert (serial, name, phone or email), live result card, Cancel / Find.
- Card screen: customer name, stamp strip, segmented Add | Redeem, big stepper (− N +), action button ("Add stamps" / "Add visits" / "Redeem rewards"), purchase amount + comment inputs when required. Sections: customer info; card info (active stamps, available rewards, last reward, last accrual, expiry, install date, serial, app type).
- Menu: Home, Kiosk mode, Settings, Logout. Settings toggles: vibration, beep, show result, copy to clipboard.
- Kiosk: start, camera access, delay between repeats (default 10 s), per-card "auto-accrue visits" (self-service tablet).

## Messages (sub-tabs Inbox | Mailings | Send push | Push automation | Custom auto-push; right pane live lock-screen preview)
- Send push: card select; "all customers" | "selected segment" (field, operator, value) + live "N customers will receive"; schedule; message; Send; History table.
- Push automation per card: "Disable all" + blocks with toggle, message, delay, Save: Feedback request (hours after stamp, default 1); Next visit reminder (days after last stamp, default 28); Birthday (days before, default 2, needs DOB field); Referral reminder (hours after issue); 9 RFM segment-change blocks (hours after change).
- Custom auto-push: trigger (13): became RFM segment, status upgrade, bonuses reached, expiring bonuses, card expired, card installed, review sent, referral added, rewards reached, rewards used, stamps reached, expiring stamps, next visit reminder. Fields: name, message, number + unit (days/hours) before/after, cards multiselect. Saved list below.
- Mailings: "Create mailing" disabled until provider connected; tiles customers / free push / SMS balance / email balance; orange banner to connect provider; table name, created, recipients, type, status.
- Inbox: two-pane; counters favourites/sent/received/opened/unread/replied.

## Automations
- List: create button; columns name, created, triggers count, status pill ("needs configuration" red / active); row actions edit, run, duplicate, share, delete. Default "Card Delivery" automation pre-created per account.
- Create modal name -> canvas (dotted bg, zoom, name field, history, run, back; red "configure" banner when incomplete).
- Trigger drawer (20): customer created, customer deleted, birthday today, card installed, card expired, card deleted, card issued, card scanned, coupon redeemed, review left, stamp count reached, points count reached, rewards count reached, used rewards reached, moved to RFM segment, inbound webhook, expiring stamps, expiring bonuses, manual, scheduled.
- Node: icon on top edge, title, summary, enable toggle, menu (Edit / Add after / Delete); orange required-fields warning.
- Actions drawer: Wait, Condition (Yes/No), Send email, Send SMS, Send push, Accrue, Redeem, HTTP request, Meta conversion, Change card expiration.
- Placeholders {customerFirstName} {brandName} {templateName} {issueCardLink}; missing ones flagged.
- Card Delivery flow: card issued -> wait 5 min -> if not installed -> email + SMS -> wait 1 day -> check -> reminder -> wait 2 days -> reminder -> wait 3 days -> reminder -> wait 3 days -> final. (Write our own Arabic copy.)

## Locations
- Badge "geo-push within 100 m"; plan quota text; Add location toggle.
- Card: active toggle, name, address autocomplete, lat/lng, map with pin + radius circle, apply to cards chips, push message, Add. Preview + note "iOS only".

## Dashboard
- Period chips: today, 7 days, 4 weeks, 6 months, 12 months, month to date, custom. Sticky.
- Hero: date title, toggle Revenue | Visits; metrics gross / loyalty / referral revenue + hourly line chart; right column new visits, repeat visits, referrals.
- KPI row: gross revenue, loyalty revenue, CLV, ROI "1 SAR -> X SAR", each with % change pill.
- Collapsible sections: Finance (revenue breakdown, added revenue donut, investment, ROI, AOV), Visits (totals + trends), Performance, Program members (age by gender bars, gender donut, top 5), Reputation, RFM, Points, Referral, Real timeline. Empty state "not enough data yet". Skeleton loaders.

## Reference bugs to avoid
- "Updated 7 undefined ago"; placeholder text concatenated into values; silently disabled scanner button on non-activated card.
