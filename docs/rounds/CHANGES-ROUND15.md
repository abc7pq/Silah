# Round 15: small UX items from the QA report (2026-12-08)

The source is the low / UX list of the owner's QA report of 2026-12-08 (13 items in round 1, 12 in round 2). Round 14
had already done L1 (lead hint vs error), L2 (lead modal layout) and round-2 item 1 (scanner login method). Each item
was checked against the code first.

## 1. Evaluation

| Item | Verdict | Notes |
| --- | --- | --- |
| L3 / L4 join form: one error at a time, far from its field; the box moved the button | Real | |
| L5 birthday year 1800 | Partly real | The server already refused years before 1900 with an unclear message; the form accepted anything. |
| L6 landing phone «القهوة السادسة · 2 من 5» vs the 10-stamp demo | Real | The demo card is production data (showcase merchant), so the landing mock was changed to match it. |
| L7 demo join page: tiny logo, last stamp over the cup | Real | A wordmark logo was squeezed into a 40 px square; empty stamps were 35% opaque on photos. |
| L8 signed-in visitor sees «دخول / ابدأ مجانًا»; `/forgot-password` open while signed in | Real | |
| L9 / round-2 3 no phone at sign-up, phone «*» in settings but never asked | Real | |
| L10 «الأختام المكتسبة» 0 after a manual +50 | Real (label) | The tile counts scanner stamps only. |
| L11 business refusals answered 200 `ok:false` | Real | |
| L12 sign-up reveals registered e-mails, rate-limit it | Already done | 20 sign-ups per address per hour, counted before the e-mail check. |
| L13 HSTS without `includeSubDomains` | Real | |
| Round-2 2 personal settings autofill | Real | |
| Round-2 4 `businessType` not validated | Real | |
| Round-2 5 CSV import drops bad cells silently | Real | |
| Round-2 6 CSV export dates in UTC | Real | |
| Round-2 7 birthday formats differ | Real | Server accepted both; the dashboard hints said dd/mm only. |
| Round-2 8 staff phone stored as typed | Real | |
| Round-2 9 locations: latitude message, radius box, badge, «نشط» vs «لا يعمل» | Real | |
| Round-2 10 unknown `{variables}` still sent | Real | |
| Round-2 11 «مثبتة في المحفظة؟ لا» double negative | Real | |
| Round-2 12 inbox empty state clipped | Real | |

## 2. What was done

- **Join form (L3, L4):** every invalid field gets its own message under it, all at once; the consent error sits under
  its checkbox. The shared box now carries only server answers. Focus goes to the first invalid field.
- **Birthdays (L5, round-2 7):**
  - Join form and `/api/issue`: a birthday more than 110 years back is refused with «سنة الميلاد غير منطقية…»
    (`checkDmy` reason `old`).
  - New `lib/birthday.ts` (`normBirthday`, `importCellProblem`, client-safe) is the one dashboard rule: dd/mm,
    dd/mm/yyyy or yyyy-mm-dd, a real day, a year within 110 years. Add customer, profile edit and import all use it, and
    every hint says «يوم/شهر أو يوم/شهر/سنة».
- **Landing vs demo (L6):** the hero phone and the counter sticker now show the demo card: 10 stamps, «القهوة العاشرة
  علينا», 4 of 10. The scanner mock says «4 من 10».
- **Demo join page (L7):** the header logo keeps its own shape (`BrandMark wide`, up to 3.5× as wide as tall); empty
  stamp circles on a photo are 65% opaque, so the photo no longer shows through them.
- **Signed-in visitors (L8):** a script-readable hint cookie `silah_in=1` is set beside the session and removed on
  sign-out (it carries nothing else and is never trusted for access). The landing header and mobile menu show
  «لوحة التحكم» instead of «دخول / ابدأ مجانًا». `/forgot-password` redirects a signed-in owner to the dashboard.
- **Phone at sign-up (L9, round-2 2, 3, 8):**
  - Sign-up has an optional «رقم الجوال» (to call before the trial ends).
  - `storedPhone()` in `lib/phone.ts` stores owner and staff phones as `+<digits>` (Saudi local forms made
    international) and refuses broken numbers; staff phones are shown as «+966 50 000 0009».
  - Personal settings: «الجوال» is no longer marked required, has `autocomplete="tel"`, and a hidden `username`
    field tells password managers whose password it is.
- **Stats (L10):** the tile is now «أختام الزيارات» with «بدون التعديلات اليدوية».
- **HTTP codes (L11):** a refused scanner action or undo answers **422** with the Arabic reason. The scanner shows the
  message for any status below 500 and its offline queue still retries only 409 «busy».
- **HSTS (L13):** `max-age=31536000; includeSubDomains`. `preload` is left out: it is a commitment that takes months to
  undo, so it is the owner's call.
- **Business type (round-2 4):** sign-up and settings keep only a type from the list; onboarding maps an unknown one to
  «أخرى» (`cleanBusinessType`).
- **CSV (round-2 5, 6):**
  - The import preview marks bad e-mails and birthdays, and the result lists the rows saved without them.
  - The export's «تاريخ الإضافة», the file name and the import stamp use the Riyadh day.
- **Locations (round-2 9):**
  - An out-of-range latitude / longitude says so («بين -90 و90»).
  - The radius box keeps what is typed and clamps on leaving it, with a note.
  - The header badge no longer says «ضمن 100 م».
  - A location switched on but linked to no card shows «مفعّل» (amber), not «نشط», and the form warns before saving.
- **Unknown variables (round-2 10):** manual pushes, preset and custom push rules and campaigns are refused while the
  text has an unknown `{variable}`; the composer warning is now an error.
- **Automation wording (round-2 11):** a yes/no condition set to «لا» reads «البطاقة غير مثبتة في المحفظة» / «لم يوافق على
  الرسائل التسويقية»; the options say «نعم — …» / «لا — …».
- **Inbox (round-2 12):** the empty-state text wraps inside the column.

## 3. Not done / open

- Same owner decisions and providers as round 14 §3 (SMS / e-mail providers, contact and CR details, «واجهة API»).
  Done the same day: Telegram owner alerts live (@silah_alerts_bot); QA test data deleted with the owner's yes;
  «واجهة API» marked «قريبًا» on the Business plan (owner's choice).
- HSTS `preload`: owner's call.

## 4. Verification

- `npx tsc --noEmit` and `npx eslint .`: clean.
- Unit tests: new `tests/unit/round15.test.ts` (26 checks: phones, birthdays incl. the 110-year rule, import cells,
  business types, condition wording); all 9 unit files pass on the server.
- Seen in the browser (local dev server): join page logo and stamps, all join errors at once, landing hero 4 of 10,
  «لوحة التحكم» with the hint cookie set.
- End-to-end on the VPS: the uncommitted changes copied to `/opt/silah/r15`, a private server on :3101, the full desktop
  suite: **85 passed / 0 failed / 2 skipped** (8.7 min). Afterwards the :3101 server and the copy were removed and
  0 `@silah.test` merchants remained.
