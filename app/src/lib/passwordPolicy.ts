/**
 * Password rule for owners and staff (QA 2026-12-08 M2: «12345678» was accepted). Pure, so the forms and the API
 * routes give the same answer. 8–200 characters, and not one of the passwords every guessing list starts with:
 * a common password, one repeated character, a run of keyboard / digit sequence, or the e-mail's own name.
 * Returns the Arabic message, or null when the password is acceptable.
 */
import { passwordCharsProblem } from "./latin";

const COMMON = new Set([
  "password", "password1", "password123", "passw0rd", "p@ssw0rd", "qwerty", "qwertyui", "qwerty123", "qwertyuiop", "asdfghjk",
  "asdfghjkl", "zxcvbnm1", "iloveyou", "iloveyou1", "admin123", "administrator", "welcome1", "welcome123", "letmein1",
  "football", "baseball", "superman", "sunshine", "princess", "starwars", "whatever", "trustno1", "dragon12", "monkey12",
  "abc12345", "abcd1234", "1q2w3e4r", "1q2w3e4r5t", "1qaz2wsx", "zaq12wsx", "aa123456", "a1234567", "a12345678",
  "silah123", "silah1234", "silah2026", "saudi123", "riyadh123", "ksa12345", "mohammed", "mohammad", "muhammad",
  "abdullah", "11223344", "12121212", "12341234", "123123123", "112233445566", "147258369", "159753456", "789456123",
  "987654321", "123456789", "1234567890", "0123456789", "12345678", "87654321", "123qweasd", "qweasdzxc",
]);

const SEQUENCES = ["0123456789", "9876543210", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

export const PASSWORD_MIN = 8;

export function passwordProblem(pw: string, email = ""): string | null {
  const p = String(pw ?? "");
  if (p.length < PASSWORD_MIN) return "كلمة المرور 8 أحرف على الأقل";
  if (p.length > 200) return "كلمة المرور طويلة جدًا";
  // 2026-12-20 (owner): Latin only; an Arabic password cannot be retyped on another keyboard
  const chars = passwordCharsProblem(p);
  if (chars) return chars;
  const low = p.toLowerCase();
  const user = String(email ?? "").toLowerCase().split("@")[0] ?? "";
  if (COMMON.has(low) || /^(.)\1+$/.test(p) || SEQUENCES.some((s) => s.includes(low)) || (user.length >= 4 && low.includes(user)))
    return "كلمة المرور سهلة التخمين. اختر كلمة أخرى تمزج حروفًا وأرقامًا ولا تكون متتالية أو شائعة.";
  return null;
}
