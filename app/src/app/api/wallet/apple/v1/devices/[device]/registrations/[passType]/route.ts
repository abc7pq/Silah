import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appleConfig } from "@/lib/wallet/env";
import { voidedDevices } from "@/lib/wallet/webservice";
import { passesUpdatedTag } from "@/lib/wallet/apple";

export const dynamic = "force-dynamic";

/**
 * Wallet asks which of this device's passes changed since `passesUpdatedSince` (the opaque tag we returned last
 * time: the newest walletUpdatedAt in ms, never later than 5 s ago; review 2026-12-21C, WALLETPROTO-5). No auth header on this call (per Apple's protocol); only serials are revealed.
 */
export async function GET(req: Request, ctx: { params: Promise<{ device: string; passType: string }> }) {
  const { device, passType } = await ctx.params;
  const cfg = appleConfig();
  if (!cfg || passType !== cfg.passTypeId) return new NextResponse(null, { status: 404 });
  const since = Number(new URL(req.url).searchParams.get("passesUpdatedSince") || 0) || 0;
  // a card / account deleted between Prisma's include queries comes back as null: not found (review 2026-12-19, L13)
  const regs = (await db.appleDeviceRegistration.findMany({ where: { deviceLibraryId: device, passTypeId: passType }, include: { customerCard: { select: { code: true, walletUpdatedAt: true } } } })).filter((r) => !!r.customerCard);
  // passes of deleted cards this device still holds (round 17C): reported once as updated so the phone fetches the void
  const voided = (await db.voidedPass.findMany({ where: { passTypeId: passType, devices: { contains: JSON.stringify(device) } }, select: { serial: true, voidedAt: true, devices: true } })).filter((v) =>
    voidedDevices(v.devices).some((x) => x.d === device),
  );
  if (!regs.length && !voided.length) return new NextResponse(null, { status: 404 });
  const items = [...regs.map((r) => ({ serial: r.customerCard.code, at: r.customerCard.walletUpdatedAt.getTime() })), ...voided.map((v) => ({ serial: v.serial, at: v.voidedAt.getTime() }))];
  const updated = items.filter((x) => x.at > since);
  if (!updated.length) return new NextResponse(null, { status: 204 });
  const last = Math.max(...updated.map((x) => x.at));
  return NextResponse.json({ serialNumbers: [...new Set(updated.map((x) => x.serial))], lastUpdated: passesUpdatedTag(last) });
}
