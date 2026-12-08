import { latinDigits } from "./digits";

/** Oldest birthday year accepted anywhere (join form, dashboard, import): 110 years back. */
export const BIRTHDAY_MAX_AGE = 110;

/** The message every merchant-side birthday field shows (add customer, profile, import). */
export const BIRTHDAY_ERROR = "تاريخ الميلاد غير صحيح: يوم/شهر أو يوم/شهر/سنة، مثل 14/03 أو 14/03/1995";

/**
 * A birthday as the dashboard stores it: "dd/mm" or "dd/mm/yyyy" ("" when empty or invalid). Accepts dd/mm,
 * dd/mm/yyyy (/ . or -) and yyyy-mm-dd. The day must exist in that month (31/02 is refused: the birthday push would
 * never fire), 29/02 only in a leap year when a year is given, and a year within the last BIRTHDAY_MAX_AGE years.
 * Client-safe, so the import preview flags the same cells the server drops (QA 2026-12-08).
 */
export function normBirthday(s: string, now = new Date()): string {
  const t = latinDigits(String(s ?? "")).trim();
  if (!t) return "";
  let d = 0;
  let m = 0;
  let y = "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(t); // a time after the date is ignored
  if (iso) [y, m, d] = [iso[1], +iso[2], +iso[3]];
  else {
    // a 2-digit year (14/03/95) is ignored: the day and month are kept
    const p = /^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{4}|\d{2}))?$/.exec(t);
    if (!p) return "";
    [d, m, y] = [+p[1], +p[2], p[3]?.length === 4 ? p[3] : ""];
  }
  if (m < 1 || m > 12 || d < 1 || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) return "";
  if (y) {
    const yr = Number(y);
    const thisYear = new Date(now.getTime() + 3 * 36e5).getUTCFullYear(); // Riyadh year
    if (yr < thisYear - BIRTHDAY_MAX_AGE || yr > thisYear) return "";
    if (m === 2 && d === 29 && !(yr % 4 === 0 && (yr % 100 !== 0 || yr % 400 === 0))) return "";
  }
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${p2(d)}/${p2(m)}${y ? "/" + y : ""}`;
}

/** Import preview / result: why a cell of this column would be dropped ("" when it is fine or empty). */
export function importCellProblem(key: string, raw: string): string {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (key === "email" && !(v.length <= 120 && /^\S+@\S+\.\S+$/.test(v))) return "بريد غير صحيح";
  if (key === "birthday" && !normBirthday(v)) return "تاريخ غير صحيح";
  return "";
}
