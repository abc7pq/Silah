/**
 * Pure rules of the customer-facing kiosk (round 36, review 2026-12-19B M13 / L23 / L25). No database, no React: the
 * kiosk screen and the scanner routes import from here, and the unit tests run it directly.
 */
import { cleanScanCode } from "./scanCode"; // not ./ids: that module needs node:crypto and this one is bundled for the kiosk tablet
import { latinDigits } from "./digits";

/**
 * What a customer may type into the kiosk instead of scanning: the 12-character scan code printed under the barcode
 * (letters and digits, dashes or spaces allowed, any case) or, for passes made before round 17C, the 12-digit serial
 * (Arabic-Indic digits count). Anything else (a name, a phone number, a partial code) → null: the kiosk never searches.
 */
export function kioskTypedCode(input: string): string | null {
  const text = latinDigits(input.trim());
  const digits = text.replace(/[\s-]/g, "");
  if (/^\d{12}$/.test(digits)) return digits;
  return cleanScanCode(text);
}

/**
 * The reason a scan is refused, in words for the CUSTOMER standing at the tablet (the staff hint names dashboard tabs).
 * `pending` marks a membership that waits for the staff to activate it (Block.pending, never inferred from the title).
 * A removed card is restored only by the customer, from the phone that held it (L22): the staff are not promised a restore.
 */
export function kioskBlockText(block: { code: "paused" | "removed" | "expired" | "used"; pending?: boolean }): string {
  switch (block.code) {
    case "paused":
      return "هذا البرنامج متوقف مؤقتًا عند المتجر. يُرجى مراجعة الموظف.";
    case "removed":
      return "هذه البطاقة أُلغيت. يُرجى مراجعة الموظف.";
    case "used":
      return "هذا الكوبون استُخدم من قبل. يُرجى مراجعة الموظف.";
    case "expired":
      return block.pending ? "تبدأ عضويتك بعد تفعيلها عند الموظف. يُرجى مراجعة الموظف." : "انتهت صلاحية هذه البطاقة. يُرجى مراجعة الموظف.";
  }
}

/**
 * The time a queued (offline) operation is recorded at: its own time, but never at or before the card's latest row.
 * A row dated earlier would slip under the latest one in the history, so neither could be undone («تراجع» needs the
 * operation to be the card's last row). One millisecond after the latest row keeps the order strict.
 */
export function clampQueuedAt(queuedAt: Date | null, lastRowAt: Date | null | undefined): Date | null {
  if (!queuedAt) return null;
  if (lastRowAt && queuedAt.getTime() <= lastRowAt.getTime()) return new Date(lastRowAt.getTime() + 1);
  return queuedAt;
}
