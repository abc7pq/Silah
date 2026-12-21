import { NextResponse } from "next/server";
import { currentOwner } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";

/**
 * Address search for the location picker, through our own server (round 40, ONB-3). The browser used to call
 * nominatim.openstreetmap.org itself, with no identifying User-Agent and no cache: the same shape OSM blocked for the
 * map tiles on 2026-12-14 (now `/api/tiles`). Here: a signed-in business owner only, a clearly named app (Nominatim's
 * usage policy: a valid User-Agent, at most one request a second, caching), one request at a time, a bounded in-memory
 * cache, and the same two-step search as before (Saudi Arabia first, the world when nothing matches there).
 */
export type GeoHit = { label: string; lat: number; lng: number };
type Entry = { hits: GeoHit[]; at: number };
const g = globalThis as typeof globalThis & { __silahGeo?: Map<string, Entry>; __silahGeoChain?: Promise<unknown>; __silahGeoInflight?: Map<string, Promise<GeoHit[]>> };
const cache = (g.__silahGeo ??= new Map<string, Entry>());
const inflight = (g.__silahGeoInflight ??= new Map<string, Promise<GeoHit[]>>());
const MAX_ENTRIES = 500;
const DAY = 864e5;
const UA = "Silah/1.0 (+https://silah.win; support@silah.win)";

async function nominatimOnce(q: string, saudiOnly: boolean): Promise<GeoHit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=ar${saudiOnly ? "&countrycodes=sa" : ""}&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA, Referer: "https://silah.win/" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`nominatim ${r.status}`);
  const rows = (await r.json()) as { display_name: string; lat: string; lon: string }[];
  return rows
    .map((x) => ({ label: String(x.display_name ?? ""), lat: +Number(x.lat).toFixed(6), lng: +Number(x.lon).toFixed(6) }))
    .filter((x) => x.label && Number.isFinite(x.lat) && Number.isFinite(x.lng));
}

/** Nominatim asks for at most one request a second from one app: every upstream call of this process goes through one
 * chain, each waiting for the previous one to finish plus 1.1 s (concurrent searches used to fire together, OPS-10). */
function serialised<T>(task: () => Promise<T>): Promise<T> {
  const next = (g.__silahGeoChain ?? Promise.resolve()).catch(() => null).then(async () => {
    try {
      return await task();
    } finally {
      // also after a failure: a 429 from upstream is the moment to slow down, not to fire the next call at once
      await new Promise((res) => setTimeout(res, 1100));
    }
  });
  g.__silahGeoChain = next;
  return next;
}

/** The two-step search (Saudi Arabia, then the world), with identical in-flight queries sharing one call. */
function lookup(key: string, q: string): Promise<GeoHit[]> {
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const sa = await serialised(() => nominatimOnce(q, true));
    return sa.length ? sa : await serialised(() => nominatimOnce(q, false));
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export async function GET(req: Request) {
  const m = await currentOwner();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 160);
  if (q.length < 2) return NextResponse.json({ error: "اكتب اسم المكان أو العنوان." }, { status: 400 });
  // a merchant searches a handful of times while setting up; 30 per 10 minutes is plenty for people
  if (!hit(`geocode:${m.id}`, 30, 10 * 60e3).ok) return NextResponse.json({ error: "محاولات بحث كثيرة. انتظر قليلًا ثم حاول مرة أخرى." }, { status: 429 });
  const key = q.toLowerCase();
  const c = cache.get(key);
  if (c && Date.now() - c.at < DAY) return NextResponse.json({ hits: c.hits, cached: true });
  let hits: GeoHit[];
  try {
    hits = await lookup(key, q);
  } catch {
    return NextResponse.json({ error: "تعذّر الاتصال بخدمة البحث. حرّك الدبوس على الخريطة أو الصق رابط الموقع." }, { status: 502 });
  }
  cache.delete(key);
  cache.set(key, { hits, at: Date.now() });
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  return NextResponse.json({ hits });
}
