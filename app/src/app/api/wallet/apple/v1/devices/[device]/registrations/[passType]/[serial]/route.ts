import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { jsonBody } from "@/lib/http";
import { isUniqueViolation } from "@/lib/scanner";
import { authorizedPass, voidedDevices, voidedPassFor, walletLog } from "@/lib/wallet/webservice";
import { reconcileInstalledVia } from "@/lib/wallet/state";
import { patchCardExtra } from "@/lib/wallet/cardExtra";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ device: string; passType: string; serial: string }> };

/** Apple's deviceLibraryIdentifier and APNs pushToken are opaque hex-like strings. Both are stored and the token is
 *  put on the wire to APNs, so anything else (length, spaces, control characters) is refused with 400. */
const DEVICE_RE = /^[A-Za-z0-9._-]{1,128}$/;
const PUSH_TOKEN_RE = /^[A-Za-z0-9._:-]{1,256}$/;

/** Wallet added the pass on this iPhone: remember the device + push token so later changes can be pushed. */
export async function POST(req: Request, ctx: Ctx) {
  const { device, passType, serial } = await ctx.params;
  if (!DEVICE_RE.test(device)) return new NextResponse(null, { status: 400 });
  const cc = await authorizedPass(req, passType, serial);
  if (!cc) return new NextResponse(null, { status: 401 });
  const body = (await jsonBody(req)) as { pushToken?: string };
  const pushToken = String(body.pushToken ?? "").trim();
  if (!PUSH_TOKEN_RE.test(pushToken)) return new NextResponse(null, { status: 400 });
  const key = { deviceLibraryId_customerCardId: { deviceLibraryId: device, customerCardId: cc.id } };
  const existing = await db.appleDeviceRegistration.findUnique({ where: key });
  if (existing) {
    if (existing.pushToken !== pushToken) await db.appleDeviceRegistration.update({ where: key, data: { pushToken } });
    return new NextResponse(null, { status: 200 });
  }
  try {
    await db.appleDeviceRegistration.create({ data: { deviceLibraryId: device, pushToken, passTypeId: passType, customerCardId: cc.id } });
  } catch (e) {
    // the same device registered a moment ago in a parallel request: already registered (200), not a 500 that Wallet
    // keeps retrying (review 2026-12-19, L16)
    if (isUniqueViolation(e)) return new NextResponse(null, { status: 200 });
    throw e;
  }
  // the first registration is the proof that the pass is in Apple Wallet. A card the customer removed stays removed: a
  // pass coming back on another device (iCloud sync, an iPad) is not the customer asking for it again; they restore it
  // themselves from the phone that held it (review 2026-12-19, M6; Google keeps "removed" the same way)
  if (cc.installedVia !== "apple") {
    // a card saved to Google Wallet before round 35 has only the word «google» as evidence: keep it as the confirmation
    // key before «apple» takes the word, so the Google pass stays synced and counted (lib/wallet/state.ts, L9)
    if (cc.installedVia === "google") {
      await patchCardExtra(cc.id, (extra) => {
        if (!extra.googleConfirmedAt) extra.googleConfirmedAt = (cc.installedAt ?? new Date()).toISOString();
      }).catch(() => null);
    }
    await db.customerCard.update({ where: { id: cc.id }, data: { installedVia: "apple", installedAt: cc.installedAt ?? new Date(), status: cc.status === "removed" ? "removed" : "active" } });
  }
  await walletLog(cc.id, "apple", "register", true, 201, `device ${device.slice(0, 8)}…`);
  return new NextResponse(null, { status: 201 });
}

/** The pass was deleted from Wallet on this iPhone. */
export async function DELETE(req: Request, ctx: Ctx) {
  const { device, passType, serial } = await ctx.params;
  if (!DEVICE_RE.test(device)) return new NextResponse(null, { status: 400 });
  const cc = await authorizedPass(req, passType, serial);
  if (!cc) {
    // the pass of a deleted card was removed from this iPhone: forget the device on the voided pass (round 17C)
    const v = await voidedPassFor(req, passType, serial);
    if (!v) return new NextResponse(null, { status: 401 });
    const left = voidedDevices(v.devices).filter((x) => x.d !== device);
    if (left.length) await db.voidedPass.update({ where: { serial: v.serial }, data: { devices: JSON.stringify(left) } });
    else await db.voidedPass.delete({ where: { serial: v.serial } }).catch(() => null);
    return new NextResponse(null, { status: 200 });
  }
  const d = await db.appleDeviceRegistration.deleteMany({ where: { deviceLibraryId: device, customerCardId: cc.id } });
  // the pass left the last iPhone: the card page must offer «أضف إلى Apple Wallet» again and the notification bar
  // comes back; a Google save that still exists keeps the card «في Google Wallet» (round 35, M4)
  const via = await reconcileInstalledVia(cc.id);
  await walletLog(cc.id, "apple", "unregister", true, 200, `device ${device.slice(0, 8)}… (${d.count}) via=${via ?? "-"}`);
  return new NextResponse(null, { status: 200 });
}
