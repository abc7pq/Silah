import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeSerial } from "@/lib/ids";
import { jsonBody, limitedByIp, limitedByKey } from "@/lib/http";
import { walletLog } from "@/lib/wallet/webservice";

export const dynamic = "force-dynamic";

/**
 * Wallet reports problems with our passes / web service here, e.g.
 * "Get pass task (pass type pass.sa.silah.loyalty, serial number 123456-789-012; ...) encountered error: ...".
 * Messages that name a serial are kept in the operations log of that card (visible on the dashboard); the rest goes
 * to the server console. This is the only feedback a real iPhone gives when a pass fails to install or update.
 * Unauthenticated by design (Apple sends no token here), so it is paced per address and per card: a flood cannot
 * fill a card's log or the table.
 */
export async function POST(req: Request) {
  const limited = limitedByIp(req, "apple-log", 30, 60_000);
  if (limited) return limited;
  const b = (await jsonBody(req)) as { logs?: unknown };
  const logs = Array.isArray(b.logs) ? b.logs.map(String).slice(0, 20) : [];
  for (const l of logs) {
    const msg = l.slice(0, 500);
    // the serial is the card's bearer key: the journal gets its last three digits only (review 2026-12-21, OPS-9); the
    // full message is kept per card in WalletSyncLog below
    console.warn("[wallet:apple:log]", msg.replace(/\d{6}-?\d{3}-?\d{3}/g, (s) => `…${s.slice(-3)}`));
    const m = /serial number[\s:]+([0-9]{6}-?[0-9]{3}-?[0-9]{3})/i.exec(msg);
    if (!m) continue;
    const cc = await db.customerCard.findUnique({ where: { code: normalizeSerial(m[1]) }, select: { id: true } });
    if (!cc || limitedByKey(`apple-log:${cc.id}`, 50, 60 * 60e3)) continue;
    await walletLog(cc.id, "apple", "device-log", false, 0, msg);
  }
  return new NextResponse(null, { status: 200 });
}
