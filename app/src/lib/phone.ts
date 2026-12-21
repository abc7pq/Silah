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
  const s = String(raw ?? "")
    .replace(/[\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    // invisible fillers that \s does not match (zero-width space / joiners, word joiner, Mongolian vowel separator,
    // Hangul fillers): a name made only of them passed every \u00ABrequired\u00BB check (review 2026-12-21C, INPUT-8)
    .replace(/[\u200B-\u200D\u2060\u180E\u3164\u115F\u1160\uFFA0]/g, "")
    .replace(/[\p{Cc}\u2028\u2029]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  // a name with no letter and no digit (only marks or punctuation) counts as empty
  return /[\p{L}\p{N}]/u.test(s) ? s : "";
}

/**
 * Arabic letter variants folded for search (review 2026-12-21C, INPUT-5): \u00AB\u0627\u062D\u0645\u062F\u00BB finds \u00AB\u0623\u062D\u0645\u062F\u00BB, \u00AB\u0641\u0627\u0637\u0645\u0647\u00BB \u00AB\u0641\u0627\u0637\u0645\u0629\u00BB,
 * \u00AB\u0645\u0635\u0637\u0641\u064A\u00BB \u00AB\u0645\u0635\u0637\u0641\u0649\u00BB, \u00AB\u0645\u062D\u0640\u0645\u062F\u00BB \u00AB\u0645\u062D\u0645\u062F\u00BB. \u0623 \u0625 \u0622 \u0671 \u2192 \u0627, \u0649 \u06CC \u0626 \u2192 \u064A, \u0629 \u2192 \u0647, \u0624 \u2192 \u0648, \u06A9 \u2192 \u0643; tatweel and the harakat removed.
 * FOLD_FROM / FOLD_TO are the same map for Postgres translate() (characters past FOLD_TO's length are deleted).
 */
export const FOLD_TO = "\u0627\u0627\u0627\u0627\u064A\u064A\u064A\u0647\u0648\u0643";
export const FOLD_FROM = "\u0623\u0625\u0622\u0671\u0649\u06CC\u0626\u0629\u0624\u06A9" + "\u0640" + Array.from({ length: 0x065f - 0x064b + 1 }, (_, i) => String.fromCharCode(0x064b + i)).join("") + "\u0670";
const FOLD_MAP = new Map([...FOLD_FROM].map((ch, i) => [ch, FOLD_TO[i] ?? ""]));
export function arabicFold(s: string | null | undefined): string {
  let out = "";
  for (const ch of String(s ?? "").toLowerCase()) out += FOLD_MAP.has(ch) ? FOLD_MAP.get(ch)! : ch;
  return out;
}

/** Name prefixes that are never a first name alone: \u00AB\u0639\u0628\u062F \u0627\u0644\u0644\u0647\u00BB, \u00AB\u0623\u0628\u0648 \u0628\u0643\u0631\u00BB, \u00AB\u0622\u0644 \u0633\u0639\u0648\u062F\u00BB (review 2026-12-21C, INPUT-4). */
const NAME_PREFIXES = new Set(["\u0639\u0628\u062F", "\u0623\u0628\u0648", "\u0627\u0628\u0648", "\u0625\u0628\u0646", "\u0627\u0628\u0646", "\u0628\u0646", "\u0622\u0644", "\u0623\u0645", "\u0627\u0645"]);
/** The first name with a compound prefix kept: \u00AB\u0639\u0628\u062F \u0627\u0644\u0644\u0647 \u0627\u0644\u0634\u0647\u0631\u064A\u00BB \u2192 \u00AB\u0639\u0628\u062F \u0627\u0644\u0644\u0647\u00BB; "" when empty. */
export function firstWord(name: string | null | undefined): string {
  const w = cleanName(name).split(" ").filter(Boolean);
  if (w.length > 1 && NAME_PREFIXES.has(w[0])) return `${w[0]} ${w[1]}`;
  return w[0] ?? "";
}
/** {customerFirstName} in messages: the compound first name, and \u00AB\u0639\u0645\u064A\u0644\u0646\u0627\u00BB for the join placeholder \u00AB\u0639\u0645\u064A\u0644\u00BB or no name,
 *  so \u00AB\u0627\u0634\u062A\u0642\u0646\u0627 \u0644\u0643 \u064A\u0627 \u2026\u00BB never reads \u00AB\u064A\u0627 \u0639\u0628\u062F\u00BB or \u00AB\u064A\u0627 \u0639\u0645\u064A\u0644\u00BB (review 2026-12-21C, INPUT-4). */
export function firstName(name: string | null | undefined): string {
  const f = firstWord(name);
  return !f || f === "\u0639\u0645\u064A\u0644" ? "\u0639\u0645\u064A\u0644\u0646\u0627" : f;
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
