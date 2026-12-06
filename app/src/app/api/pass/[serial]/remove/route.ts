import { emit } from "@/lib/events";
import { walletSync } from "@/lib/wallet/sync";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { limitedByIp } from "@/lib/http";
import { findPass } from "@/components/customer/server";

/** Customer removes the card from their phone: soft remove (status = removed), push subscriptions deleted. Re-joining with the same phone restores it. */
export async function POST(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  // every call pushes the voided pass to the wallets (APNs + Google): keep it to a human pace per address
  const limited = limitedByIp(req, "pass-remove", 10, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  if (cc.status === "removed") return NextResponse.json({ ok: true, status: "removed" });
  await db.pushSubscription.deleteMany({ where: { customerCardId: cc.id } });
  await db.customerCard.update({ where: { id: cc.id }, data: { status: "removed", pushOptIn: false } });
  // push the voided pass to the phones first, then forget the devices (deleting them first meant the iPhone was never
  // told and kept a live-looking pass)
  await walletSync(cc.id, { reason: "removed" }).catch(() => null);
  await db.appleDeviceRegistration.deleteMany({ where: { customerCardId: cc.id } }).catch(() => null);
  emit(cc.card.merchantId, "card_deleted", { customerId: cc.customerId, cardId: cc.cardId });
  return NextResponse.json({ ok: true, status: "removed" });
}
