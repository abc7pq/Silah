// Real Web Push (VAPID) delivery. Server-only (Node runtime). Keys come from .env.local.
// Only subscriptions created by our own /join → /app opt-in flow (POST /api/pass/{serial}/subscribe) exist,
// so only those devices can ever be targeted.
import * as webpush from "web-push";
import { db } from "./db";
import { configFromRow } from "./cardModel";

export type PushPayload = { title: string; body: string; url?: string; tag?: string };
export type WebPushResult = {
  status: "sent" | "no_subscription" | "failed" | "disabled";
  total: number;
  sent: number;
  failed: number;
  removed: number;
  codes: number[];
  error?: string;
};

type Recent = { at: string; customerCardId: string; endpointHost: string; statusCode: number; error?: string };
const G = globalThis as unknown as { __silahWebPushRecent?: Recent[] };

/** Last 50 push-service responses (process-wide), for the scheduler status endpoint and tests. */
export function recentWebPush(): Recent[] {
  return G.__silahWebPushRecent ?? [];
}
function remember(r: Recent) {
  const list = (G.__silahWebPushRecent ??= []);
  list.unshift(r);
  if (list.length > 50) list.length = 50;
}

export function vapidReady() {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** VAPID details passed with every request (no module-level setVapidDetails: Next bundles this module once per route
 *  group, so shared global state would leave some copies unconfigured). */
function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY || "";
  if (!publicKey || !privateKey) return null;
  return { subject: process.env.VAPID_SUBJECT || "mailto:dev@silah.local", publicKey, privateKey };
}

const hostOf = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return "?";
  }
};

/**
 * Send a notification to every subscribed device of one customer card.
 * 404/410 (and 401/403) → the device is gone: its rows are deleted for every card. Other errors → failures++ (per row).
 */
/** Consecutive failed sends (any error but 404/410/401/403, which drop the device at once) after which a device is forgotten. */
const MAX_FAILURES = 5;

export async function sendWebPush(customerCardId: string, p: PushPayload): Promise<WebPushResult> {
  const subs = await db.pushSubscription.findMany({ where: { customerCardId } });
  const res: WebPushResult = { status: "no_subscription", total: subs.length, sent: 0, failed: 0, removed: 0, codes: [] };
  if (!subs.length) return res;
  const vapidDetails = vapid();
  if (!vapidDetails) return { ...res, status: "disabled", error: "مفاتيح VAPID غير مضبوطة" };
  const payload = JSON.stringify({ title: p.title, body: p.body, url: p.url || "/", icon: "/icon.svg", tag: p.tag });
  // a browser endpoint may be linked to cards of several merchants (one row per card): when the push service says the
  // device is gone, it is gone for all of them, so their rows go too and every card left without a device opts out
  const goneEndpoints: string[] = [];
  for (const s of subs) {
    try {
      const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, timeout: 10_000, urgency: "normal", vapidDetails });
      res.sent++;
      res.codes.push(r.statusCode);
      remember({ at: new Date().toISOString(), customerCardId, endpointHost: hostOf(s.endpoint), statusCode: r.statusCode });
      console.log(`[webpush] ${r.statusCode} → ${hostOf(s.endpoint)} (card ${customerCardId})`);
      await db.pushSubscription.update({ where: { id: s.id }, data: { lastOkAt: new Date(), failures: 0 } });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode ?? 0;
      const msg = e instanceof Error ? e.message : String(e);
      res.codes.push(code);
      remember({ at: new Date().toISOString(), customerCardId, endpointHost: hostOf(s.endpoint), statusCode: code, error: msg.slice(0, 200) });
      console.warn(`[webpush] ${code || "ERR"} → ${hostOf(s.endpoint)}: ${msg.slice(0, 160)}`);
      // gone (404/410) or failing for the MAX_FAILURES-th time in a row: forget the device, so the card shows
      // «تفعيل الإشعارات» again instead of retrying a dead endpoint on every push forever.
      // 401/403 are NOT "gone": they say the SENDER's VAPID key does not match the one the device subscribed with. A
      // second server with other keys (a developer PC pointed at this database) would otherwise wipe every real
      // subscription with one send. They count as ordinary failures, so a real key change still clears them after
      // MAX_FAILURES pushes.
      if (code === 404 || code === 410) {
        res.removed++;
        goneEndpoints.push(s.endpoint);
      } else if (s.failures + 1 >= MAX_FAILURES) {
        // the failure count is per row (per card): only this card forgets the device
        res.removed++;
        await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => null);
      } else {
        res.failed++;
        res.error = msg.slice(0, 200);
        await db.pushSubscription.update({ where: { id: s.id }, data: { failures: { increment: 1 } } }).catch(() => null);
      }
    }
  }
  res.status = res.sent > 0 ? "sent" : res.removed === res.total ? "no_subscription" : "failed";
  if (res.removed) {
    // gone devices: every card that held one of these endpoints is affected, not only the card pushed to
    const affected = new Set([customerCardId]);
    if (goneEndpoints.length) {
      const rows = await db.pushSubscription.findMany({ where: { endpoint: { in: goneEndpoints } }, select: { customerCardId: true } }).catch(() => []);
      rows.forEach((r) => affected.add(r.customerCardId));
      await db.pushSubscription.deleteMany({ where: { endpoint: { in: goneEndpoints } } }).catch(() => null);
    }
    // a card with no device left is no longer opted in (the app shows «تفعيل الإشعارات» again) — one query for all
    await db.customerCard.updateMany({ where: { id: { in: [...affected] }, pushOptIn: true, subscriptions: { none: {} } }, data: { pushOptIn: false } }).catch(() => null);
  }
  return res;
}

/** Notification title for a customer card = the brand shown on the card. */
export async function pushTitleFor(customerCardId: string) {
  const cc = await db.customerCard.findUnique({ where: { id: customerCardId }, include: { card: { include: { merchant: true } } } });
  if (!cc) return null;
  let brand = "";
  try {
    brand = configFromRow(cc.card).info.companyName;
  } catch {}
  return { cc, title: brand || cc.card.merchant.companyName || cc.card.name, url: `/app/${cc.code}` };
}
