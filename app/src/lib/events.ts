import "server-only";
import { fireTrigger } from "./automations";

/**
 * Fire automation triggers from product events (issue, install, scan, feedback, remove).
 * Never blocks or fails the caller: errors are logged only. Flows run until their first Wait step, then the scheduler
 * (src/lib/scheduler.ts) resumes them. Push sends are delivered via Web Push; email/SMS/HTTP/Meta are log-only (OutboxLog).
 */
export function emit(merchantId: string, type: string, ctx: { customerId: string; cardId?: string; origin?: string }) {
  fireTrigger(merchantId, type, ctx).catch((e) => console.error(`[automation:${type}]`, e?.message ?? e));
}
