import { emit } from "@/lib/events";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { jsonBody, limitedByIp } from "@/lib/http";
import { findPass } from "@/components/customer/server";

/**
 * Record that the customer installed the card (PWA standalone launch or confirmed install). First install wins.
 * A removed card is not restored here: that only happens through the join flow (same device or the SMS link), which
 * also re-syncs the wallet passes.
 */
export async function POST(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-install", 30, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  if (cc.status === "removed") return NextResponse.json({ error: "أُزيلت هذه البطاقة" }, { status: 409 });
  const b = (await jsonBody(req)) as { via?: string };
  const via = b.via === "apple" || b.via === "google" ? b.via : "pwa";
  if (cc.installedVia) return NextResponse.json({ ok: true, installedVia: cc.installedVia, installedAt: cc.installedAt });
  const u = await db.customerCard.update({ where: { id: cc.id }, data: { installedVia: via, installedAt: new Date() } });
  emit(cc.card.merchantId, "card_installed", { customerId: cc.customerId, cardId: cc.cardId });
  return NextResponse.json({ ok: true, installedVia: u.installedVia, installedAt: u.installedAt });
}
