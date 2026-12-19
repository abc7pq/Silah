/**
 * Round 31 (review 2 M8, L27): a fixed expiry date that passed is an error and issues nothing; activating months on an
 * account with no end date is refused. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round31.test.ts
 */
import { defaultConfig, EXPIRY_PASSED, fixedExpiryPassed, validateConfig } from "../../src/lib/cardModel";
import { wouldEndOpenAccount } from "../../src/lib/subscriptions";
import { getTemplate } from "../../src/config/templates";
import { SAMPLE_STATE } from "../../src/config/samples";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// 2026-12-19 in Riyadh ends at 2026-12-19T20:59:59.999Z
const beforeMidnight = new Date("2026-12-19T20:59:00Z");
const afterMidnight = new Date("2026-12-19T21:00:00Z");
const cfg = defaultConfig("coupon", "كوبون");
cfg.settings.couponValue = "خصم 20%";
cfg.settings.expiry = { mode: "date", date: "2026-12-19", days: 0 };

check("fixed date: valid until the end of the Riyadh day", !fixedExpiryPassed(cfg.settings, beforeMidnight));
check("fixed date: passed from Riyadh midnight", fixedExpiryPassed(cfg.settings, afterMidnight));
check("validateConfig: no expiry error before midnight", validateConfig(cfg, beforeMidnight)["settings.expiry.date"] === undefined, JSON.stringify(validateConfig(cfg, beforeMidnight)));
check("validateConfig: «تاريخ الانتهاء قد مضى» after midnight", validateConfig(cfg, afterMidnight)["settings.expiry.date"] === EXPIRY_PASSED);
cfg.settings.expiry = { mode: "date", date: "", days: 0 };
check("validateConfig: an empty date keeps its own message", validateConfig(cfg, afterMidnight)["settings.expiry.date"] === "حدد تاريخ الانتهاء");
cfg.settings.expiry = { mode: "days", date: "", days: 30 };
check("duration mode: never «passed»", !fixedExpiryPassed(cfg.settings, afterMidnight) && validateConfig(cfg, afterMidnight)["settings.expiry.date"] === undefined);
cfg.settings.expiry = { mode: "unlimited", date: "2020-01-01", days: 0 };
check("unlimited mode ignores a stale date value", !fixedExpiryPassed(cfg.settings, afterMidnight));

const coupon = getTemplate("bakery-coupon")?.build("مخبز");
check("coupon template expires by duration, not a fixed date", coupon?.settings.expiry.mode === "days", JSON.stringify(coupon?.settings.expiry));
const far = new Date("2030-01-01T00:00:00Z");
for (const [type, st] of Object.entries(SAMPLE_STATE)) {
  const e = (st as { expiresAt?: string }).expiresAt;
  if (e) check(`sample ${type} expiry is far in the future`, new Date(e) > far, e);
}

check("no-end paid account + 12 months → refused", wouldEndOpenAccount({ trial: false, paidUntil: null }, 12));
check("no-end paid account + 0 (no end) → allowed", !wouldEndOpenAccount({ trial: false, paidUntil: null }, 0));
check("paid with an end date + 12 months → allowed", !wouldEndOpenAccount({ trial: false, paidUntil: new Date("2027-03-01T00:00:00Z") }, 12));
check("trial + 12 months → allowed", !wouldEndOpenAccount({ trial: true, paidUntil: null }, 12));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
