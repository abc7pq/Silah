import { randomBytes } from "crypto";
import { latinDigits } from "./digits";

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Short human-friendly code for manual entry at the scanner (no 0/O/1/I). */
export function shortCode(len = 8) {
  const b = randomBytes(len);
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHA[b[i] % ALPHA.length];
  return s;
}

export function slugify(name: string) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return `${base || "card"}-${shortCode(5).toLowerCase()}`;
}

/** Customer card serial, format NNNNNN-NNN-NNN (digits only, easy to read out / type at the scanner). */
export function serialCode() {
  const b = randomBytes(12);
  let d = "";
  for (let i = 0; i < 12; i++) d += String(b[i] % 10);
  if (d[0] === "0") d = "7" + d.slice(1);
  return `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9, 12)}`;
}

/**
 * Public referral code of a customer card (CustomerCard.refCode): 8 characters from ALPHA, used in share links
 * `/join/{slug}?ref=…` instead of the serial (the serial is the card's bearer key and must never be shared).
 */
export const newRefCode = () => shortCode(8);

/** A `?ref=` value that has the refCode shape ("abcd2345" → "ABCD2345"), or null. */
export function cleanRefCode(input: string) {
  const s = input.trim().toUpperCase();
  return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(s) ? s : null;
}

/** Route params arrive decoded already; a stray "%" in the URL must become a 404, not a URIError 500. */
export function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Normalise user input for a serial lookup: "123456 789 012" / "123456789012" -> "123456-789-012". */
export function normalizeSerial(input: string) {
  // Arabic-Indic (٠-٩) / Persian (۰-۹) digits count as 0-9
  const d = latinDigits(input).replace(/\D/g, "");
  return d.length === 12 ? `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9, 12)}` : input.trim().toUpperCase();
}

/**
 * Scan code of a customer card (CustomerCard.scanCode, round 17C): 12 characters from ALPHA, the value in the barcode and
 * the number printed under it. Unlike the serial it opens nothing: it only identifies the card to a signed-in scanner.
 */
export const newScanCode = () => shortCode(12);

/** "abcd-efgh-jk23" / "ABCDEFGHJK23" → "ABCDEFGHJK23" when it has the scan-code shape, else null. */
export function cleanScanCode(input: string) {
  const s = input.replace(/[\s-]/g, "").toUpperCase();
  return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(s) ? s : null;
}

/** "ABCDEFGHJK23" → "ABCD-EFGH-JK23" (easier to read out). */
export const formatScanCode = (code: string) => (code.length === 12 ? `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}` : code);
