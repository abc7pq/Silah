/**
 * Round 28 (review M5): a merchant suspended on /admin sends nothing to customers. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round28.test.ts
 */
import { isLocked, sendsStopped } from "../../src/lib/access";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

const now = Date.parse("2026-12-19T12:00:00Z");
const DAY = 864e5;
const paid = { trial: false, trialEndsAt: null, paidUntil: new Date(now + 30 * DAY) };
const trial = { trial: true, trialEndsAt: new Date(now + 5 * DAY), paidUntil: null };
const ended = { trial: false, trialEndsAt: null, paidUntil: new Date(now - 10 * DAY) };
const suspended = new Date(now - DAY);

check("paid, not suspended: sends", !sendsStopped({ ...paid, suspendedAt: null }, now));
check("paid, no suspendedAt field: sends", !sendsStopped(paid, now));
check("trial, not suspended: sends", !sendsStopped({ ...trial, suspendedAt: null }, now));
check("paid but suspended: stopped", sendsStopped({ ...paid, suspendedAt: suspended }, now));
check("trial but suspended: stopped", sendsStopped({ ...trial, suspendedAt: suspended }, now));
check("no end date (showcase) but suspended: stopped", sendsStopped({ trial: false, trialEndsAt: null, paidUntil: null, suspendedAt: suspended }, now));
check("locked, not suspended: stopped (as before)", isLocked(ended, now) && sendsStopped({ ...ended, suspendedAt: null }, now));
check("grace days, not suspended: sends", !sendsStopped({ trial: false, trialEndsAt: null, paidUntil: new Date(now - DAY), suspendedAt: null }, now));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
