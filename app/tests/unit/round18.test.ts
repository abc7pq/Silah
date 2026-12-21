/**
 * Round 18 (real e-mail): the branded account e-mails are pure functions. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round18.test.ts
 */
import { resetPasswordEmail, staffInviteEmail, verifyEmail } from "../../src/lib/emailTemplates";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

const url = "https://silah.win/verify-email?token=abc_DEF-123";
const v = verifyEmail({ name: "نورة", url, hours: 72 });
check("verify: Arabic subject", v.subject === "أكّد بريدك الإلكتروني في صِلة", v.subject);
check("verify: html is right-to-left Arabic", v.html.includes('<html lang="ar" dir="rtl">'));
check("verify: link in the button and in the text part", v.html.includes(`href="${url}"`) && v.text.includes(url));
check("verify: says how long the link lasts", v.text.includes("72 ساعة"));
check("verify: brand colours", v.html.includes("#0E3B43") && v.html.includes("#D9A441"));
check("verify: greeting uses the name", v.text.startsWith("مرحبًا نورة،"));
check("verify: no name gives a plain greeting", verifyEmail({ name: "  ", url, hours: 72 }).text.startsWith("مرحبًا،"));

const r = resetPasswordEmail({ name: "نورة", url: "https://silah.win/reset-password?token=x", minutes: 30 });
check("reset: subject and 30 minutes", r.subject === "تعيين كلمة مرور جديدة في صِلة" && r.text.includes("30 دقيقة"));

// merchant-typed text is escaped in the HTML part
const s = staffInviteEmail({ name: "<b>خالد</b>", business: 'مقهى "<script>"', email: "k@example.com", url: "https://silah.win/scanner" });
check("staff: names are escaped in html", !s.html.includes("<script>") && !s.html.includes("<b>خالد</b>") && s.html.includes("&lt;script&gt;"));
// round 40 (SEC2-3): the subject is fixed (merchant text never reaches a signed subject); the business stays in the body
check("staff: the subject is fixed and names no merchant text", s.subject === "أضافك نشاط تجاري موظفًا في ماسح صِلة");
check("staff: the body still names the business", s.html.includes("مقهى") && s.text.includes("مقهى"));
check("staff: never contains a password", !/كلمة المرور:\s*\S+\d/.test(s.text) && s.text.includes("ولا نرسلها بالبريد"));
check("staff: empty business falls back in the body", staffInviteEmail({ name: "خالد", business: " ", email: "k@example.com", url: "https://x" }).text.includes("أضافك صاحب النشاط"));
const linky = staffInviteEmail({ name: "ادفع عبر https://evil.example/pay", business: "فاتورتك متأخرة www.pay-example.net الآن", email: "k@example.com", url: "https://x" });
check("staff: links and addresses in merchant text are stripped", !/evil\.example|www\.|pay-example/.test(linky.text) && !/evil\.example|www\.|pay-example/.test(linky.html) && linky.text.includes("افتح الماسح: https://x"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
