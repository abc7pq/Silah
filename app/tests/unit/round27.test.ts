/**
 * Round 27 (flow review fixes): Riyadh-clock dates for promotions, and «before» rules set to 0 days. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round27.test.ts
 */
import { parseRiyadhLocal } from "../../src/lib/cardModel";
import { dueRules, type EvalRule, type PushEvent } from "../../src/lib/pushRules";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const iso = (d: Date | null) => (d ? d.toISOString() : "null");

// L4: a date or time typed on the Riyadh clock
check("date only = Riyadh midnight", iso(parseRiyadhLocal("2026-12-20")) === "2026-12-19T21:00:00.000Z", iso(parseRiyadhLocal("2026-12-20")));
check("push time 09:00 = 06:00 UTC", iso(parseRiyadhLocal("2026-12-20T09:00")) === "2026-12-20T06:00:00.000Z", iso(parseRiyadhLocal("2026-12-20T09:00")));
check("end of day with seconds", iso(parseRiyadhLocal("2026-12-25T23:59:59")) === "2026-12-25T20:59:59.000Z", iso(parseRiyadhLocal("2026-12-25T23:59:59")));
check("a string with its own zone is kept", iso(parseRiyadhLocal("2026-12-20T09:00:00Z")) === "2026-12-20T09:00:00.000Z");
check("empty and junk = null", parseRiyadhLocal("") === null && parseRiyadhLocal(null) === null && parseRiyadhLocal("tomorrow") === null);

// M3: a birthday rule «before» with 0 days («فورًا») goes out on the day; 2 days before still works and is not late
const birthday: PushEvent = { type: "birthday", customerId: "c1", customerCardId: "cc1", cardId: "k1", at: new Date("2026-12-20T00:00:00+03:00") };
const rule = (amount: number): EvalRule => ({ id: `r${amount}`, trigger: "birthday", enabled: true, message: "كل عام وأنت بخير", config: { unit: "days", amount, direction: "before" } });
const sends = (amount: number, now: string) => dueRules([rule(amount)], [birthday], new Date(now)).length;
check("0 days: sent on the birthday at 10:01 Riyadh", sends(0, "2026-12-20T10:01:00+03:00") === 1, String(sends(0, "2026-12-20T10:01:00+03:00")));
check("0 days: not before 10:00 that day", sends(0, "2026-12-20T09:30:00+03:00") === 0);
check("0 days: not the day after", sends(0, "2026-12-21T10:01:00+03:00") === 0, String(sends(0, "2026-12-21T10:01:00+03:00")));
check("2 days: sent two days before", sends(2, "2026-12-18T10:01:00+03:00") === 1);
check("2 days: never after the birthday passed", sends(2, "2026-12-20T10:01:00+03:00") === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
