import { NextResponse } from "next/server";
import { limitedByIp } from "@/lib/http";
import { findPassVersion, passVersion } from "@/components/customer/server";

const NO_STORE = { "cache-control": "no-store" };

/**
 * GET — the card's change token ({ v }) for the live-refresh poll on /app/{serial}. One indexed query instead of the
 * full RSC re-render (≈9 queries) the page used to run every 8 s; the client calls router.refresh() only when `v` moved.
 * Generous per-address limit: a family on one connection may keep several cards open at the 8-second pace.
 */
export async function GET(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-version", 600, 60_000);
  if (limited) return limited;
  const cc = await findPassVersion((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ v: passVersion(cc) }, { headers: NO_STORE });
}
