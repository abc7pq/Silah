import { latinDigits } from "./digits";

/**
 * Phone helpers for the merchant's own customer list / profile (client-safe).
 * Stored numbers are E.164 (+9665XXXXXXXX); local "05…" / "5…" inputs are treated as Saudi mobiles.
 */

/**
 * A person's name as typed on a form (join form, dashboard, CSV): control characters and line breaks become spaces,
 * bidi embedding / override / isolate controls (U+202A–202E, U+2066–2069) are removed (an RLO in a name would reverse
 * the text that follows it in lists, CSV and message bodies), whitespace is collapsed. RLM / LRM marks are kept.
 */
export function cleanName(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/[\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/[\p{Cc}\u2028\u2029]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Digits only, in international form without "+" (for wa.me): "+966 57 123 0029" / "0571230029" → "966571230029". */
export function phoneDigits(p: string | null | undefined): string {
  // Arabic-Indic and Persian digits count as 0-9 (shared helper, lib/digits)
  let d = latinDigits(p).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = "966" + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = "966" + d;
  return d;
}

/** Readable full number: "+966 57 123 0029" for Saudi mobiles, otherwise "+<digits>" (or the raw value). */
export function formatPhone(p: string | null | undefined): string {
  const d = phoneDigits(p);
  if (!d) return "";
  const m = /^966(5\d)(\d{3})(\d{4})$/.exec(d);
  if (m) return `+966 ${m[1]} ${m[2]} ${m[3]}`;
  return d.length >= 8 ? `+${d}` : (p ?? "").trim();
}

/** https://wa.me/9665XXXXXXXX (digits only), or "" when the number is too short to be real. */
export const waHref = (p: string | null | undefined) => {
  const d = phoneDigits(p);
  return d.length >= 8 ? `https://wa.me/${d}` : "";
};

/** tel:+9665XXXXXXXX, or "". */
export const telHref = (p: string | null | undefined) => {
  const d = phoneDigits(p);
  return d.length >= 8 ? `tel:+${d}` : "";
};

/**
 * A phone typed by an owner or for a staff member, as it is stored: "" when empty, null when it can't be a real
 * number, otherwise "+<digits>" with Saudi local forms made international ("0500000009" / "500000009" →
 * "+966500000009"; QA 2026-12-08: a staff phone was kept as «500000009»). A number starting 9665 must be a full mobile.
 */
export function storedPhone(raw: string | null | undefined): string | null {
  if (!String(raw ?? "").trim()) return "";
  const d = phoneDigits(raw);
  if (d.length < 8 || d.length > 15) return null;
  if (d.startsWith("9665") && !/^9665\d{8}$/.test(d)) return null;
  return "+" + d;
}

/** Masked form for exports when the merchant turns on «إخفاء أرقام الجوال في التصدير»: "+966 57 *** 0029". */
export function maskPhone(p: string | null | undefined): string {
  const d = phoneDigits(p);
  if (d.length < 8) return (p ?? "").trim();
  const m = /^966(5\d)\d{3}(\d{4})$/.exec(d);
  if (m) return `+966 ${m[1]} *** ${m[2]}`;
  return `+${d.slice(0, 3)} *** ${d.slice(-4)}`;
}

/** "n•••@gmail.com" for public pages (the card details page): the first letter and the domain only. */
export function maskEmail(e: string | null | undefined): string {
  const v = (e ?? "").trim();
  const at = v.lastIndexOf("@");
  if (at < 1) return v ? "•••" : "";
  return `${v[0]}•••${v.slice(at)}`;
}
