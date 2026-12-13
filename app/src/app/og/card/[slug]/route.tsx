import { ImageResponse } from "next/og";
import { db } from "@/lib/db";
import { configFromRow } from "@/lib/cardModel";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { usableLogo } from "@/lib/ogImage";

/**
 * Link-preview image for a merchant's join link (round 22): the card's own logo on the card's own background, so a link
 * shared in WhatsApp shows the shop, not Silah's generic image. No text is drawn (the title already says the shop's
 * name, and the image renderer has no Arabic shaping). Served under /og/ because robots.txt keeps /join/ out of search.
 * Only logos usableLogo() accepts; anything else → 404 (the join page then does not point here).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const card = await db.card.findUnique({ where: { slug } });
  if (!card) return new Response("Not found", { status: 404 });
  const d = configFromRow(card).design;
  const logo = usableLogo(d.logo);
  if (!logo) return new Response("Not found", { status: 404 });
  // a sample logo is read from public/ (the image renderer refuses to fetch our own host: SSRF protection)
  let src: string;
  try {
    src = logo.startsWith("/") ? `data:image/png;base64,${(await readFile(path.join(process.cwd(), "public", logo))).toString("base64")}` : logo;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  try {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: d.bg || "#0E3B43" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" width={760} height={300} style={{ objectFit: "contain" }} />
        </div>
      ),
      { width: 1200, height: 630, headers: { "cache-control": "public, max-age=3600" } },
    );
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
