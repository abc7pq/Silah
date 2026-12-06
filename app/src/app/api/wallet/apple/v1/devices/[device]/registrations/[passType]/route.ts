import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appleConfig } from "@/lib/wallet/env";

export const dynamic = "force-dynamic";

/**
 * Wallet asks which of this device's passes changed since `passesUpdatedSince` (the opaque tag we returned last
 * time: the newest walletUpdatedAt in ms). No auth header on this call (per Apple's protocol); only serials are revealed.
 */
export async function GET(req: Request, ctx: { params: Promise<{ device: string; passType: string }> }) {
  const { device, passType } = await ctx.params;
  const cfg = appleConfig();
  if (!cfg || passType !== cfg.passTypeId) return new NextResponse(null, { status: 404 });
  const since = Number(new URL(req.url).searchParams.get("passesUpdatedSince") || 0) || 0;
  const regs = await db.appleDeviceRegistration.findMany({ where: { deviceLibraryId: device, passTypeId: passType }, include: { customerCard: { select: { code: true, walletUpdatedAt: true } } } });
  if (!regs.length) return new NextResponse(null, { status: 404 });
  const updated = regs.filter((r) => r.customerCard.walletUpdatedAt.getTime() > since);
  if (!updated.length) return new NextResponse(null, { status: 204 });
  const last = Math.max(...updated.map((r) => r.customerCard.walletUpdatedAt.getTime()));
  return NextResponse.json({ serialNumbers: [...new Set(updated.map((r) => r.customerCard.code))], lastUpdated: String(last) });
}
