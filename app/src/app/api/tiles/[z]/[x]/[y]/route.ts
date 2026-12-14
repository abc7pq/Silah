import { clientIp, hit } from "@/lib/rateLimit";

/**
 * Map tiles through our own server (2026-12-14, the owner's test: the onboarding map showed OpenStreetMap's «Access
 * blocked» tiles). Browsers fetching tile.openstreetmap.org directly were blocked from time to time; this route asks
 * for each tile once, as a clearly named app (the OSM tile usage policy: a valid User-Agent and Referer, caching,
 * attribution kept on the map), keeps recent tiles in memory and lets browsers cache them for a week.
 * Only real tile coordinates are accepted, so the route cannot be used to fetch anything else.
 */
type Tile = { body: ArrayBuffer; at: number };
const g = globalThis as typeof globalThis & { __silahTiles?: Map<string, Tile> };
const cache = (g.__silahTiles ??= new Map<string, Tile>());
const MAX_TILES = 3000;
const WEEK = 7 * 864e5;
const UA = "Silah/1.0 (+https://silah.win; support@silah.win)";

export async function GET(req: Request, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  const p = await params;
  const z = Number(p.z);
  const x = Number(p.x);
  const y = Number(String(p.y).replace(/\.png$/, ""));
  const n = 2 ** z;
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > 19 || x < 0 || y < 0 || x >= n || y >= n) return new Response("Not found", { status: 404 });
  // a map shows ~20 tiles per view: 1500 per 10 minutes per address is plenty for people, not for a scraper
  if (!hit(`tiles:${clientIp(req) ?? "?"}`, 1500, 10 * 60e3).ok) return new Response("Too many requests", { status: 429 });

  const key = `${z}/${x}/${y}`;
  let tile = cache.get(key);
  if (!tile || Date.now() - tile.at > WEEK) {
    let r: Response;
    try {
      r = await fetch(`https://tile.openstreetmap.org/${key}.png`, { headers: { "User-Agent": UA, Referer: "https://silah.win/" }, signal: AbortSignal.timeout(8000) });
    } catch {
      return new Response("Upstream error", { status: 502 });
    }
    if (!r.ok || !(r.headers.get("content-type") || "").startsWith("image/")) return new Response("Upstream error", { status: 502 });
    tile = { body: await r.arrayBuffer(), at: Date.now() };
    cache.delete(key);
    cache.set(key, tile);
    if (cache.size > MAX_TILES) cache.delete(cache.keys().next().value as string);
  }
  return new Response(tile.body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800" } });
}
