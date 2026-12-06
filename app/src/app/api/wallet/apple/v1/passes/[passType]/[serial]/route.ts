import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { origin } from "@/lib/origin";
import { buildPkpass } from "@/lib/wallet/apple";
import { passLocationRows } from "@/lib/wallet/locations";
import { authorizedPass, notModifiedSince, walletLog } from "@/lib/wallet/webservice";

export const dynamic = "force-dynamic";

/** Wallet fetches the latest version of a pass (after our push, or on its own schedule). 304 when unchanged. */
export async function GET(req: Request, ctx: { params: Promise<{ passType: string; serial: string }> }) {
  const { passType, serial } = await ctx.params;
  const auth = await authorizedPass(req, passType, serial);
  if (!auth) return new NextResponse(null, { status: 401 });
  if (notModifiedSince(auth.walletUpdatedAt, req.headers.get("if-modified-since"))) return new NextResponse(null, { status: 304 });
  const cc = await db.customerCard.findUnique({ where: { id: auth.id }, include: { card: { include: { merchant: true } }, customer: true } });
  if (!cc) return new NextResponse(null, { status: 404 });
  const locations = await passLocationRows(cc.card.merchantId);
  try {
    const { buffer, lastModified } = await buildPkpass(cc, locations, await origin());
    await walletLog(cc.id, "apple", "build", true, 200, "web service");
    return new Response(new Uint8Array(buffer), { status: 200, headers: { "content-type": "application/vnd.apple.pkpass", "last-modified": lastModified.toUTCString(), "cache-control": "private, no-store" } });
  } catch (e) {
    // the detail (certificate, key, image errors) stays in the operations log and the server console, not on the wire
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[wallet:apple:build]", serial, msg);
    await walletLog(cc.id, "apple", "build", false, 500, msg);
    return NextResponse.json({ error: "pass build failed" }, { status: 500 });
  }
}
