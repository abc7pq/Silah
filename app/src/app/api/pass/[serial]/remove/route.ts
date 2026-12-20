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
  await db.customerCard.update({ where: { id: cc.id }, data: { status: "removed", pushOptIn: false, version: { increment: 1 } } });
  // push the voided pass to the phones. The Apple registrations are kept (round 35, M5): Wallet unregisters the device
  // itself when the customer deletes the voided pass, and a registration that stays lets a restore from the same phone
  // reach the pass again (deleting them here meant the restored card never updated in Wallet and the cancellation
  // could not reach a phone whose push was missed)
  await walletSync(cc.id, { reason: "removed" }).catch(() => null);
  return NextResponse.json({ ok: true, status: "removed" });
}
