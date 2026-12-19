import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeSerial } from "@/lib/ids";
import { guardSerial } from "@/lib/serialGuard";
import { configFromRow, offerText, passView, type CardState } from "@/lib/cardModel";
import { loadStampLife } from "@/components/customer/server";
import { renderIcon, renderStrip } from "@/lib/wallet/images";
import { limitedByIp } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Strip widths that are rendered (Google asks for 1032; the others are preview sizes): `?w=` snaps to the nearest one, so the render cache is hit instead of a fresh sharp render per odd width. */
const STRIP_WIDTHS = [375, 750, 1032, 1536, 2064];

/**
 * Public PNGs for Google Wallet (which only loads images from https URLs) and for previews:
 *   logo.png            square program logo (660)
 *   icon.png            square icon (512)
 *   strip.png?serial=   the strip with that customer's live stamp grid (1032×336); without serial: an empty grid
 * Card ids are cuids and the same images are already public on the join page, so no auth is needed.
 */
export async function GET(req: Request, ctx: { params: Promise<{ cardId: string; file: string }> }) {
  // every miss is a sharp render: a human pace per address (Google fetches once per image version)
  const limited = limitedByIp(req, "pass-img", 120, 60_000);
  if (limited) return limited;
  const { cardId, file } = await ctx.params;
  const card = await db.card.findUnique({ where: { id: cardId }, include: { merchant: true } });
  if (!card) return new NextResponse(null, { status: 404 });
  const cfg = configFromRow(card);
  const brand = cfg.info.companyName || card.merchant.companyName || card.name;
  let png: Buffer;
  if (file === "logo.png") png = await renderIcon(cfg, brand, 660);
  else if (file === "icon.png") png = await renderIcon(cfg, brand, 512);
  else if (file === "strip.png") {
    const sp = new URL(req.url).searchParams;
    const serial = sp.get("serial");
    let state: CardState | undefined;
    if (serial) {
      // the serial is the card's bearer key: a serial that exists nowhere counts as a guess for this address like every
      // other public serial lookup (review 2026-12-19B, L8). A serial of another card is not counted (Google fetches real
      // serials); it just renders the empty grid
      const cc = await guardSerial(() => db.customerCard.findUnique({ where: { code: normalizeSerial(serial) } }));
      if (cc && cc.cardId === card.id) state = { ...cc, stampLife: await loadStampLife(cc, cfg) };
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
