import "server-only";
import { db } from "./db";
import { pushTitleFor, sendWebPush, type WebPushResult } from "./webpush";
import { queueWalletSync, syncWallets } from "./wallet/sync";

/**
 * Outbox: every customer-facing send is written to OutboxLog (visible in the dashboard) and echoed to the console.
 * - push: REALLY delivered via Web Push (VAPID) to the devices that opted in on /app/{serial}/push; the log row records
 *   the outcome: "sent" | "no_subscription" | "failed" | "scheduled" (a scheduled manual push, sent later by the scheduler).
 * - email / SMS: real account e-mail and SMS codes go through lib/email.ts and lib/sms.ts (rounds 18–19), which log
 *   their own rows; a row written here for these channels is log-only (status "logged"), never delivered.
 */
export type OutboxChannel = "email" | "sms" | "push";
export type PushStatus = "sent" | "no_subscription" | "failed" | "scheduled" | "logged";

const SERIAL_RE = /\b(\d{6}-\d{3}-\d{3})\b/g;
/** The serial at the END of a "name · serial" label (the customer name before it is free text and may contain digits). */
const lastSerial = (to: string | undefined) => [...(to ?? "").matchAll(SERIAL_RE)].at(-1)?.[1];

export async function logSend(p: {
  merchantId: string;
  channel: OutboxChannel;
  to?: string;
  subject?: string;
  body: string;
  source?: string;
  /** push only: the target customer card (otherwise the serial at the end of `to`, among THIS merchant's cards). */
  customerCardId?: string;
  /** push only: link opened by the notification (defaults to the card page). */
  url?: string;
  /** push only: outcome already known (delivered by the caller) — record it without delivering again. */
  status?: PushStatus;
  /** push only: false = record without delivering (e.g. summary rows). */
  deliver?: boolean;
}) {
  let status: string = "logged";
  let detail = "";
  if (p.channel === "push" && p.status) status = p.status;
  else if (p.channel === "push" && p.deliver !== false) {
    const r = await deliverPush({ merchantId: p.merchantId, customerCardId: p.customerCardId, serial: p.customerCardId ? undefined : lastSerial(p.to), body: p.body, url: p.url, source: p.source });
    status = r.status;
    detail = r.result ? ` [${r.result.codes.join(",") || "-"}]` : "";
  }
  const row = await db.outboxLog.create({
    data: { merchantId: p.merchantId, channel: p.channel, to: p.to ?? "", subject: p.subject ?? "", body: p.body, source: p.source ?? "", status },
  });
  // The console line used to carry the recipient (phone / e-mail / "name · serial") and the start of the body — the
  // join SMS body holds the card's bearer serial. Outside development (where the echo replaces a real provider) only
  // channel, status, source and the last two characters of the recipient reach stdout; the full row is in OutboxLog.
  if (process.env.NODE_ENV === "development") console.log(`[outbox:${p.channel}:${status}${detail}] → ${p.to ?? "-"} | ${p.subject ?? ""} | ${p.body.slice(0, 120)}`);
  else console.log(`[outbox:${p.channel}:${status}${detail}] → ${maskRecipient(p.to)} | ${p.source || "-"}`);
  return row;
}

/** "…67": enough to tell two sends apart in a log, not enough to identify or reach the recipient. */
export const maskRecipient = (to: string | undefined) => (to && to.trim().length > 2 ? `…${to.trim().slice(-2)}` : "…");

/**
 * Deliver one push to one customer card via Web Push. With `merchantId` the target must be a card of that merchant
 * (a customer-card id or serial of another business is never reached: tenant isolation).
 * Only cards that opted in (pushOptIn) and are not removed are targeted; a scheduled manual push (source "push:{id}"
 * whose PushMessage is still "scheduled") is not delivered now — the scheduler sends it at its time.
 * `attempt` (a retried push_send job passes 2, 3): the wallet pass gets the message on the first attempt only — a retry
 * after a Web Push failure must not queue a second pass update carrying the same text.
 */
/** How long a scheduled message waits for its wallet pass update before the job goes on. */
export const WALLET_WAIT_MS = 15_000;
/** Resolves when `p` settles or after `ms`, whichever is first (`p` keeps running). Never rejects. */
export function waitAtMost(p: Promise<unknown>, ms: number): Promise<void> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.then(
      () => undefined,
      () => undefined,
    ),
    new Promise<void>((r) => {
      t = setTimeout(r, ms);
    }),
  ]).finally(() => clearTimeout(t));
}

export async function deliverPush(p: { merchantId?: string; customerCardId?: string; serial?: string; title?: string; body: string; url?: string; source?: string; attempt?: number }): Promise<{ status: PushStatus; result?: WebPushResult }> {
  try {
    if (p.source?.startsWith("push:")) {
      const pm = await db.pushMessage.findUnique({ where: { id: p.source.slice(5) }, select: { status: true, scheduledAt: true } });
      if (pm?.status === "scheduled" && pm.scheduledAt && pm.scheduledAt > new Date()) return { status: "scheduled" };
    }
    const scope = p.merchantId ? { card: { merchantId: p.merchantId } } : {};
    let ccId: string | undefined;
    if (p.customerCardId) ccId = p.merchantId ? (await db.customerCard.findFirst({ where: { id: p.customerCardId, ...scope }, select: { id: true } }))?.id : p.customerCardId;
    else if (p.serial) ccId = (await db.customerCard.findFirst({ where: { code: p.serial, ...scope }, select: { id: true } }))?.id;
    if (!ccId) return { status: "logged" };
    const t = await pushTitleFor(ccId);
    if (!t) return { status: "logged" };
    if (t.cc.status !== "removed" && (p.attempt ?? 1) <= 1) {
      // a scheduler job (attempt given) waits for the wallet update, so the job is not "done" before the message reached
      // the pass (review 2026-12-12), but at most WALLET_WAIT_MS: behind a long queue (a design edit on a card with
      // thousands of passes) one message held every scheduled job for minutes (review 2026-12-19, L8). The update
      // stays queued and finishes on its own. A direct call stays fire-and-forget
      if (p.attempt !== undefined) await waitAtMost(queueWalletSync(ccId, { message: p.body, reason: "push" }), WALLET_WAIT_MS);
      else syncWallets(ccId, { message: p.body, reason: "push" });
    }
    if (t.cc.status === "removed" || !t.cc.pushOptIn) return { status: "no_subscription" };
    const result = await sendWebPush(ccId, { title: p.title || t.title, body: p.body, url: p.url || t.url });
    return { status: result.status === "disabled" ? "failed" : result.status, result };
  } catch (e) {
    console.error("[outbox:push] delivery error", e instanceof Error ? e.message : e);
    return { status: "failed" };
  }
}

/** Replace {placeholders}; unknown ones are left visible (never concatenated with sample text). */
export function fillTemplate(text: string, vars: Record<string, string | number | undefined | null>) {
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null || vars[k] === "" ? m : String(vars[k])));
}

export function missingPlaceholders(text: string, known: string[]) {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !known.includes(k));
}
