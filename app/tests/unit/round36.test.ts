/**
 * Round 36 (review 2026-12-19B, scanner + kiosk): the kiosk accepts a typed scan code (M13), speaks to the customer
 * when a card is blocked (L23), and a queued operation is never dated under the card's latest row (L25). The verify
 * route's kiosk-only login key (L21) and the raw-code cooldown (L20) are covered by the e2e spec. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round36.test.ts
 */
import { clampQueuedAt, kioskBlockText, kioskTypedCode } from "../../src/lib/kiosk";
import { cleanScanCode, formatScanCode } from "../../src/lib/ids";
import { cleanScanCode as cleanFromPure } from "../../src/lib/scanCode";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- M13: what the customer may type instead of scanning
check("scan code in upper case", kioskTypedCode("ABCDEFGHJK23") === "ABCDEFGHJK23");
check("scan code as printed under the barcode (dashes)", kioskTypedCode("ABCD-EFGH-JK23") === "ABCDEFGHJK23");
check("scan code typed in lower case with spaces", kioskTypedCode(" abcd efgh jk23 ") === "ABCDEFGHJK23");
check("scan code with Arabic-Indic digits", kioskTypedCode("ABCD-EFGH-JK٢٣") === "ABCDEFGHJK23");
check("legacy 12-digit serial", kioskTypedCode("100245-883-120") === "100245883120");
check("legacy serial in Arabic-Indic digits", kioskTypedCode("١٠٠٢٤٥٨٨٣١٢٠") === "100245883120");
check("a phone number is refused", kioskTypedCode("0551234567") === null);
check("a 12-digit phone-like number IS accepted as a serial (the server then finds nothing)", kioskTypedCode("966551234567") === "966551234567");
check("a name is refused", kioskTypedCode("سارة") === null);
check("a partial code is refused", kioskTypedCode("ABCD-EFGH") === null);
check("a code with an ambiguous letter (O) is refused", kioskTypedCode("ABCDEFGHJKO3") === null);
check("13 characters are refused", kioskTypedCode("ABCDEFGHJK234") === null);
check("empty is refused", kioskTypedCode("   ") === null);
check("ids.ts re-exports the pure scan-code helpers", cleanScanCode === cleanFromPure && formatScanCode("ABCDEFGHJK23") === "ABCD-EFGH-JK23");

// ---- L23: the customer's words, never the cashier's
const paused = kioskBlockText({ code: "paused" });
check("paused: tells the customer to see the staff", paused.includes("مراجعة الموظف"), paused);
check("paused: no dashboard instructions", !/لوحة التحكم|المالك|تبويب/.test(paused), paused);
const removed = kioskBlockText({ code: "removed" });
check("removed: see the staff, no self-restore walkthrough and no restore promise", removed.includes("مراجعة الموظف") && !/رابط|التسجيل|استعاد/.test(removed), removed);
const pending = kioskBlockText({ code: "expired", pending: true });
check("pending membership: says it starts after the staff activates it", pending.includes("تفعيلها") && !/صرف|تجديد/.test(pending), pending);
const expired = kioskBlockText({ code: "expired" });
check("expired: plain expiry sentence", expired.startsWith("انتهت صلاحية") && !/تبويب|لوحة/.test(expired), expired);
const used = kioskBlockText({ code: "used" });
check("used coupon", used.includes("استُخدم") && used.includes("مراجعة الموظف"), used);

// ---- L25: a queued operation never dated under the card's latest row
const t0 = new Date("2026-12-20T08:00:00Z");
const earlier = new Date("2026-12-20T07:50:00Z");
const later = new Date("2026-12-20T08:05:00Z");
check("no queued time → null (server time is used)", clampQueuedAt(null, t0) === null);
check("queued after the latest row → kept", clampQueuedAt(later, t0)?.getTime() === later.getTime());
check("queued before the latest row → 1 ms after it", clampQueuedAt(earlier, t0)?.getTime() === t0.getTime() + 1);
check("queued at the same instant → 1 ms after it", clampQueuedAt(new Date(t0), t0)?.getTime() === t0.getTime() + 1);
check("no row yet → kept", clampQueuedAt(earlier, null)?.getTime() === earlier.getTime() && clampQueuedAt(earlier, undefined)?.getTime() === earlier.getTime());

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
