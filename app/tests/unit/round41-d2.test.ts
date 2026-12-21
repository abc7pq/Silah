/**
 * Round 41 (review 2026-12-21C), the pure parts of group D2:
 *  - INPUT-1: money amounts read a comma by its shape («12,5» = 12.5, «1,200» = 1200, «1,2,3» refused);
 *  - TIME-1: a stamp lives through the whole Riyadh day the card prints;
 *  - INPUT-7: «مكافآت متعددة» typed with Arabic-Indic digits;
 *  - INPUT-2: dashboard / CSV phones in the join route's form, Excel's scientific notation and a «+» inside refused;
 *  - TIME-2: a pending membership is recognised (the profile and scanner hide its marker «expiry»).
 *
 *   npx tsx --conditions=react-server tests/unit/round41-d2.test.ts
 */
import { AMBIGUOUS_AMOUNT_TEXT, parseMoneyInput } from "../../src/lib/digits";
import { awaitingActivation, defaultConfig, parseMultiRewards, stampLife } from "../../src/lib/cardModel";
import { customerPhone, PHONE_INVALID_TEXT, PHONE_SAUDI_TEXT, PHONE_SCIENTIFIC_TEXT } from "../../src/components/customers/phoneInput";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- INPUT-1: money parser ----
const money: [string, number | null][] = [
  ["12,5", 12.5],
  ["12,50", 12.5],
  ["1,200", 1200],
  ["12,500.5", 12500.5],
  ["١٢٫٥", 12.5],
  ["١٢،٥", 12.5],
  ["12.5", 12.5],
  ["  30 ", 30],
  ["0,5", 0.5],
  ["", null],
];
for (const [raw, want] of money) {
  const r = parseMoneyInput(raw);
  check(`INPUT-1: «${raw}» → ${want}`, r.value === want && !r.error, JSON.stringify(r));
}
for (const raw of ["1,2,3", "1,2345", "12,5.5", "1,20,000"]) {
  const r = parseMoneyInput(raw);
  check(`INPUT-1: «${raw}» is refused as ambiguous`, Number.isNaN(r.value) && r.error === AMBIGUOUS_AMOUNT_TEXT, JSON.stringify(r));
}
check("INPUT-1: letters are refused", Number.isNaN(parseMoneyInput("12ab").value) && !!parseMoneyInput("12ab").error);
check("INPUT-1: a negative amount keeps its sign (the scanner refuses it)", parseMoneyInput("-5").value === -5);

// ---- TIME-1: stamp life to the end of the printed Riyadh day ----
const stamp = defaultConfig("stamp", "أختام");
stamp.settings.stampLifeDays = 30;
// earned 2027-01-01 20:00 Riyadh (17:00Z); 30 days later = 31/01, the card prints «ينتهي … في 31/01»
const earned = new Date("2027-01-01T17:00:00Z");
const txs = [{ kind: "stamp", amount: 1, createdAt: earned }];
const at2100 = new Date("2027-01-31T18:00:00Z"); // 21:00 Riyadh on day 30
const life = stampLife(txs, stamp, at2100, { stamps: 1 });
check("TIME-1: a stamp earned at 20:00 is still active at 21:00 on day 30", life.active === 1, JSON.stringify(life));
check("TIME-1: it ends at the last instant of 31/01 Riyadh", life.lots[0]?.expiresAt?.toISOString() === "2027-01-31T20:59:59.999Z", String(life.lots[0]?.expiresAt?.toISOString()));
const nextDay = stampLife(txs, stamp, new Date("2027-01-31T21:00:00Z"), { stamps: 1 });
check("TIME-1: gone at 00:00 Riyadh on 01/02", nextDay.active === 0 && nextDay.expired === 1, JSON.stringify(nextDay));

// ---- INPUT-7: multi rewards with Arabic digits ----
check("INPUT-7: «٣، ٥» → [3, 5]", JSON.stringify(parseMultiRewards("٣، ٥")) === "[3,5]", JSON.stringify(parseMultiRewards("٣، ٥")));
check("INPUT-7: «۴,٧» (Persian + Arabic) → [4, 7]", JSON.stringify(parseMultiRewards("۴,٧", 10)) === "[4,7]");
check("INPUT-7: Latin still works and the total filters", JSON.stringify(parseMultiRewards("3,5,12", 10)) === "[3,5]");

// ---- INPUT-2: customer phones ----
const phones: [string, string][] = [
  ["0501234567", "+966501234567"],
  ["٠٥٠١٢٣٤٥٦٧", "+966501234567"],
  ["501234567", "+966501234567"],
  ["966501234567", "+966501234567"],
  ["+966 50 123 4567", "+966501234567"],
  ["00966501234567", "+966501234567"],
  ["+9660501234567", "+966501234567"],
  ["+1 555 123 4567", "+15551234567"],
];
for (const [raw, want] of phones) {
  const r = customerPhone(raw);
  check(`INPUT-2: «${raw}» → ${want}`, r.phone === want, JSON.stringify(r));
}
for (const raw of ["9.66512E+11", "9,66512E+11", "9.66512e11", "9E+11"])
  check(`INPUT-2: «${raw}» is refused as Excel scientific notation`, customerPhone(raw).error === PHONE_SCIENTIFIC_TEXT, JSON.stringify(customerPhone(raw)));
check("INPUT-2: a «+» that is not first is refused", customerPhone("966512+11").error === PHONE_INVALID_TEXT, JSON.stringify(customerPhone("966512+11")));
check("INPUT-2: «0412345678» (a Saudi landline) is refused like at join", customerPhone("0412345678").error === PHONE_SAUDI_TEXT, JSON.stringify(customerPhone("0412345678")));
check("INPUT-2: «+96650123456» (too short a mobile) is refused", customerPhone("+96650123456").error === PHONE_SAUDI_TEXT);
check("INPUT-2: an empty phone is refused", customerPhone("").error === PHONE_INVALID_TEXT);
check("INPUT-2: 8 digits are refused", !!customerPhone("+12345678").error);

// ---- TIME-2: a pending membership ----
const created = new Date("2027-01-01T10:00:00Z");
check("TIME-2: a membership with expiresAt = createdAt is pending", awaitingActivation("membership", created, created, created.getTime() + 36e5));
check("TIME-2: a membership with a real expiry is not", !awaitingActivation("membership", new Date("2027-02-01T10:00:00Z"), created, new Date("2027-03-01T00:00:00Z").getTime()));
check("TIME-2: only memberships", !awaitingActivation("multipass", created, created, created.getTime() + 36e5));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
