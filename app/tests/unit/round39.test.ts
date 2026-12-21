/**
 * Round 39 — fixes from the 2026-12-21 workflow verification (docs/REVIEW-2026-12-21-WORKFLOWS.md), the pure parts:
 *  - monthsValue: an emptied months field is NaN, never 0 = «بلا انتهاء» (ADM-1: /admin/subscriptions activated a
 *    lifetime subscription when the field was cleared);
 *  - isVisitStep: «زيارة واحدة في اليوم» limits the add on every type, and the SPEND on a gift card (SCN-1: it used
 *    to refuse gift top-ups and never limited spends);
 *  - isSaudiMobile / e164: a legacy «05…» owner phone is a Saudi mobile (DASH-1: the SMS options hid for such rows).
 *
 *   npx tsx --conditions=react-server tests/unit/round39.test.ts
 */
import { monthsValue } from "../../src/lib/subscriptions";
import { applyScan, defaultConfig, isVisitStep, type CardState } from "../../src/lib/cardModel";
import { e164, isSaudiMobile } from "../../src/lib/sms";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- monthsValue (ADM-1) ----
check("empty field → NaN even where «بلا انتهاء» is allowed", Number.isNaN(monthsValue("", true)));
check("blank field → NaN", Number.isNaN(monthsValue("   ", true)));
check("0 where allowed → 0 (no end date, merchant page)", monthsValue("0", true) === 0);
check("0 where not allowed (subscriptions page) → NaN", Number.isNaN(monthsValue("0", false)));
check("12 → 12", monthsValue("12", false) === 12);
check("12.9 → 12", monthsValue("12.9", false) === 12);
check("37 → NaN", Number.isNaN(monthsValue("37", false)));
check("-1 → NaN", Number.isNaN(monthsValue("-1", true)));
check("abc → NaN", Number.isNaN(monthsValue("abc", true)));

// ---- isVisitStep (SCN-1) ----
check("stamp add is the visit", isVisitStep("stamp", "add") && !isVisitStep("stamp", "redeem"));
check("points add is the visit", isVisitStep("reward", "add") && !isVisitStep("reward", "redeem"));
check("cashback add is the visit", isVisitStep("cashback", "add"));
check("gift: the spend is the visit, the top-up is not", isVisitStep("gift", "redeem") && !isVisitStep("gift", "add"));

const today = new Date("2026-12-21T10:00:00+03:00");
const gift = defaultConfig("gift", "هدية");
gift.settings.oncePerDay = true;
gift.settings.giftBalance = 100;
const giftState = { balance: 100, stamps: 0, points: 0, visits: 1, rewardsAvailable: 0, rewardsRedeemed: 0, totalSpend: 0, used: false, expiresAt: null, lastVisitAt: today } as unknown as CardState;
const topup = applyScan(gift, giftState, { action: "add", purchase: 50, qty: 1, lastVisitAt: today, now: today });
check("gift top-up on a day with a spend is allowed", topup.ok, JSON.stringify(topup));
const spend = applyScan(gift, giftState, { action: "redeem", purchase: 30, qty: 1, lastVisitAt: today, now: today });
check("second gift spend on the same Riyadh day is refused", !spend.ok && /زيارة واحدة/.test(String(spend.ok ? "" : spend.error)), JSON.stringify(spend));
const nextDay = new Date("2026-12-22T10:00:00+03:00");
const spend2 = applyScan(gift, giftState, { action: "redeem", purchase: 30, qty: 1, lastVisitAt: today, now: nextDay });
check("a spend the next day is allowed", spend2.ok, JSON.stringify(spend2));

const stamp = defaultConfig("stamp", "أختام");
stamp.settings.oncePerDay = true;
const stampState = { balance: 0, stamps: 2, points: 0, visits: 1, rewardsAvailable: 0, rewardsRedeemed: 0, totalSpend: 0, used: false, expiresAt: null, lastVisitAt: today } as unknown as CardState;
const stamp2 = applyScan(stamp, stampState, { action: "add", purchase: 0, qty: 1, lastVisitAt: today, now: today });
check("stamp add twice on one day is still refused", !stamp2.ok, JSON.stringify(stamp2));

// ---- isSaudiMobile / e164 (DASH-1) ----
check("+966512345678 is a Saudi mobile", isSaudiMobile("+966512345678"));
check("legacy «0512345678» is a Saudi mobile", isSaudiMobile("0512345678"));
check("legacy «512345678» is a Saudi mobile", isSaudiMobile("512345678"));
check("«05 1234 5678» with spaces is a Saudi mobile", isSaudiMobile("05 1234 5678"));
check("+971501234567 is not", !isSaudiMobile("+971501234567"));
check("+96611234567 (landline) is not", !isSaudiMobile("+96611234567"));
check("empty / null are not", !isSaudiMobile("") && !isSaudiMobile(null));
check("e164 of a legacy row is what Twilio needs", e164("0512345678") === "+966512345678");
check("e164 keeps an international number", e164("+966512345678") === "+966512345678");
check("e164 of an unusable value falls back to the trimmed raw", e164(" 123 ") === "123");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
