/**
 * Credentials are typed on many keyboards (the owner's phone, the shop tablet, a staff member's laptop): a password
 * or account e-mail that holds Arabic letters or Arabic-Indic digits cannot be retyped reliably and, for e-mail,
 * cannot receive mail. Owner decision 2026-12-20: passwords and account e-mails are Latin only. Pure (no Node API),
 * shared by the forms (live hint) and the API routes / server actions (the same answer).
 */

/** Printable ASCII only (letters, digits, symbols and the plain space). */
export const LATIN_RE = /^[\x20-\x7E]*$/;

export const PASSWORD_LATIN_MSG = "كلمة المرور بالحروف الإنجليزية والأرقام والرموز فقط، لا بالعربية";
export const PASSWORD_SPACE_MSG = "كلمة المرور لا تبدأ ولا تنتهي بمسافة";
export const PASSWORD_HINT = "8 أحرف على الأقل، بحروف إنجليزية أو أرقام أو رموز، لا بالعربية";
export const EMAIL_LATIN_MSG = "البريد الإلكتروني بالحروف الإنجليزية فقط، مثال: name@example.com";
export const EMAIL_BAD_MSG = "البريد الإلكتروني غير صحيح، مثال: name@example.com";

/** True when the text holds a character outside printable ASCII (an Arabic letter, an Arabic-Indic digit, an emoji…). */
export const hasNonLatin = (s: string) => !LATIN_RE.test(String(s ?? ""));

/** The character-level problem of a password, or null (length and guessability are `passwordProblem`'s job). */
export function passwordCharsProblem(pw: string): string | null {
  const p = String(pw ?? "");
  if (hasNonLatin(p)) return PASSWORD_LATIN_MSG;
  if (p !== p.trim()) return PASSWORD_SPACE_MSG;
  return null;
}

/** Account e-mail (owner, staff, admin edit): ASCII local part and domain, one @, a dotted domain. */
export const ACCOUNT_EMAIL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

/** The problem of an account e-mail (after trim), or null. A non-Latin character gets its own sentence. */
export function emailProblem(email: string): string | null {
  const e = String(email ?? "").trim();
  if (!e) return "أدخل البريد الإلكتروني";
  if (hasNonLatin(e)) return EMAIL_LATIN_MSG;
  if (e.length > 200 || !ACCOUNT_EMAIL_RE.test(e)) return EMAIL_BAD_MSG;
  return null;
}
