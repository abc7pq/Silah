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
 * Returns a string so a half-typed "12." survives.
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
