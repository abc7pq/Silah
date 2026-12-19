# Round 26: the small items left from round 11 (2026-12-19)

Owner: «وش اللي بعده؟» → «البنود الصغيرة أول» → plan `docs/PLAN-2026-12-SMALL-ITEMS.md` → «اعتمد».

## 1. Evaluation

| Finding (from `CHANGES-ROUND11.md` §4) | Severity | Today |
| --- | --- | --- |
| `WALLET_ADMIN_EMAILS` trusts an e-mail that was never confirmed: whoever signs up first with a listed address sees the certificate details | Low | The variable is empty in production, so nobody sees them |
| Limits checked with "count, then insert": two requests at the same moment both pass. The one that matters: the merchant's own «حد الإصدار» when adding customers from the dashboard; the others are the fair-use ceiling of 1000 (cards, locations, staff) | Low | The public join (`/api/issue`) already checks after inserting and takes the extra card back |
| One in-process `card-write` lock: writes to DIFFERENT cards wait for each other (~25 writes a second for the whole site) | Low | Far above today's load |

## 2. What was done

- **Wallet operator needs a confirmed e-mail.** `isWalletAdmin()` (`app/src/lib/wallet/preflight.ts`) now takes the
  merchant and needs `emailVerifiedAt` as well as a listed address. Both callers updated (settings › wallets,
  `POST /api/wallet/admin`).
- **Limits under simultaneous requests.** New `withMerchantLock(merchantId, kind, fn)` (`app/src/lib/limits.ts`): one
  database transaction that first takes `pg_advisory_xact_lock` on (merchant, kind), so a second request waits and then
  counts again. The lock is released on commit or rollback, works across processes and on the transaction pooler.
  Used in four places:
  - dashboard issue (`app/src/app/dashboard/customers/actions.ts`, `issue:<cardId>`): the test-mode limit (10) and the
    card's «حد الإصدار», then the card and its «issue» row, in one transaction;
  - card activation (`app/src/app/api/cards/[id]/status/route.ts`, `cards`): the fair-use count, the optional test wipe
    and the status change now commit together (the wipe was an array transaction before);
  - new location (`locations`) and new staff member (`scanners`). The staff password is hashed before the lock, so the
    lock covers only the count and the insert.
- **Card writes.** The global `card-write` lock in `app/src/lib/scanner.ts` is now `withWriteSlot()`, at most
  `CARD_WRITE_SLOTS = 3` guarded writes at once per process. That is three times the old ceiling and still leaves 2 of
  the pool's 5 connections for the dashboard and pages during a burst. Writes to the SAME card still run one after
  another (`card:<id>` lock), and the version guard is unchanged. State lives on `globalThis.__silahCardWriteSlots`,
  a new name, so no stale global from the old shape.
- **Tests:**
  - `app/tests/unit/round26.test.ts` (9 checks: listed and confirmed, unconfirmed, missing, other case, not listed,
    empty list).
  - `app/tests/e2e/round26.spec.ts`:
    - one customer added through the real dashboard modal, then the same server action fired 6 times at once on a card
      limited to 3: exactly 3 cards issued;
    - 12 stamps at once on 4 different cards: all 12 written, none answered «busy», each card at version 3.

## 3. Not done / recorded

- A join on the public page and a dashboard add, at the very same moment, on a card at its «حد الإصدار»: the dashboard
  side takes the lock, the join side checks after inserting. In theory one extra card can still slip through when the
  dashboard add commits between the join's insert and its check. Needs a merchant adding by hand exactly while a
  customer joins on the last free place. Left as is.
- The new limit test was not run against the old code to watch it fail; it passes on the new code three runs in a row.
- Found in passing (pre-existing, low): `/app/[serial]` answers 500 instead of 404 when the card is deleted while the
  page loads (Prisma reads the include in a second query and `cc.card` comes back null). Seen once in the dev log when
  an e2e test deleted its merchant. Fix: `if (!cc || !cc.card) notFound();`. Not in this round.
- Still open from round 11, by decision: sign-up says when an e-mail is already registered (enumeration). Stateless
  logout is covered by «تسجيل الخروج من كل الأجهزة الأخرى».

## 4. Verification

- PC: `npx tsc --noEmit` and `npx eslint .` clean.
- Server, on a copy of the checkout (`/opt/silah/r26`, deleted afterwards), secrets blanked with `VAR=`:
  - unit: 11 of 11 files passed (round26 9/9);
  - full desktop e2e: **106 passed / 1 failed / 2 skipped / 1 did not run**. The failure was the new test clicking
    behind the welcome window; fixed (`onboarded: true`, as other specs do);
  - after the fix, `round26.spec.ts` + `concurrency.spec.ts` three runs in a row: **5/5 each**, no errors in the
    dev-server log;
  - 0 `@silah.test` merchants left; the :3101 server stopped.
- **Deployed 2026-12-19** (41a2171, owner: «ارفع و انشر»): build and swap clean, no pending migrations; live `/`,
  `/login`, `/admin/login`, `/join/demo-stamp` 200, `/dashboard` 307, cross-site POST 403, `/api/health` ok
  (db, scheduler running), 0 warnings in the journal; silah, caddy, silah-watch.timer, silah-backup.timer active.
