/**
 * Round 41 (review 2026-12-21C), group D1 — the pure parts of the account / kiosk fixes:
 *  - INPUT-3: `noLinks` drops any word shaped like a domain, a scheme, «www.» or an e-mail address (no TLD list), and the
 *    sign-up confirmation and reset e-mails greet with the cleaned name;
 *  - AUTHZ-1: an admin edit that changes the e-mail plans the retirement of every unused reset / confirmation link;
 *  - TIME-4: the trial extended from /admin ends at the last instant of a Riyadh day (`endOfRiyadhDayAfter`);
 *  - LC-5: the reactivation re-sync runs only for an account that was locked (`isLocked` on the values `activate` read).
 *
 *   npx tsx --conditions=react-server tests/unit/round41-d1.test.ts
 */
import { noLinks, resetPasswordEmail, staffInviteEmail, verifyEmail } from "../../src/lib/emailTemplates";
import { planMerchantEdit, editAuditDetail } from "../../src/lib/adminEdit";
import { endOfRiyadhDayAfter, riyadhClock } from "../../src/lib/cardModel";
import { isLocked } from "../../src/lib/access";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const DAY = 864e5;

/* ---------- INPUT-3: noLinks by shape ---------- */
{
  const cases: [string, string][] = [
    ["استلم جائزتك 500 ريال: bit.ly/xyz", "استلم جائزتك 500 ريال:"],
    ["زوروا x.to الآن", "زوروا الآن"],
    ["y.gg", ""],
    ["evil.link/pay هنا", "هنا"],
    ["موقعنا example.ai", "موقعنا"],
    ["https://evil.example/pay ادفع", "ادفع"],
    ["ftp://files.example ادفع", "ادفع"],
    ["www.pay-example.net الآن", "الآن"],
    ["راسلنا pay@evil.example", "راسلنا"],
    ["راسلنا على pay@localhost", "راسلنا على"],
    ["full-width bit。ly/x", "full-width"],
    ["(bit.ly/x)", ""],
    ["xn--mgbh0fb.xn--kgbechtv", ""],
  ];
  for (const [input, want] of cases) check(`noLinks strips «${input}»`, noLinks(input) === want, JSON.stringify(noLinks(input)));
  const keep = ["نورة", "محمد بن علي", "مقهى الرُّكن", "Cafe 24", "د. أحمد", "J. Smith", "3.5 نجوم", "<b>خالد</b>", "مقهى \"<script>\""];
  for (const k of keep) check(`noLinks keeps an ordinary name «${k}»`, noLinks(k) === k, JSON.stringify(noLinks(k)));
  check("noLinks collapses the spaces left behind", noLinks("  أ   bit.ly/x   ب  ") === "أ ب");
}

/* ---------- INPUT-3: the cleaned name in the confirmation and reset e-mails ---------- */
{
  const url = "https://silah.win/verify-email?token=x";
  const name = "استلم جائزتك bit.ly/xyz";
  const v = verifyEmail({ name, url, hours: 72 });
  check("verify e-mail: no link from the name in the text", !v.text.includes("bit.ly") && v.text.startsWith("مرحبًا استلم جائزتك،"), v.text.split("\n")[0]);
  check("verify e-mail: no link from the name in the html", !v.html.includes("bit.ly"));
  check("verify e-mail: our own link is kept", v.text.includes(url));
  const r = resetPasswordEmail({ name: "pay@evil.example", url: "https://silah.win/reset-password?token=y", minutes: 30 });
  check("reset e-mail: an address-only name greets plainly", r.text.startsWith("مرحبًا،") && !r.html.includes("evil.example"), r.text.split("\n")[0]);
  check("reset e-mail: our own link is kept", r.text.includes("https://silah.win/reset-password?token=y"));
  const ordinary = verifyEmail({ name: "نورة", url, hours: 72 });
  check("an ordinary name is unchanged in the greeting", ordinary.text.startsWith("مرحبًا نورة،"));
  const s = staffInviteEmail({ name: "خالد", business: "عرض evil.link/x", email: "k@example.com", url: "https://silah.win/scanner" });
  check("staff invite: a short-link domain in the business name is dropped too", !s.text.includes("evil.link") && !s.html.includes("evil.link") && s.text.includes("ادخل ببريدك: k@example.com"));
}

/* ---------- AUTHZ-1: a changed e-mail retires the old links ---------- */
{
  const cur = { email: "owner@example.com", phone: "+966500000000", twoFactor: "" };
  const input = (o: Partial<{ email: string; name: string; companyName: string; phone: string }> = {}) => ({ email: "owner@example.com", name: "سارة", companyName: "مقهى", phone: "+966500000000", ...o });
  const same = planMerchantEdit(cur, input());
  check("unchanged e-mail: no link retired", same.ok && same.retireTokens.length === 0, JSON.stringify(same));
  const upper = planMerchantEdit(cur, input({ email: "OWNER@example.com" }));
  check("same e-mail in other case: no link retired", upper.ok && upper.retireTokens.length === 0, JSON.stringify(upper));
  const changed = planMerchantEdit(cur, input({ email: "new@example.com" }));
  check(
    "changed e-mail: reset and confirmation links retired, confirmation reset",
    changed.ok && changed.retireTokens.includes("reset") && changed.retireTokens.includes("verify") && changed.data.emailVerifiedAt === null,
    JSON.stringify(changed),
  );
  const phoneOnly = planMerchantEdit(cur, input({ phone: "0500000001" }));
  check("a phone-only change retires no link", phoneOnly.ok && phoneOnly.phoneChanged && phoneOnly.retireTokens.length === 0, JSON.stringify(phoneOnly));
  check("audit detail unchanged in shape", changed.ok && editAuditDetail(changed) === "e-mail changed (confirmation reset)");
}

/* ---------- TIME-4 (admin «تمديد التجربة»): end of a Riyadh day ---------- */
{
  // 01:30 Riyadh on 1 Dec = 22:30Z on 30 Nov
  const from = new Date("2026-11-30T22:30:00Z");
  const until = endOfRiyadhDayAfter(from, 14);
  const c = riyadhClock(until);
  check("extended trial ends on the 15th, Riyadh", c.d === 15 && c.m === 11, until.toISOString());
  check("…at the last instant of that Riyadh day", until.toISOString() === "2026-12-15T20:59:59.999Z", until.toISOString());
  const again = endOfRiyadhDayAfter(until, 7);
  check("extending an end-of-day trial lands on the end of a day again", again.toISOString() === "2026-12-22T20:59:59.999Z", again.toISOString());
}

/* ---------- LC-5: re-sync only when the account was locked ---------- */
{
  const now = Date.parse("2026-12-21T12:00:00Z");
  check("a trial ended 5 days ago is locked (re-sync on activation)", isLocked({ trial: true, trialEndsAt: new Date(now - 5 * DAY), paidUntil: null }, now));
  check("a running trial is not locked (no re-sync)", !isLocked({ trial: true, trialEndsAt: new Date(now + 5 * DAY), paidUntil: null }, now));
  check("a paid account in its grace days is not locked (no re-sync)", !isLocked({ trial: false, trialEndsAt: null, paidUntil: new Date(now - DAY) }, now));
  check("an account with no end date is not locked", !isLocked({ trial: false, trialEndsAt: null, paidUntil: null }, now));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
