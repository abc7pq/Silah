/**
 * Round 14 (QA report 2026-12-08): pure helpers. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round14.test.ts
 */
import { isPrivateIp, isPublicHttpsUrl } from "../../src/lib/publicHttps";
import { passwordProblem } from "../../src/lib/passwordPolicy";
import { mentionsOtherCount, retargetCount } from "../../src/lib/countMentions";
import { maskEmail, maskPhone } from "../../src/lib/phone";
import { withChannelRules } from "../../src/components/messages/audience";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- R7: webhook / automation addresses ----
check("public https accepted", isPublicHttpsUrl("https://hooks.example.com/silah"));
for (const bad of [
  "http://hooks.example.com/x", "https://127.0.0.1:3000/api/health", "https://localhost/x", "https://10.0.0.5/x", "https://172.16.3.1/x",
  "https://192.168.1.10/x", "https://169.254.169.254/latest/meta-data/", "https://100.64.0.1/x", "https://[::1]/x", "https://[fd00::1]/x",
  "https://[::ffff:127.0.0.1]/x", "https://user:pw@example.com/x", "https://printer.local/x", "https://db.internal/x", "ftp://example.com", "not a url",
])
  check(`refused: ${bad}`, !isPublicHttpsUrl(bad));
check("public IP literal accepted", isPublicHttpsUrl("https://8.8.8.8/x"));
check("private ranges", isPrivateIp("10.1.2.3") && isPrivateIp("172.31.255.255") && !isPrivateIp("172.32.0.1") && !isPrivateIp("1.1.1.1"));

// ---- M2: passwords ----
check("12345678 refused", passwordProblem("12345678") !== null);
check("short refused", passwordProblem("Ab1!") === "كلمة المرور 8 أحرف على الأقل");
check("repeated char refused", passwordProblem("aaaaaaaa") !== null);
check("keyboard run refused", passwordProblem("qwertyuiop") !== null && passwordProblem("asdfghjk") !== null);
check("common refused (any case)", passwordProblem("Password123") !== null);
check("e-mail name refused", passwordProblem("noura.cafe2026", "noura.cafe@gmail.com") !== null);
check("reasonable password accepted", passwordProblem("Test1234!") === null && passwordProblem("Coffee-Morning-7") === null);
check("Arabic password refused (2026-12-20)", passwordProblem("قهوة-الصباح-7") !== null);

// ---- M5: stamp count named in texts ----
check("«القهوة العاشرة» on a 6-stamp card", mentionsOtherCount("القهوة العاشرة علينا", 6));
check("«القهوة العاشرة» on a 10-stamp card is fine", !mentionsOtherCount("القهوة العاشرة علينا", 10));
check("«اجمع 10 أختام» on 8", mentionsOtherCount("اجمع 10 أختام في {brandName}", 8));
check("Arabic-Indic digits", mentionsOtherCount("اجمع ١٠ أختام", 5) && !mentionsOtherCount("اجمع ١٠ أختام", 10));
// 2026-12-14: changing the stamp count rewrites the template texts
check("retarget: «اجمع 10 أختام» → 8", retargetCount("اجمع 10 أختام في مقهى", 10, 8) === "اجمع 8 أختام في مقهى");
check("retarget: ordinal keeps its gender", retargetCount("القهوة العاشرة علينا", 10, 8) === "القهوة الثامنة علينا" && retargetCount("الكوب العاشر مجانًا", 10, 6) === "الكوب السادس مجانًا");
check("retarget: 12 takes «ختمًا»", retargetCount("اجمع 10 أختام", 10, 12) === "اجمع 12 ختمًا");
check("retarget: no ordinal above 10, the note stays", retargetCount("القهوة العاشرة علينا", 10, 12) === "القهوة العاشرة علينا" && mentionsOtherCount("القهوة العاشرة علينا", 12));
check("retarget: other numbers untouched", retargetCount("اجمع 10 أختام وخصم 10%", 10, 8) === "اجمع 8 أختام وخصم 10%");
check("retarget: a different count untouched", retargetCount("اجمع 5 أختام", 10, 8) === "اجمع 5 أختام");
check("«والسادسة» with a prefix", mentionsOtherCount("القهوة والسادسة مجانًا", 10));
check("no count named", !mentionsOtherCount("مشروب مجاني من اختيارك", 7));
check("a price (15%) outside 2–30 ignored, 100 ignored", !mentionsOtherCount("خصم 100 ريال", 10));

// ---- H2: masking ----
check("phone masked", maskPhone("+966500000001") === "+966 50 *** 0001", maskPhone("+966500000001"));
check("e-mail masked", maskEmail("noura@gmail.com") === "n•••@gmail.com" && maskEmail("") === "" && maskEmail("x") === "•••");

// ---- R1: every channel needs marketing consent ----
for (const ch of ["push", "sms", "email"] as const)
  check(`${ch}: marketing consent required`, withChannelRules([], ch).some((r) => r.field === "marketing" && r.op === "eq" && r.value === "true"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
