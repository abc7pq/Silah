# Round 17B: full review and fixes (2026-12-12)

The owner asked to "evaluate everything and critique everything; then pause and reflect, and subsequently work to
improve everything". This round is that review: five areas checked in parallel (security, core logic, leftovers and
honesty, UX and Arabic copy, operations), every finding checked against the code before acting, then the safe fixes.
Rounds 18 (real e-mail) and 19 (Twilio) are unchanged and still wait for the owner's accounts.

## 1. Evaluation

**Overall:** no high-severity problem. Tenant isolation holds everywhere (every dashboard action and merchant API is
scoped to the signed-in merchant); sessions, the admin area (bcrypt + TOTP), cross-site protection, idempotent scanner
writes, undo, Riyadh dates, locked accounts and the `extra` write rule are solid. The weak spots were broken states on
the customer pages, claims the product cannot keep, and a few logic edges.

### Operations (checked by hand)

| Item | State |
| --- | --- |
| TLS, headers | Let's Encrypt until 2027-03-06; HSTS, CSP frame-ancestors, nosniff, Referrer-Policy, Permissions-Policy |
| Server | SSH keys only, ufw (22/80/443), fail2ban, 16 non-security package updates, memory and disk fine |
| Backups | 9 nightly dumps on the server, PC copy task works when the PC is on |
| Logs (24 h) | only bot junk and one Apple «spurious push» (see O1) |
| Dependencies | 4 "high" = the known Prisma CLI chain (`effect`), not used at runtime; fixed by the Prisma 7 upgrade |
| O1 (Low-Medium) | Deleting a merchant voids Google passes, but an iPhone that comes back for the voided pass finds nothing, so the old card stays in Apple Wallet until removed. Fix needs a "void tombstone" (DB change) → owner decision |

### Findings and what happened to each

Severity: M = medium, L = low. "Fixed" = in this round's code; "Owner" = needs a decision; "Open" = recorded.

