import { emailProblem } from "./latin";
import { storedPhone } from "./phone";

/**
 * «تعديل البيانات» on /admin/merchants/[id] (round 37, review 2026-12-19B M15 + L28), as a pure plan so it can be
 * tested without the database: the same rules the merchant's own settings page applies.
 *   - the phone is stored like everywhere else (`storedPhone`: "05…" → "+9665…"); a value that cannot be a number is
 *     refused, so a two-step SMS account is never left with a number no message can reach;
 *   - a changed phone loses its confirmation, and is refused while two-step sign-in by SMS is on (the codes go to the
 *     stored number; the admin's «إيقافه (إعادة ضبط)» comes first, like the merchant's own «أوقف التحقق بخطوتين أولًا»);
 *   - a changed e-mail loses its confirmation (nobody has proved the new address; the admin has «تأكيده يدويًا»);
 *   - an unchanged e-mail is never re-validated (a legacy address stays), a changed one must be a Latin address;
 *   - a changed e-mail retires every unused reset and confirmation link: they went to the old mailbox, and would
 *     otherwise reset the password or confirm the new, unproven address (review 2026-12-21C, AUTHZ-1).
 * Uniqueness of the e-mail is the caller's (it needs the database).
 */
export type EditCurrent = { email: string; phone: string; twoFactor: string };
export type EditInput = { email: string; name: string; companyName: string; phone: string };
export type EditData = { email: string; name: string; companyName: string; phone: string; phoneVerifiedAt?: null; emailVerifiedAt?: null };
export type EditRefusal = "bad_email" | "bad_phone" | "phone_2fa";
export type TokenKind = "reset" | "verify";
export type EditPlan = { ok: true; data: EditData; emailChanged: boolean; phoneChanged: boolean; retireTokens: TokenKind[] } | { ok: false; code: EditRefusal };

export function planMerchantEdit(cur: EditCurrent, input: EditInput): EditPlan {
  const email = input.email.trim().toLowerCase();
  const emailChanged = email !== cur.email.toLowerCase();
  if (emailChanged && emailProblem(email)) return { ok: false, code: "bad_email" };
  const phone = storedPhone(input.phone);
  if (phone === null) return { ok: false, code: "bad_phone" };
  // compared in stored form on both sides: a legacy row saved as «05…» (what M15 describes) re-submitted unchanged is not
  // a change, and the save silently repairs it to «+9665…»
  const phoneChanged = phone !== (storedPhone(cur.phone) ?? cur.phone);
  if (phoneChanged && cur.twoFactor === "sms") return { ok: false, code: "phone_2fa" };
  const data: EditData = { email, name: input.name, companyName: input.companyName, phone };
  if (phoneChanged) data.phoneVerifiedAt = null;
  if (emailChanged) data.emailVerifiedAt = null;
  return { ok: true, data, emailChanged, phoneChanged, retireTokens: emailChanged ? ["reset", "verify"] : [] };
}

/** The audit detail of an edit: what changed, never the values. */
export function editAuditDetail(p: { emailChanged: boolean; phoneChanged: boolean }) {
  const parts = [];
  if (p.emailChanged) parts.push("e-mail changed (confirmation reset)");
  if (p.phoneChanged) parts.push("phone changed (confirmation reset)");
  return parts.length ? parts.join(" · ") : "details";
}
