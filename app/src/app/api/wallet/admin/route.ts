import { NextResponse } from "next/server";
import { currentMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonBody, limitedByKey } from "@/lib/http";
import { normalizeSerial } from "@/lib/ids";
import { origin } from "@/lib/origin";
import { walletSync } from "@/lib/wallet/sync";
import { isWalletAdmin, redactPreflight, walletPreflight } from "@/lib/wallet/preflight";

export const dynamic = "force-dynamic";

/**
 * POST (merchant session)
 *   { op: "preflight", live?: boolean }  → the credentials readiness checklist (live: also APNs / Google API / origin).
 *                                          Live runs open connections to Apple and Google: 3 per merchant per 10 minutes.
 *                                          The details (certificate facts, issuer id, service-account e-mail, missing
 *                                          env var names) are for the accounts in WALLET_ADMIN_EMAILS; others get states.
 *   { serial, message? }                  → run a wallet sync for one of the merchant's customer cards and report
 */
export async function POST(req: Request) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = (await jsonBody(req)) as { op?: string; live?: boolean; serial?: string; message?: string };
  if (b.op === "preflight") {
    const live = b.live === true;
    if (live) {
      const limited = limitedByKey(`wallet-preflight:${m.id}`, 3, 10 * 60e3);
      if (limited) return limited;
    }
    // the origin probe uses NEXT_PUBLIC_APP_URL only (inside walletPreflight), never this request's Host
    const p = await walletPreflight({ live, timeoutMs: 8000 });
    return NextResponse.json(isWalletAdmin(m.email) ? p : redactPreflight(p));
  }
  const cc = await db.customerCard.findFirst({ where: { code: normalizeSerial(String(b.serial ?? "")), card: { merchantId: m.id } }, select: { id: true, code: true, installedVia: true, _count: { select: { appleDevices: true } } } });
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const report = await walletSync(cc.id, { reason: "manual", message: typeof b.message === "string" && b.message.trim() ? b.message.trim() : undefined, origin: await origin() });
  return NextResponse.json({ ok: true, serial: cc.code, installedVia: cc.installedVia, appleDevices: cc._count.appleDevices, report });
}