| # | Area | Finding | Sev | Status |
| --- | --- | --- | --- | --- |
| 1 | Logic | `SCHEDULER_DISABLED` only stopped the interval: a «إرسال الآن» on the PC ran production jobs with the PC's keys (each push 401 → five failures deleted the customer's real subscription) | M | Fixed: a disabled scheduler refuses every tick unless `SCHEDULER_MANUAL_TICKS=1` (the server's private test instance) |
| 2 | Logic | A failed «تفعيل» on a second, unsupported browser deleted **all** the card's push subscriptions (the customer's phone stopped receiving) | M | Fixed: only that browser's answer is recorded |
| 3 | Logic | Resuming a paused card offered the test wipe (default on) and zeroed real balances of customers who joined in test mode | M | Fixed: the wipe is only for the first activation (server and both dialogs) |
| 4 | Logic | A push written to one customer from their profile ignored marketing consent (all other pushes check it) | M | Fixed: refused without consent, and re-checked when a scheduled one is sent |
| 5 | Security | Anyone could lock the owner out of `/admin` by failing logins with any e-mail (the account-wide counter ignored the typed address) | L | Fixed: keyed by the typed e-mail; per-address limits stay |
| 6 | Logic/Sec | Typing a phone number on the join page from any device restored a card the customer had removed | L | Fixed: only on the device that held it (and the write bumps `version`) |
| 7 | Logic | A mistyped purchase in amount mode could add thousands of stamps (and rewards) in one tap | L | Fixed: at most 1,000 stamps per operation, with a clear message |
| 8 | Logic | A renewed multipass counted the next visit as a new customer (stats, RFM, referral check) | L | Fixed: a card ever visited is never "new" again |
| 9 | Logic | Undone stamps still fired automatic pushes (feedback, stamp thresholds) | L | Fixed: undone operations are excluded |
| 10 | Honesty | «تذكير الإحالة» went to every new customer, promising "a stamp per friend", even with referral off | M | Fixed: only for cards with referral on (and a plan that has it); honest wording |
| 11 | UX | A membership joined from the link showed the red «انتهت صلاحية هذه البطاقة» and hid the wallet buttons (it means "waiting for activation") | M | Fixed: amber «عضويتك بانتظار التفعيل…», wallet buttons shown |
| 12 | UX | Customers with the card in Apple/Google Wallet were told to turn notifications on / add to the home screen; the dashboard counted them as not agreeing | M | Fixed: no web-push bar or home-screen buttons for wallet cards; the tile «تصلهم الإشعارات» counts wallet cards |
| 13 | UX | iPhone/Android customers with a live wallet saw three competing calls to action | M | Fixed: the wallet button is the only one (no web-push bar, no install sheet) |
| 14 | UX | Expiry text spoke of stamps on every card type; customers saw merchant test-mode details; the limit message said "ask the staff" | L | Fixed: neutral expiry text; «بطاقة تجريبية: قد يُصفَّر رصيدها…»; «اطلب من صاحب المتجر» |
| 15 | UX | The web-card join button said «تثبيت على الشاشة الرئيسية» (nothing is installed) and was white on cream/pink backgrounds | L | Fixed: «احصل على بطاقتي»; teal on any light background |
| 16 | UX | Bold Arabic clipped the dots under «ي» (customer card, scanner, join header, mobile bar) | L | Fixed: `leading-[1.6]` on 14 spots |
| 17 | UX | Mobile bottom bar: 8 columns for 7 items | L | Fixed: 7 |
| 18 | UX | «مجاني!» on pages that need a paid plan; paused cards called «تجريبية»; «RFM» as a tab name; the wallet page showed merchants APNs / .pkpass / "signed with your certificate" | L | Fixed: badges removed («بلا تكلفة رسائل» on send), «موقوفة», «شرائح العملاء», a plain explainer (technical one for the owner only) |
| 19 | UX | Revenue, ROI and customer value stay at 0 when cashiers never type the amount | M | Partly: the dashboard now says why and how to fix it. Making the amount field more prominent in the scanner is an owner choice |
| 20 | UX | Builder number fields had no accessible name; cashiers at /login got only "wrong password"; no word on how staff recover a password; new-phone customers had no way back | L | Fixed |
| 21 | Honesty | Landing: high ratings "routed to Google, low ones to you first" and "instant alert for low ratings" (neither exists); CSV import "with their stamps or balance" (it imports name/phone/e-mail/birthday/gender); "Arabic templates" for manual pushes (none); per-branch message (iPhone only); per-staff permissions (Business only); «تصدير Excel» (CSV); membership "renewal notice" | M | Fixed: every one reworded to what is true, with plan conditions where they apply |
| 22 | Honesty | The promotions page's quick form made promotions with no card and no pushes (customers never saw them); texts still promised images and limits | M | Fixed: the page lists promotions and links to each card's settings, where a promotion has its pushes; the server stores only the pushes |
| 23 | Honesty | One join reply said "the new card was added to your account" when nothing was created | L | Fixed |
| 24 | Dead code | Settings branches for removed pages, the automation hook token, an API key made at every sign-up, the `status_upgrade` event, `@xyflow/react`, promotion image thumbnails | L | Fixed (removed) |
| 25 | Docs | SPEC, README, GAPS, SCREENS, FEATURES, HOW-THEY-WORK described removed features as present (automations, inbox, API key, Apple "still open", placeholder prices) | L | Fixed |
| 26 | Legal | **The privacy policy says data is shared with no one**, but hosting (Hetzner), the database (Supabase, Frankfurt) and the owner's Telegram alerts (lead and merchant name, phone, e-mail) receive it. The terms say changes are announced "by e-mail" (none is sent yet) | M | **Owner**: text drafted in §3 |
| 27 | Security | Kiosk mode is enforced only by the browser: someone who reaches the kiosk tablet's browser can call the scanner API without the kiosk flag (redeem, search, unmasked data) | M | **Owner/design**: a server-side kiosk session; meanwhile lock the tablet (iPad Guided Access) |
| 28 | Security | The barcode carries the card serial, which is also the card's key: a staff member without «رؤية بيانات العملاء» can open `/app/{serial}/details` (full name, birthday) or remove the card | M | **Owner/design**: a separate scan code in the barcode (changes every pass) |
| 29 | Security | A few lookups confirm a serial exists without the serial guard (join `?ref=`, scanner "other business", feedback, wallet image); unlimited scanner lookups | L | Open (impractical today with ~10^12 serials) |
| 30 | Logic | Wallet lock-screen messages are queued in memory: a restart mid-send or >5,000 wallet holders loses some, and the job is marked done | M | Open (needs durable message jobs; fine at today's volume) |
| 31 | Logic | "Reached N points/rewards" rules fire again on later visit days; three writers credit stamps with slightly different reward rules; a locked merchant's scheduled push shows "sent" but is dropped | L | Open |
| 32 | Dead code | The automation engine still runs lookups on every scan and every scheduler tick, though no flow can exist | L | **Owner**: delete it as a unit (engine, events, scheduler steps, seeds, its test) |
| 33 | Security | No `script-src` in the CSP; stateless logout (no "sign out all devices" for merchants); staff e-mails unique across all businesses; phone not verified at join | L | Open (phone OTP comes with round 19) |

## 2. Reflection

- The core works and is well built; most of what hurt was **presentation**: pages that told customers something false
  (expired membership, "turn on notifications" for wallet users) or told merchants something the product does not do.
  Those were cheap to fix and matter most, so they went first.
- The logic fixes are all small guards at the edge (who may restore, when to wipe, what to send to whom). None changes
  the data model, so they are safe to deploy and easy to undo.
- Things that change the design (kiosk sessions, a separate barcode code, voided-pass tombstones, durable wallet
  messages, deleting the engine) and anything legal are **not** done here: they need the owner's call, and some
  (barcode, tombstones) touch every pass in customers' wallets.
- One fix changes how the server's tests run: `SCHEDULER_MANUAL_TICKS=1` on the private :3101 instance
  (`app/docs/DEPLOY.md`). The PC must never set it.

## 3. Decisions for the owner

1. **Privacy policy text (PDPL), replace the sharing sentence with:**
   «نستضيف البيانات لدى مزوّدي خدمات يعالجونها نيابةً عنا فقط: خوادم Hetzner (ألمانيا) وقاعدة بيانات Supabase (فرانكفورت)،
   ويصل إلى صاحب المنصة عبر Telegram تنبيه بطلبات التواصل والاشتراك وإعادة تعيين كلمة المرور (الاسم والجوال والبريد). ولا
   نبيع البيانات ولا نشاركها مع غير هؤلاء إلا بطلب من جهة رسمية مختصة.»
   And in the terms: «نبلغك بالتعديلات الجوهرية عبر لوحة التحكم» (until e-mail is real in round 18).
2. **Kiosk mode** (finding 27): build a server-side kiosk session (earn only, code lookups only, a password to leave)?
3. **Barcode code** (finding 28): put a separate scan code in new passes' barcodes (existing passes keep working)?
4. **Apple voided passes** (O1): keep a short "void" record so iPhones of a deleted merchant's customers show the card
   as void?
5. **Delete the automation engine** (finding 32)?
6. **Revenue** (finding 19): show the purchase-amount field directly under «أضف ختمًا» in the scanner (optional), so the
   revenue numbers fill in?
7. **Membership type:** kept in round 17 (it works); confirm or hide.

## 4. Verification

- PC: `npx tsc --noEmit` and `npx eslint src tests next.config.ts` clean.
- Local (dev server on the production database, read-only page loads): landing shows the new review, geo and import
  wording; `/login` shows the staff hint; an Apple Wallet card and a Google Wallet card of the showcase show no
  web-push bar and no home-screen buttons on the card or details page; `/join/demo-membership` renders. The dashboard pages (promotions, messages, wallets) are covered by the server e2e run.
- Server (copy of the live checkout + this round's patch in `/opt/silah/rv`, private server on :3101 with
  `SCHEDULER_MANUAL_TICKS=1`, Telegram unset):
  unit tests all 9 files passed; desktop e2e **85 passed / 0 failed / 2 skipped** (7.2 min). Afterwards the copy, :3101
  and the temp files were removed.
