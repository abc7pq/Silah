/**
 * Send-time guards (round 34, review 2026-12-19B: M12, L13, L16, L32). Pure: no database, no server imports, so the
 * scheduler, the server actions and the unit tests share one answer to «may this push go to this customer card now?».
 *
 * Every customer-facing push is marketing (PDPL): it needs the customer's consent, a customer card that is still held,
 * and a programme (Card) that is live. A paused programme is a temporary state, so a send blocked by it WAITS up to
 * BLOCK_WAIT_MS after its due time (the merchant may re-activate the card); every other block ends the send at once
 * with a visible «لم تُرسل» (ScheduledJob / PushMessage status "skipped").
 */

/** Why a push cannot go out now, or null when it can. */
export type SendBlock = "card_gone" | "removed" | "no_consent" | "card_paused" | "card_test";

export type GuardCustomerCard = { status: string; pushOptIn?: boolean };
export type GuardCustomer = { marketing: boolean } | null | undefined;

/** The refusal of a manual message to a customer whose marketing flag is off (the dashboard and the wallet tester). True
 *  whether they stopped the offers themself, the merchant did, or they were imported with no text shown. */
export const NO_OFFERS_MSG = "هذا العميل لا يستلم العروض، لذلك لا تُرسل له رسائل يدوية. تصله تحديثات بطاقته (الأختام والمكافآت) تلقائيًا.";
/** The programme (Card row); null when the push names a card that no longer exists. undefined = no card scope. */
export type GuardCard = { status: string } | null | undefined;

/** A blocked send waits this long past its due time for a paused card, re-checked every BLOCK_RETRY_MS. */
export const BLOCK_WAIT_MS = 48 * 36e5;
export const BLOCK_RETRY_MS = 15 * 60e3;

export function sendBlock(cc: GuardCustomerCard | null | undefined, customer: GuardCustomer, card: GuardCard): SendBlock | null {
  if (card === null) return "card_gone";
  if (!cc || cc.status === "removed") return "removed";
  if (!customer?.marketing) return "no_consent";
  if (card && card.status === "paused") return "card_paused";
  if (card && card.status !== "active") return "card_test";
  return null;
}

/** True while a send blocked by a paused card may still wait (its due time + BLOCK_WAIT_MS has not passed). */
export const canStillWait = (dueAt: Date | number | null | undefined, now = Date.now()) => dueAt != null && now < +dueAt + BLOCK_WAIT_MS;

/** What the job runner does with a block: wait (and re-check), or end the send as «لم تُرسل». */
export const waitOrSkip = (block: SendBlock, dueAt: Date | number | null | undefined, now = Date.now()): "wait" | "skip" => (block === "card_paused" && canStillWait(dueAt, now) ? "wait" : "skip");

/** Short Arabic reason shown after «لم تُرسل:» in the dashboard tables and in the single-customer send error. */
export const BLOCK_LABEL: Record<SendBlock, string> = {
  card_gone: "البطاقة لم تعد موجودة",
  removed: "بطاقة العميل محذوفة",
  no_consent: "العميل لا يستلم العروض",
  card_paused: "البطاقة موقوفة",
  card_test: "البطاقة تجريبية",
};
export const SKIPPED_PREFIX = "لم تُرسل: ";
export const skipMessage = (block: SendBlock) => `${SKIPPED_PREFIX}${BLOCK_LABEL[block]}`;
/** Shown with a skipped scheduled MESSAGE (PushMessage keeps no reason column): the possible reasons, in one sentence. */
export const SKIPPED_HINT = "لم تُرسل: البطاقة كانت موقوفة أكثر من 48 ساعة، أو تجريبية أو محذوفة، أو سحب العميل موافقته على استلام العروض، أو بقي الحساب متوقفًا أكثر من 48 ساعة بعد موعدها.";
/** The waiting text (shown beside the job while it waits; it must read as a wait, not a failure: rule 16). */
export const WAITING_PAUSED = "البطاقة موقوفة: ينتظر إعادة تفعيلها";

/**
 * Which of a customer's cards a push goes to: the first card that is still held AND has push notifications on; else the
 * first card still held (the wallet pass gets the message, the log row says «لم يفعّل الإشعارات»); null when none is
 * left. Before round 34 the first card was taken blindly, even a removed one (L16).
 */
export function pickSendCard<T extends GuardCustomerCard>(cards: readonly T[]): T | null {
  const held = cards.filter((c) => c.status !== "removed");
  return held.find((c) => c.pushOptIn) ?? held[0] ?? null;
}
