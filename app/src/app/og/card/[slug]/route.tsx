import { ImageResponse } from "next/og";
import { db } from "@/lib/db";
import { configFromRow } from "@/lib/cardModel";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { usableLogo } from "@/lib/ogImage";
import { limitedByIp } from "@/lib/http";

/**
 * Link-preview image for a merchant's join link (round 22): the card's own logo on the card's own background, so a link
 * shared in WhatsApp shows the shop, not Silah's generic image. No text is drawn (the title already says the shop's
 * name, and the image renderer has no Arabic shaping). Served under /og/ because robots.txt keeps /join/ out of search.
 * Only logos usableLogo() accepts; anything else → 404 (the join page then does not point here).
 */
// one finished PNG per card design, kept an hour (the image is rendered with a WASM rasteriser on every request:
// public, so rate-limited and memoised like every other render route; review 2026-12-21, OPS-3)
type Png = { body: ArrayBuffer; etag: string; at: number };
const g = globalThis as typeof globalThis & { __silahOg?: Map<string, Png> };
const memo = (g.__silahOg ??= new Map<string, Png>());
const MEMO_MAX = 60;
const MEMO_MS = 36e5;

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const limited = limitedByIp(req, "og", 20, 60_000);
  if (limited) return new Response("Too many requests", { status: 429 });
  const { slug } = await params;
  const card = await db.card.findUnique({ where: { slug } });
  if (!card) return new Response("Not found", { status: 404 });
  const d = configFromRow(card).design;
  const logo = usableLogo(d.logo);
  if (!logo) return new Response("Not found", { status: 404 });
  const key = `${card.id}:${createHash("sha1").update(`${d.bg}|${d.logo}`).digest("hex").slice(0, 16)}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < MEMO_MS) {
    if (req.headers.get("if-none-match") === hit.etag) return new Response(null, { status: 304, headers: { etag: hit.etag, "cache-control": "public, max-age=3600" } });
    return new Response(hit.body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600", etag: hit.etag } });
  }
  // a sample logo is read from public/ (the image renderer refuses to fetch our own host: SSRF protection)
  let src: string;
  try {
    src = logo.startsWith("/") ? `data:image/png;base64,${(await readFile(path.join(process.cwd(), "public", logo))).toString("base64")}` : logo;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  try {
    const img = new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: d.bg || "#0E3B43" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" width={760} height={300} style={{ objectFit: "contain" }} />
        </div>
      ),
      { width: 1200, height: 630 },
    );
    const body = await img.arrayBuffer();
    const etag = `"${key}"`;
    memo.delete(key);
    memo.set(key, { body, etag, at: Date.now() });
    if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value as string);
    return new Response(body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600", etag } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
