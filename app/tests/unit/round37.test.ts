/**
 * Round 37 (review 2026-12-19B: admin + account): pure checks, no database.
 *   M15 + L28  «تعديل البيانات» on /admin: phone normalised, confirmation reset on change, refused while SMS 2FA, e-mail reset
 *   L30        authenticator codes typed with Arabic-Indic / Persian digits verify (admin login + merchant 2FA share verifyTotp)
 *   L34        joinClosed: suspended or locked → no new card from the join links
 *   L35        the delete audit keeps a masked e-mail
 *
 *   npx tsx --conditions=react-server tests/unit/round37.test.ts
 */
import { editAuditDetail, planMerchantEdit } from "../../src/lib/adminEdit";
import { newTotpSecret, totp, verifyTotp } from "../../src/lib/totp";
import { joinClosed, JOIN_LOCKED, isLocked } from "../../src/lib/access";
import { maskEmail } from "../../src/lib/phone";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

/* ---------- M15 + L28: the admin edit plan ---------- */
const cur = { email: "owner@example.com", phone: "+966500000001", twoFactor: "" };
const input = (o: Partial<{ email: string; name: string; companyName: string; phone: string }> = {}) => ({ email: cur.email, name: "نورة", companyName: "مقهى", phone: cur.phone, ...o });

{
  const p = planMerchantEdit(cur, input());
  check("unchanged details: ok, nothing reset", p.ok && !p.emailChanged && !p.phoneChanged && !("phoneVerifiedAt" in p.data) && !("emailVerifiedAt" in p.data), JSON.stringify(p));
}
{
  // the same number typed in local form is not a change (it is stored in international form already)
  const p = planMerchantEdit(cur, input({ phone: "0500000001" }));
  check("same phone in local form: not a change", p.ok && !p.phoneChanged && p.data.phone === "+966500000001", JSON.stringify(p));
}
{
  const p = planMerchantEdit(cur, input({ phone: "05 0000 0002" }));
  check("new local phone → +9665…, confirmation reset", p.ok && p.phoneChanged && p.data.phone === "+966500000002" && p.data.phoneVerifiedAt === null, JSON.stringify(p));
}
{
  const p = planMerchantEdit(cur, input({ phone: "٠٥٠٠٠٠٠٠٠٣" }));
  check("Arabic-Indic digits in the phone are read", p.ok && p.data.phone === "+966500000003", JSON.stringify(p));
}
{
  const p = planMerchantEdit(cur, input({ phone: "" }));
  check("empty phone is allowed (stored as empty), a cleared number is a change", p.ok && p.data.phone === "" && p.phoneChanged && p.data.phoneVerifiedAt === null, JSON.stringify(p));
}
{
  const p = planMerchantEdit(cur, input({ phone: "0512" }));
  check("a value that cannot be a number → bad_phone", !p.ok && p.code === "bad_phone", JSON.stringify(p));
  const q = planMerchantEdit(cur, input({ phone: "96650000" }));
  check("a Saudi mobile prefix with too few digits → bad_phone", !q.ok && q.code === "bad_phone", JSON.stringify(q));
  const r = planMerchantEdit(cur, input({ phone: "+971501234567" }));
  check("a foreign mobile is kept in international form", r.ok && r.data.phone === "+971501234567", JSON.stringify(r));
}
{
  const smsCur = { ...cur, twoFactor: "sms" };
  const p = planMerchantEdit(smsCur, input({ phone: "0500000009" }));
  check("SMS two-step on: a phone change is refused (phone_2fa)", !p.ok && p.code === "phone_2fa", JSON.stringify(p));
  const q = planMerchantEdit(smsCur, input({ name: "سارة" }));
  check("SMS two-step on: other details still save with the same phone", q.ok && q.data.name === "سارة" && !q.phoneChanged, JSON.stringify(q));
  const r = planMerchantEdit({ ...cur, twoFactor: "totp" }, input({ phone: "0500000009" }));
  check("authenticator two-step: a phone change is fine (codes do not go by SMS)", r.ok && r.phoneChanged, JSON.stringify(r));
  const s = planMerchantEdit(smsCur, input({ phone: "" }));
  check("SMS two-step on: clearing the phone is refused too (phone_2fa)", !s.ok && s.code === "phone_2fa", JSON.stringify(s));
  const t = planMerchantEdit(smsCur, input({ phone: "0512" }));
  check("SMS two-step on: an impossible number is bad_phone, not phone_2fa", !t.ok && t.code === "bad_phone", JSON.stringify(t));
}
{
  // a legacy row saved as «05…» before this round (the M15 case): re-submitted unchanged it is not a change, and is repaired
  const legacy = { ...cur, phone: "0500000001" };
  const p = planMerchantEdit(legacy, input({ phone: "0500000001" }));
  check("legacy local-form row + the same local input: not a change, stored as +9665…", p.ok && !p.phoneChanged && p.data.phone === "+966500000001" && !("phoneVerifiedAt" in p.data), JSON.stringify(p));
  const q = planMerchantEdit(legacy, input({ phone: "+966500000001" }));
  check("legacy local-form row + the same number in international form: not a change", q.ok && !q.phoneChanged, JSON.stringify(q));
  const r = planMerchantEdit({ ...legacy, twoFactor: "sms" }, input({ name: "سارة", phone: "0500000001" }));
  check("legacy row with SMS two-step: a name-only save is not refused", r.ok && !r.phoneChanged && r.data.name === "سارة", JSON.stringify(r));
  const s = planMerchantEdit({ ...cur, phone: "garbage" }, input({ phone: "garbage" }));
  check("an unparseable stored value re-submitted: refused as bad_phone (never silently kept)", !s.ok && s.code === "bad_phone", JSON.stringify(s));
}
{
  const p = planMerchantEdit(cur, input({ email: "New.Owner@Example.com" }));
  check("new e-mail: lower-cased, confirmation reset", p.ok && p.emailChanged && p.data.email === "new.owner@example.com" && p.data.emailVerifiedAt === null, JSON.stringify(p));
  const q = planMerchantEdit(cur, input({ email: "OWNER@example.com" }));
  check("same e-mail in another case: not a change", q.ok && !q.emailChanged && !("emailVerifiedAt" in q.data), JSON.stringify(q));
  const r = planMerchantEdit(cur, input({ email: "مالك@example.com" }));
  check("a non-Latin new e-mail → bad_email", !r.ok && r.code === "bad_email", JSON.stringify(r));
  const s = planMerchantEdit({ ...cur, email: "مالك@example.com" }, input({ email: "مالك@example.com", name: "x" }));
  check("an unchanged legacy e-mail is not re-validated", s.ok && !s.emailChanged, JSON.stringify(s));
}
{
  const p = planMerchantEdit(cur, input({ email: "new@example.com", phone: "0500000005" }));
  check("audit detail names what changed, never the values", p.ok && editAuditDetail(p) === "e-mail changed (confirmation reset) · phone changed (confirmation reset)" && !editAuditDetail(p).includes("example"), p.ok ? editAuditDetail(p) : "");
  check("audit detail of an unchanged e-mail / phone is «details»", editAuditDetail({ emailChanged: false, phoneChanged: false }) === "details");
}

