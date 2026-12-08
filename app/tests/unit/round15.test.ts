/**
 * Round 15 (small UX items from the QA report 2026-12-08): pure helpers. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round15.test.ts
 */
import { storedPhone, formatPhone } from "../../src/lib/phone";
import { normBirthday, importCellProblem, BIRTHDAY_MAX_AGE } from "../../src/lib/birthday";
import { checkDmy } from "../../src/components/customer/lib";
import { cleanBusinessType } from "../../src/config/cardTypes";
import { condText } from "../../src/components/automations/model";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const NOW = new Date("2026-12-08T09:00:00Z");

// ---- phones (staff, owner, sign-up) ----
check("staff «500000009» → +966500000009", storedPhone("500000009") === "+966500000009", String(storedPhone("500000009")));
check("05… and Arabic digits", storedPhone("٠٥٠٠٠٠٠٠٠٩") === "+966500000009" && storedPhone("0500000009") === "+966500000009");
check("+971 kept", storedPhone("+971 50 123 4567") === "+971501234567");
check("empty is allowed", storedPhone("  ") === "");
check("too short / broken Saudi mobile refused", storedPhone("12345") === null && storedPhone("+9665123") === null);
check("shown formatted", formatPhone("+966500000009") === "+966 50 000 0009");

// ---- birthdays: one rule everywhere ----
check("dd/mm kept", normBirthday("14/3", NOW) === "14/03");
check("dd/mm/yyyy kept", normBirthday("14/03/1995", NOW) === "14/03/1995");
check("ISO with a time", normBirthday("1995-03-14T00:00:00Z", NOW) === "14/03/1995");
check("2-digit year ignored", normBirthday("14/03/95", NOW) === "14/03");
check("year 1800 refused", normBirthday("01/01/1800", NOW) === "");
check(`year ${2026 - BIRTHDAY_MAX_AGE} accepted, one earlier refused`, normBirthday(`01/01/${2026 - BIRTHDAY_MAX_AGE}`, NOW) !== "" && normBirthday(`01/01/${2025 - BIRTHDAY_MAX_AGE}`, NOW) === "");
check("future year refused", normBirthday("01/01/2027", NOW) === "");
check("32/13 and 31/02 refused", normBirthday("32/13", NOW) === "" && normBirthday("31/02", NOW) === "");
check("29/02 needs a leap year", normBirthday("29/02/2024", NOW) === "29/02/2024" && normBirthday("29/02/2023", NOW) === "");
check("join form: 1800 is «old»", (() => { const r = checkDmy("01/01/1800", { noFuture: true, now: NOW }); return !r.ok && r.reason === "old"; })());
check("join form: 1995 fine", checkDmy("07/03/1995", { noFuture: true, now: NOW }).ok);
check("other dates (not birthdays) may be old", checkDmy("01/01/1800", { now: NOW }).ok);

// ---- import preview flags what the import drops ----
check("bad e-mail flagged", importCellProblem("email", "not-an-email") !== "");
check("bad birthday flagged", importCellProblem("birthday", "32/13") !== "");
check("good cells and empty cells pass", importCellProblem("email", "a@b.co") === "" && importCellProblem("birthday", "14/03") === "" && importCellProblem("birthday", "") === "");

// ---- business type from the list ----
check("«cafe» dropped", cleanBusinessType("cafe") === "");
check("listed type kept", cleanBusinessType("مقهى") === "مقهى");
check("onboarding fallback", cleanBusinessType("cafe", "أخرى") === "أخرى");

// ---- automation condition wording ----
check("«لا» reads as a sentence", condText({ field: "installed", op: "eq", value: "false" }) === "البطاقة غير مثبتة في المحفظة");
check("«نعم» is the plain label", condText({ field: "installed", op: "eq", value: "true" }) === "البطاقة مثبتة في المحفظة");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
