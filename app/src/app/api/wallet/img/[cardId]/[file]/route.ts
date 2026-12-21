import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeSerial } from "@/lib/ids";
import { guardSerial } from "@/lib/serialGuard";
import { configFromRow, offerText, passView, type CardState } from "@/lib/cardModel";
import { loadStampLife } from "@/components/customer/server";
import { renderIcon, renderStrip } from "@/lib/wallet/images";
import { limitedByIp } from "@/lib/http";
import { verifyHeroSig } from "@/lib/wallet/google";

export const dynamic = "force-dynamic";

/** Strip widths that are rendered (Google asks for 1032; the others are preview sizes): `?w=` snaps to the nearest one, so the render cache is hit instead of a fresh sharp render per odd width. */
const STRIP_WIDTHS = [375, 750, 1032, 1536, 2064];

/**
 * Public PNGs for Google Wallet (which only loads images from https URLs) and for previews:
 *   logo.png            square program logo (660)
 *   icon.png            square icon (512)
 *   strip.png?cc=&v=&sig=  Google's hero: the strip with that customer card's live grid (1032×336), signed by
 *                          heroImageUrl(); a valid signature skips the per-address limit and the serial guard
 *   strip.png?serial=   the same by serial (previews, hero URLs written before round 41): limited and guarded
 *   strip.png           an empty grid (the builder preview)
 * A customer card that does not exist (or belongs to another card) answers 404, never an empty grid with 200 that
 * Google would cache as the customer's pass (review 2026-12-21C, WALLETPROTO-3).
 * Card ids are cuids and the same images are already public on the join page, so no auth is needed.
 */
export async function GET(req: Request, ctx: { params: Promise<{ cardId: string; file: string }> }) {
  const { cardId, file } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  const ccId = sp.get("cc");
  // a hero URL we signed (Google's fetcher, any number of passes at once): no per-address limit, no serial guard
  const signed = file === "strip.png" && !!ccId && verifyHeroSig(cardId, ccId, sp.get("v") ?? "", sp.get("sig") ?? "");
  if (ccId && !signed) return new NextResponse(null, { status: 404 });
  // every miss is a sharp render: a human pace per address. A signed URL skips the serial guard and gets a ceiling
  // wide enough for Google's fetcher, but never none: a signed URL is not a secret (review R41-SEC-1)
  {
    const limited = signed ? limitedByIp(req, "pass-img-signed", 600, 60_000) : limitedByIp(req, "pass-img", 120, 60_000);
    if (limited) return limited;
  }
  const card = await db.card.findUnique({ where: { id: cardId }, include: { merchant: true } });
  if (!card) return new NextResponse(null, { status: 404 });
  const cfg = configFromRow(card);
  const brand = cfg.info.companyName || card.merchant.companyName || card.name;
  let png: Buffer;
  if (file === "logo.png") png = await renderIcon(cfg, brand, 660);
  else if (file === "icon.png") png = await renderIcon(cfg, brand, 512);
  else if (file === "strip.png") {
    const serial = sp.get("serial");
    let state: CardState | undefined;
    const lookupId = signed ? ccId : null;
    if (lookupId || serial) {
      // the serial is the card's bearer key: a serial that exists nowhere counts as a guess for this address like every
      // other public serial lookup (review 2026-12-19B, L8). A serial of another card is not counted
      const cc = lookupId
        ? await db.customerCard.findUnique({ where: { id: lookupId } })
        : await guardSerial(() => db.customerCard.findUnique({ where: { code: normalizeSerial(serial ?? "") } }));
      // gone, blocked or of another card: 404, never an empty grid served as this customer's strip (WALLETPROTO-3)
      if (!cc || cc.cardId !== card.id) return new NextResponse(null, { status: 404 });
      state = { ...cc, stampLife: await loadStampLife(cc, cfg) };
    }
    const v = passView(cfg, state);
    const want = Math.min(2064, Math.max(375, Number(sp.get("w")) || 1032));
    const w = STRIP_WIDTHS.reduce((best, x) => (Math.abs(x - want) < Math.abs(best - want) ? x : best), 1032);
    const h = Math.round((w * 336) / 1032);
    png = await renderStrip(cfg, v.grid ? { total: v.grid.total, filled: v.grid.filled, kind: v.grid.kind ?? "stamps" } : null, offerText(cfg), w, h);
  } else return new NextResponse(null, { status: 404 });
  // Google re-fetches on a new ?v=, browsers and proxies revalidate: an unchanged image costs no bytes
  const etag = `"${createHash("sha1").update(png).digest("base64url")}"`;
  const headers = { "content-type": "image/png", "cache-control": "public, max-age=600", etag };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(png), { status: 200, headers });
}
