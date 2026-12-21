/**
 * Digit normalisation (client- and server-safe). The app shows Latin digits (0–9) everywhere, but an iPhone or
 * Android keyboard set to Arabic types Arabic-Indic (٠–٩) or Persian (۰–۹) digits and the Arabic decimal «٫» /
 * thousands «٬» separators. Every number-like input accepts those and stores Latin digits.
 */

/** Arabic-Indic (U+0660–0669) and Persian (U+06F0–06F9) digits → 0–9; everything else unchanged. */
export function latinDigits(s: string | null | undefined): string {
  return String(s ?? "").replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 0xf));
}

/**
 * What a number field keeps while the user types: Latin digits, at most one «.» (when `decimal`), a leading «-»
 * (when `negative`). The Arabic decimal mark «٫» becomes «.»; thousands separators («٬», «,», «،», spaces, NBSP)
 * are dropped (a comma is never a decimal mark in Saudi usage, and treating it as one would break "1,200" mid-typing).
 * Returns a string so a half-typed "12." survives. Money typed as free text goes through parseMoneyInput instead.
 */
export function cleanNumberInput(raw: string | null | undefined, { decimal = false, negative = false }: { decimal?: boolean; negative?: boolean } = {}): string {
  let s = latinDigits(raw).replace(/٫/g, ".").replace(/[٬,،\s  ]/g, "");
  const neg = negative && s.startsWith("-");
  s = s.replace(/[^\d.]/g, "");
  if (decimal) {
    const i = s.indexOf(".");
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, "");
  } else s = s.replace(/\./g, "");
  return (neg ? "-" : "") + s;
}

/** Parse a typed number (any digit set) → finite number, or `null` when empty / not a number. */
export function parseNumberInput(raw: string | number | null | undefined, opts?: { decimal?: boolean; negative?: boolean }): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const s = cleanNumberInput(raw, { decimal: true, negative: true, ...opts });
  if (s === "" || s === "-" || s === "." || s === "-.") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Why a typed amount was refused (review 2026-12-21C, INPUT-1). */
export const AMBIGUOUS_AMOUNT_TEXT = "استخدم النقطة للكسور، مثل 12.50";

/**
 * Parse a money amount (review 2026-12-21C, INPUT-1). Some keyboards put «,» on the decimal key and a card may show
 * amounts with a comma, so a comma is read by its shape instead of being dropped: «12,5» / «12,50» (one comma, 1–2
 * final digits) = a decimal mark; «1,200» / «12,500.5» (groups of exactly 3 digits) = thousands marks; anything else
 * («1,2,3», «1,2345») is ambiguous and refused. «٫» is the decimal mark, «٬» and spaces are thousands marks.
 * Returns `{ value: null }` for an empty field, `{ value: NaN, error }` for a refused one.
 */
export function parseMoneyInput(raw: string | null | undefined): { value: number | null; error?: string } {
  let s = latinDigits(raw).replace(/٫/g, ".").replace(/[٬\s  ]/g, "").replace(/،/g, ",");
  if (s === "") return { value: null };
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  const bad = { value: NaN, error: AMBIGUOUS_AMOUNT_TEXT };
  if (s.includes(",")) {
    if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
    else if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, "");
    else return bad;
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return { value: NaN, error: "أدخل مبلغًا صحيحًا بالأرقام" };
  const n = Number(s);
  return Number.isFinite(n) ? { value: neg ? -n : n } : { value: NaN, error: "أدخل مبلغًا صحيحًا بالأرقام" };
}
