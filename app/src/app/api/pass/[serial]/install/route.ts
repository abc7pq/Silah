import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { jsonBody, limitedByIp } from "@/lib/http";
import { findPass } from "@/components/customer/server";
import { parseExtra, patchCardExtra } from "@/lib/wallet/cardExtra";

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
  // only the web card is recorded here: an Apple install is proven by the Wallet registration route and a Google one by
  // Google's signed callback. A body naming a wallet used to create a claim no evidence could ever clear (round 35, M4)
  await jsonBody(req).catch(() => null);
  // the durable web mark (round 40, W1): kept whatever the one-word summary says later, so a web card that is saved to
  // Google Wallet and then deleted there is still known as a web card (walletState reads it)
  if (!parseExtra(cc.extra).webAt)
    await patchCardExtra(cc.id, (extra) => {
      if (!extra.webAt) extra.webAt = new Date().toISOString();
    }).catch(() => null);
  if (cc.installedVia) return NextResponse.json({ ok: true, installedVia: cc.installedVia, installedAt: cc.installedAt });
  const u = await db.customerCard.update({ where: { id: cc.id }, data: { installedVia: "pwa", installedAt: new Date() } });
  return NextResponse.json({ ok: true, installedVia: u.installedVia, installedAt: u.installedAt });
}
