/**
 * Shape of a customer card's scan code (CustomerCard.scanCode, round 17C): 12 characters from the ambiguity-free
 * alphabet (no 0/O, 1/I/L). Pure, importable from client components (lib/ids.ts needs node:crypto, this file does not).
 */

/** "abcd-efgh-jk23" / "ABCDEFGHJK23" → "ABCDEFGHJK23" when it has the scan-code shape, else null. */
export function cleanScanCode(input: string) {
  const s = input.replace(/[\s-]/g, "").toUpperCase();
  return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(s) ? s : null;
}

/** "ABCDEFGHJK23" → "ABCD-EFGH-JK23" (easier to read out). */
export const formatScanCode = (code: string) => (code.length === 12 ? `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}` : code);
