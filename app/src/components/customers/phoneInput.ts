import { latinDigits } from "@/lib/digits";
import { storedPhone } from "@/lib/phone";

/**
 * A customer phone typed or imported on the dashboard (add, edit, CSV), as it is stored (review 2026-12-21C, INPUT-2):
 * the same form as the join route (`+<digits>`, a Saudi number must be a mobile 9665 + 8 digits). Refused: a number
 * Excel saved in scientific notation («9.66512E+11», whose digits are lost), a «+» that is not the first character,
 * fewer than 9 or more than 15 digits. Pure (client- and server-safe), so the unit tests can load it.
 */
export const PHONE_SCIENTIFIC_TEXT = "رقم الجوال محفوظ بصيغة علمية في Excel (مثل 9.66512E+11): اجعل عمود الجوال نصًا وأعد التصدير";
export const PHONE_INVALID_TEXT = "رقم الجوال غير صحيح";
export const PHONE_SAUDI_TEXT = "رقم الجوال غير صحيح: 9 أرقام تبدأ بـ 5";

export function customerPhone(raw: unknown, cc = "+966"): { phone: string; error?: undefined } | { phone?: undefined; error: string } {
  const s = latinDigits(String(raw ?? "")).trim();
  if (/\d[.,٫]?\d*\s*e\s*[+-]?\s*\d+/i.test(s)) return { error: PHONE_SCIENTIFIC_TEXT };
  let d = s.replace(/[^\d+]/g, "");
  if (d.indexOf("+", 1) >= 0) return { error: PHONE_INVALID_TEXT };
  const ccDigits = cc.replace(/\D/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (!d.startsWith("+")) {
    d = d.replace(/^0+/, "");
    if (!d) return { error: PHONE_INVALID_TEXT };
    // same rules as the join form (components/customer/lib normPhone): a code typed without "+" and a trunk zero after the code
    d = ccDigits && d.startsWith(ccDigits) && d.length - ccDigits.length >= 8 ? "+" + d : cc + d;
  }
  if (ccDigits && d.startsWith("+" + ccDigits + "0")) d = "+" + ccDigits + d.slice(ccDigits.length + 1).replace(/^0+/, "");
  const digits = d.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) return { error: PHONE_INVALID_TEXT };
  // the join route's rule (api/issue/[slug]): a Saudi number is a mobile
  if (digits.startsWith("966") && !/^9665\d{8}$/.test(digits)) return { error: PHONE_SAUDI_TEXT };
  const stored = storedPhone(d);
  return stored ? { phone: stored } : { error: PHONE_INVALID_TEXT };
}
