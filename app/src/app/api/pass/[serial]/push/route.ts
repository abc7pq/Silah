import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { jsonBody, limitedByIp } from "@/lib/http";
import { findPass } from "@/components/customer/server";
import { patchCardExtra } from "@/lib/wallet/cardExtra";

/**
 * Record the customer's push choice when no subscription can be created: declined («لا شكرًا»), browser permission
 * denied, or push unsupported. Real opt-in goes through POST /api/pass/{serial}/subscribe (Web Push subscription).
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
  await db.pushSubscription.deleteMany({ where: { customerCardId: cc.id } });
  // guarded read-modify-write of `extra` (re-read on a version conflict): writing the copy read at the top of this
  // request would erase keys a scan (its undo info) or the Google callback wrote in the meantime
  await patchCardExtra(cc.id, (extra) => {
    extra.pushPermission = permission;
    extra.pushUpdatedAt = new Date().toISOString();
    return { pushOptIn: false };
  });
  return NextResponse.json({ ok: true, pushOptIn: false, permission });
}