/* ---------- L30: Arabic-Indic / Persian digits in an authenticator code ---------- */
{
  const s = newTotpSecret();
  const now = 1_800_000_000_000;
  const code = totp(s, now);
  const arabic = code.replace(/\d/g, (d) => String.fromCharCode(0x660 + Number(d)));
  const persian = code.replace(/\d/g, (d) => String.fromCharCode(0x6f0 + Number(d)));
  check("Arabic-Indic digits verify", verifyTotp(s, arabic, { now }) !== null, `${code} as ${arabic}`);
  check("Persian digits verify", verifyTotp(s, persian, { now }) !== null, `${code} as ${persian}`);
  check("Arabic-Indic digits with a space verify", verifyTotp(s, `${arabic.slice(0, 3)} ${arabic.slice(3)}`, { now }) !== null);
  check("a wrong code in Arabic-Indic digits is still refused", verifyTotp(s, (code === "000000" ? "000001" : "000000").replace(/\d/g, (d) => String.fromCharCode(0x660 + Number(d))), { now }) === null);
  check("mixed junk is refused", verifyTotp(s, "١٢a٤٥٦", { now }) === null);
}

/* ---------- L34: joinClosed ---------- */
{
  const N = Date.UTC(2026, 11, 20);
  const live = { trial: true, trialEndsAt: new Date(N + 5 * 864e5), paidUntil: null, suspendedAt: null };
  check("a live trial account: join open", !joinClosed(live, N));
  check("a suspended live account: join closed", joinClosed({ ...live, suspendedAt: new Date(N) }, N));
  const locked = { trial: true, trialEndsAt: new Date(N - 10 * 864e5), paidUntil: null, suspendedAt: null };
  check("a locked account: join closed (as before)", isLocked(locked, N) && joinClosed(locked, N));
  const grace = { trial: false, trialEndsAt: null, paidUntil: new Date(N - 864e5), suspendedAt: null };
  check("in the grace days: join still open", !joinClosed(grace, N));
  check("an account with no end date: join open", !joinClosed({ trial: false, trialEndsAt: null, paidUntil: null, suspendedAt: null }, N));
  check("the sentence names no reason (locked and suspended share it)", JOIN_LOCKED.includes("لا يمكن إصدار بطاقات جديدة") && !JOIN_LOCKED.includes("موقوف"));
}

/* ---------- L35: masked e-mail in the delete audit ---------- */
{
  check("maskEmail keeps the first letter and the domain only", maskEmail("owner@example.com") === "o•••@example.com", maskEmail("owner@example.com"));
  check("maskEmail of a one-letter local part", maskEmail("a@b.co") === "a•••@b.co", maskEmail("a@b.co"));
  check("maskEmail never returns the address itself", !maskEmail("qa.tester@mail.test").includes("qa.tester"));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
