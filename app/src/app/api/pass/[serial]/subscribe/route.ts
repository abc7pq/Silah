import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logSend } from "@/lib/outbox";
import { configFromRow } from "@/lib/cardModel";
import { isPushServiceEndpoint, jsonBody, limitedByIp, limitedByKey } from "@/lib/http";
import { findPass } from "@/components/customer/server";
import { patchCardExtra } from "@/lib/wallet/cardExtra";

type Body = { subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }; permission?: string };

/** Devices one card keeps subscribed (a phone, a laptop, a tablet…); the oldest is dropped beyond that. */
const MAX_SUBS_PER_CARD = 5;
/** Web Push keys are base64url: p256dh is 87 characters, auth 22; anything far longer is not a browser's subscription. */
const KEY_RE = /^[A-Za-z0-9_-]{16,200}$/;

/**
 * POST — store this device's Web Push subscription for the card (from /app/{serial}/push or the «تفعيل الإشعارات» bar),
 * set pushOptIn = true and send the welcome notification (real Web Push).
 *
 * The endpoint must belong to a browser push service (isPushServiceEndpoint): the server POSTs to it, so an arbitrary
 * https URL would turn whoever holds a serial into a blind request from our server to any host.
 */
export async function POST(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-subscribe", 30, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  if (cc.status === "removed") return NextResponse.json({ error: "أُزيلت هذه البطاقة" }, { status: 409 });
  const perCard = limitedByKey(`pass-subscribe:${cc.id}`, 20, 60 * 60e3);
  if (perCard) return perCard;
  const b = (await jsonBody(req)) as Body;
  const endpoint = String(b.subscription?.endpoint ?? "");
  const p256dh = String(b.subscription?.keys?.p256dh ?? "");
  const auth = String(b.subscription?.keys?.auth ?? "");
  if (endpoint.length > 1000 || !isPushServiceEndpoint(endpoint) || !KEY_RE.test(p256dh) || !KEY_RE.test(auth))
    return NextResponse.json({ error: "اشتراك الإشعارات غير صالح" }, { status: 400 });
  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 300);
  // one endpoint = one browser, but a browser may hold cards of several merchants: the row is per (card, endpoint), so
  // opting in on merchant B's card no longer steals merchant A's subscription (A stayed pushOptIn with no device)
  const sub = await db.pushSubscription.upsert({
    where: { customerCardId_endpoint: { customerCardId: cc.id, endpoint } },
    create: { customerCardId: cc.id, endpoint, p256dh, auth, userAgent },
    update: { p256dh, auth, userAgent, failures: 0 },
  });
  // keep the newest MAX_SUBS_PER_CARD devices: a push to this card stays a handful of requests, never hundreds
  const extraSubs = await db.pushSubscription.findMany({ where: { customerCardId: cc.id }, orderBy: { createdAt: "desc" }, skip: MAX_SUBS_PER_CARD, select: { id: true } });
  if (extraSubs.length) await db.pushSubscription.deleteMany({ where: { id: { in: extraSubs.map((s) => s.id) } } });
  // guarded read-modify-write of `extra` (re-read on a version conflict): writing the copy read at the top of this
  // request would erase keys a scan (its undo info) or the Google callback wrote in the meantime
  await patchCardExtra(cc.id, (extra) => {
    extra.pushPermission = "granted";
    extra.pushUpdatedAt = new Date().toISOString();
    return { pushOptIn: true };
  });
  let welcome = "";
  if (!cc.pushOptIn) {
    const cfg = configFromRow(cc.card);
    const row = await logSend({
      merchantId: cc.card.merchantId,
      channel: "push",
      to: cc.code,
      subject: cfg.info.companyName || cc.card.name,
      body: `تم تفعيل الإشعارات على «${cc.card.name}». ستصلك هنا تحديثات رصيدك وعروضنا.`,
      source: "push-opt-in",
      customerCardId: cc.id,
    });
    welcome = row.status;
  }
  return NextResponse.json({ ok: true, pushOptIn: true, subscriptionId: sub.id, welcome });
}

/** DELETE — this device stops receiving notifications for the card ({ endpoint }); opt-out when no device is left. */
export async function DELETE(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-subscribe", 30, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const b = (await jsonBody(req)) as { endpoint?: string };
  const endpoint = b.endpoint ? String(b.endpoint).slice(0, 1000) : "";
  const del = await db.pushSubscription.deleteMany({ where: { customerCardId: cc.id, ...(endpoint ? { endpoint } : {}) } });
  const left = await db.pushSubscription.count({ where: { customerCardId: cc.id } });
  if (!left) await db.customerCard.update({ where: { id: cc.id }, data: { pushOptIn: false } });
  // keep = this browser endpoint is linked to another card → the browser must stay subscribed
  const keep = endpoint ? (await db.pushSubscription.count({ where: { endpoint } })) > 0 : false;
  return NextResponse.json({ ok: true, removed: del.count, keep, pushOptIn: left > 0 });
}
