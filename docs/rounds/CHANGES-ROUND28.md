# Round 28: a suspended merchant sends nothing to customers (2026-12-19)

Owner: asked whether a merchant suspended on `/admin` should also stop messaging their customers (review
`docs/REVIEW-2026-12-19-FLOWS.md`, M5) → «ايه اكيد».

## 1. Evaluation

A suspension on `/admin` already ended every session and refused the dashboard and the scanner, but the in-process
scheduler only checked whether the account was **locked** (trial or subscription over). A merchant suspended for spam
kept sending: rule pushes (birthday, win-back…), scheduled messages and promotion pushes. Severity: medium.

## 2. What was done

| Where | Change |
| --- | --- |
| `app/src/lib/access.ts` | `sendsStopped(m)` = suspended on `/admin` **or** locked |
| `app/src/lib/scheduler.ts` `runJob` | a queued send of a suspended account is dropped (marked done, not retried), as for a locked one; covers rule, fan-out and promotion jobs |
| `app/src/lib/scheduler.ts` `enqueueRuleSends` | a suspended (or locked) account's rules are not evaluated, so nothing is queued |
| `app/src/lib/scheduler.ts` `sendDueScheduledPushes` | a scheduled message of a suspended account stays «مجدولة» and goes out after reactivation, as for a locked one |
| `app/src/app/admin/(panel)/merchants/[id]/page.tsx` | the suspend explanation and the «موقوف منذ» line say that messages to customers stop |

Unchanged on purpose: customers keep their cards, wallet passes and web cards; the replies to a customer's own action
(the welcome push when they turn notifications on, the card link by SMS at join) are not merchant messages. The
dashboard cannot send anything while suspended (no session).

## 3. Not done

- Queued sends dropped during a suspension are not re-sent after reactivation (same as a locked account). Only the
  merchant's scheduled messages wait.
- The rest of the review: M2, M6, M7, L2, L5, L7, L8, then L1, L9, L11, L12, L14, L16.

## 4. Verification

- PC: `npx tsc --noEmit`, `npx eslint` clean; `tests/unit/round28.test.ts` 8/8.
- New e2e `tests/e2e/round28.spec.ts`: suspended → the scheduled message stays «scheduled», the queued send is dropped,
  0 pushes logged; reactivated → the message goes out (1 recipient, 1 log row). The scheduler runs in a child process
  (`tests/e2e/tick-merchant.ts`, tsx with the react-server condition), scoped to the test merchant. A first try imported
  the scheduler into Playwright, which refuses "server-only" modules and stopped the whole run before any test.
- Server (copy `/opt/silah/r28`, secrets blanked, deleted afterwards): unit **13/13 files**; round28 + lockout +
  hardening-r6d + wallet-lifecycle **17/17**; full desktop e2e **112 passed / 0 failed / 2 skipped**; 0 `@silah.test`
  merchants left. Dev-log errors were only aborted test connections and the e2e's own Apple log line.
- **Deployed 2026-12-19** (6393bbc, owner: «ارفع وانشر»). Live: `/`, `/login`, `/admin/login`, `/join/demo-stamp` 200;
  `/dashboard` 307; cross-site POST 403; `/api/health` ok (scheduler running, ticking); 0 warnings or errors.
