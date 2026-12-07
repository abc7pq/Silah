/**
 * Pure checks for the /admin second factor (TOTP, RFC 6238) and the admin status labels. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/admin.test.ts
 */
import { base32Decode, base32Encode, newTotpSecret, otpauthUrl, totp, verifyTotp } from "../../src/lib/totp";
import { merchantStatus } from "../../src/components/admin/fmt";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// RFC 6238 appendix B, SHA-1, 8 digits, key "12345678901234567890"
const rfcKey = base32Encode(Buffer.from("12345678901234567890"));
for (const [t, want] of [
  [59, "94287082"],
  [1111111109, "07081804"],
  [1111111111, "14050471"],
  [1234567890, "89005924"],
  [2000000000, "69279037"],
  [20000000000, "65353130"],
] as const) {
  const got = totp(rfcKey, t * 1000, 8);
  check(`RFC 6238 vector T=${t}`, got === want, `got ${got}, want ${want}`);
}

check("base32 round trip", base32Decode(base32Encode(Buffer.from("hello silah")))!.toString() === "hello silah");
check("base32 ignores spaces / case", base32Decode("jbsw y3dp")!.toString() === "Hello");
check("base32 rejects junk", base32Decode("ABC1") === null);
const s = newTotpSecret();
check("new secret is 32 base32 chars (160 bits)", /^[A-Z2-7]{32}$/.test(s), s);

const now = 1_800_000_000_000;
const code = totp(s, now);
check("current code verifies", verifyTotp(s, code, { now }) !== null);
check("code with spaces verifies", verifyTotp(s, `${code.slice(0, 3)} ${code.slice(3)}`, { now }) !== null);
check("previous step still accepted (clock skew)", verifyTotp(s, totp(s, now - 30_000), { now }) !== null);
check("two steps old refused", verifyTotp(s, totp(s, now - 60_000), { now }) === null || totp(s, now - 60_000) === code);
check("wrong code refused", verifyTotp(s, code === "000000" ? "000001" : "000000", { now }) === null);
check("non-digits refused", verifyTotp(s, "12a456", { now }) === null);
const step = verifyTotp(s, code, { now })!;
check("replay of the same step refused", verifyTotp(s, code, { now, afterStep: step }) === null);
check("next step after a used one accepted", verifyTotp(s, totp(s, now + 30_000), { now: now + 30_000, afterStep: step }) !== null);
check("otpauth url", otpauthUrl("ABC", "a@b.co").startsWith("otpauth://totp/Silah%20Admin%3Aa%40b.co?secret=ABC&issuer=Silah%20Admin"));

const N = Date.UTC(2026, 11, 7);
const st = (o: { suspendedAt?: Date | null; trial: boolean; trialEndsAt?: Date | null; paidUntil?: Date | null }) => merchantStatus({ suspendedAt: null, trialEndsAt: null, paidUntil: null, ...o }, N);
check("status: suspended wins", st({ suspendedAt: new Date(N), trial: true, trialEndsAt: new Date(N + 5 * 864e5) }).label === "موقوف");
check("status: trial days", st({ trial: true, trialEndsAt: new Date(N + 5 * 864e5) }).label === "تجربة · 5 يوم");
check("status: trial ending soon is amber", st({ trial: true, trialEndsAt: new Date(N + 2 * 864e5) }).tone === "bd-am");
check("status: trial ended → grace", st({ trial: true, trialEndsAt: new Date(N - 1) }).label === "انتهت التجربة · مهلة 3 يوم");
check("status: trial ended 4 days ago → stopped", st({ trial: true, trialEndsAt: new Date(N - 4 * 864e5) }).label === "متوقف · انتهت التجربة");
check("status: subscribed with no end", st({ trial: false }).label === "مشترك (بلا انتهاء)");
check("status: subscribed until", st({ trial: false, paidUntil: new Date(N + 40 * 864e5) }).label.startsWith("مشترك حتى"));
check("status: subscription ended → grace", st({ trial: false, paidUntil: new Date(N - 864e5) }).label === "انتهى الاشتراك · مهلة 2 يوم");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
