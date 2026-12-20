import { NextResponse } from "next/server";
import { normalizeSerial } from "@/lib/ids";
import { origin } from "@/lib/origin";
import { appleConfig } from "@/lib/wallet/env";
import { buildPkpass, loadPassRow } from "@/lib/wallet/apple";
import { safeDecode, walletLog } from "@/lib/wallet/webservice";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { guardSerial } from "@/lib/serialGuard";

export const dynamic = "force-dynamic";

const WALLET_FAIL = "تعذّر تجهيز البطاقة لـ Apple Wallet الآن. بطاقتك تعمل من صفحتها، ويمكنك المحاولة لاحقًا.";

/**
 * GET /api/pass/{serial}/apple → the signed .pkpass. Safari on iPhone opens it in the "Add to Apple Wallet" sheet;
 * elsewhere it downloads. The serial is the card's bearer key (same as the card page itself).
 */
export async function GET(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  if (!appleConfig()) return NextResponse.json({ error: "Apple Wallet غير مفعّل على هذه المنصة بعد" }, { status: 404 });
  // each build renders nine PNGs and signs: 30 per minute per address is plenty for people, not for a loop
  const rl = hitIp(req, "pass-apple", 30, 60_000);
  if (!rl.ok) return NextResponse.json(tooMany(rl.retryAfterSec).body, tooMany(rl.retryAfterSec).init);
  const serial = normalizeSerial(safeDecode((await ctx.params).serial));
  const r = await guardSerial(() => loadPassRow(serial));
  if (!r) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  if (r.cc.status === "removed") return NextResponse.json({ error: "أُزيلت هذه البطاقة" }, { status: 410 });
  try {
    const { buffer, lastModified } = await buildPkpass(r.cc, r.locations, await origin());
    await walletLog(r.cc.id, "apple", "build", true, 200, "download");
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/vnd.apple.pkpass",
        "content-disposition": `attachment; filename="${r.cc.card.slug}-${serial}.pkpass"`,
        "last-modified": lastModified.toUTCString(),
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await walletLog(r.cc.id, "apple", "build", false, 500, msg);
    // the customer never sees a raw error: back to the card with a short Arabic note (the detail stays in the log)
    if (new URL(req.url).searchParams.get("json")) return NextResponse.json({ error: WALLET_FAIL }, { status: 503 });
    // the public origin, never req.url (behind the proxy it is the listen address; QA 2026-12-20 SIL-05)
    return NextResponse.redirect(new URL(`/app/${encodeURIComponent(serial)}?wallet_error=apple`, await origin()), 303);
  }
}
