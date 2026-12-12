import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { jsonBody, limitedByIp } from "@/lib/http";
import { findPass } from "@/components/customer/server";
import { patchCardExtra } from "@/lib/wallet/cardExtra";

/**
 * Record this browser's push answer when no subscription can be created: browser permission denied or not given, push
 * unsupported, or an error. Other devices' subscriptions are kept. Real opt-in goes through POST /api/pass/{serial}/subscribe (Web Push subscription).
 * Body: { optIn: false, permission: "denied" | "default" | "unsupported" | "declined" | ... }
 */
export async function POST(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-push", 30, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const b = (await jsonBody(req)) as { optIn?: boolean; permission?: string };
  const permission = String(b.permission ?? "declined").replace(/[^a-z_-]/gi, "").slice(0, 20) || "declined";
  if (b.optIn === true) {
    // opting in requires a real device subscription
    const subs = await db.pushSubscription.count({ where: { customerCardId: cc.id } });
    if (!subs) return NextResponse.json({ error: "فعّل الإشعارات من المتصفح أولا", pushOptIn: cc.pushOptIn }, { status: 409 });
    await db.customerCard.update({ where: { id: cc.id }, data: { pushOptIn: true } });
    return NextResponse.json({ ok: true, pushOptIn: true });
  }
  // Records this browser's answer only. It used to delete every subscription of the card, so a failed «تفعيل» on a
  // second, unsupported browser silently unsubscribed the customer's working phone (review 2026-12-12). Turning
  // notifications off on purpose goes through DELETE /api/pass/{serial}/subscribe for that device's endpoint.
  const subs = await db.pushSubscription.count({ where: { customerCardId: cc.id } });
  // guarded read-modify-write of `extra` (re-read on a version conflict): writing the copy read at the top of this
  // request would erase keys a scan (its undo info) or the Google callback wrote in the meantime
  await patchCardExtra(cc.id, (extra) => {
    extra.pushPermission = permission;
    extra.pushUpdatedAt = new Date().toISOString();
    return subs ? {} : { pushOptIn: false };
  });
  return NextResponse.json({ ok: true, pushOptIn: subs > 0, permission });
}
