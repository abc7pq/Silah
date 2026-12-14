/**
 * Google Maps links → a map pin, without the (billed) Google Maps API.
 *
 * A merchant opens their shop in Google Maps, taps «مشاركة» and pastes the link. Links shared from the web and most
 * links shared from the app carry the coordinates in the URL itself, sometimes behind one short-link redirect
 * (`maps.app.goo.gl/…` → `www.google.com/maps/place/NAME/@lat,lng,17z/data=…!3dLAT!4dLNG…`). Some app shares carry only
 * a place id (`?q=NAME&ftid=0x…:0x…`): Google's page computes the position in script, so all we get is the name.
 *
 * Also read (2026-12-14, after the owner's test failed): Apple Maps links (the iPhone's default share:
 * `maps.apple.com/place?coordinate=LAT,LNG&name=…`, the older `?ll=`, and `maps.apple/p/…` short links), coordinates
 * pasted as text («24.7114, 46.6744», Arabic digits and «،» too) and links pasted without `https://`.
 *
 * Pure: no network. The server action in `app/dashboard/locations/mapsLinkAction.ts` follows the short-link redirects.
 */

export type MapsPin = { lat: number; lng: number; name: string };
export type MapsParse = { pin: MapsPin } | { name: string } | null;

/** Hosts that serve Google Maps pages, and hosts of Google's short links (only these are ever fetched). */
const MAPS_HOST = /^(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/;
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "g.co", "maps.apple"]);
const APPLE_HOST = /^(www\.)?maps\.apple\.com$/;
/** Links people paste without the scheme (copied from a message or typed): only these hosts get `https://` added. */
const BARE = /(?:^|[\s«(])((?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|maps\.google\.[a-z.]{2,6}|(?:www\.)?google\.[a-z.]{2,6}\/maps|(?:www\.)?maps\.apple\.com|maps\.apple\/p)[^\s<>"'«»]*)/i;

/** The first http(s) URL inside pasted text (share text can be «اسم المكان https://maps.app.goo.gl/…»). */
export function firstUrl(text: string): URL | null {
  const m = text.match(/https?:\/\/[^\s<>"'«»]+/i);
  const raw = m ? m[0] : (text.match(BARE)?.[1] ? `https://${text.match(BARE)![1]}` : "");
  if (!raw) return null;
  try {
    return new URL(raw.replace(/[).,،]+$/, ""));
  } catch {
    return null;
  }
}

export const isShortHost = (u: URL) => SHORT_HOSTS.has(u.hostname.toLowerCase()) && (u.hostname !== "goo.gl" || u.pathname.startsWith("/maps")) && (u.hostname !== "g.co" || u.pathname.startsWith("/kgs")) && (u.hostname !== "maps.apple" || u.pathname.startsWith("/p/"));
export const isAppleHost = (u: URL) => APPLE_HOST.test(u.hostname.toLowerCase());
export const isMapsHost = (u: URL) => MAPS_HOST.test(u.hostname.toLowerCase()) && (u.hostname.toLowerCase().startsWith("maps.") || u.pathname.startsWith("/maps"));
/** Google's consent interstitial (served to European addresses such as the server's) keeps the target in `continue`. */
export const isConsentHost = (u: URL) => /^consent\.google\.[a-z.]+$/.test(u.hostname.toLowerCase());

/** True when the text holds a link this module can read (or resolve through a short link), or is a coordinate pair. */
export function looksLikeMapsLink(text: string): boolean {
  if (coordsFromText(text)) return true;
  const u = firstUrl(text);
  return !!u && u.protocol === "https:" && (isShortHost(u) || isMapsHost(u) || isAppleHost(u));
}

/**
 * The place's position from Google's place preview data (`/maps/preview/place?…`, linked from every Maps page). Links
 * shared from the Google Maps app on an iPhone (`?g_st=ic`) carry only `?q=NAME&ftid=…`: the page computes the
 * position in script, but this JSON holds it. Body starts with `)]}'`; the place is `[6][9] = [null,null,LAT,LNG]`,
 * and the first such quadruple otherwise (2026-12-14, the owner's «بيكو Piko، الربوة، حفر الباطن» link).
 */
export function pinFromPreview(body: string): { lat: number; lng: number } | null {
  const text = String(body ?? "").replace(/^\)\]\}'\s*/, "");
  try {
    const d = JSON.parse(text) as unknown[];
    const q = (d?.[6] as unknown[] | undefined)?.[9] as unknown[] | undefined;
    if (Array.isArray(q) && typeof q[2] === "number" && typeof q[3] === "number") {
      const p = pair(String(q[2]), String(q[3]));
      if (p) return p;
    }
  } catch {
    /* not JSON: fall through to the pattern */
  }
  const m = text.match(/\[null,null,(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)\]/);
  return m ? pair(m[1], m[2]) : null;
}

/** «24.7114, 46.6744» typed or copied (Google Maps: long-press → copy the coordinates). Arabic-Indic digits, «٫» and
 *  «،» are accepted; whole numbers are not (too easy to mistake for something else). */
export function coordsFromText(text: string): { lat: number; lng: number } | null {
  const t = String(text ?? "")
    .slice(0, 100)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".")
    .replace(/،/g, ",");
  const m = t.match(/^\s*(-?\d{1,2}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})\s*$/);
  return m ? pair(m[1], m[2]) : null;
}

const r6 = (x: number) => +x.toFixed(6);
function pair(a: string | undefined, b: string | undefined): { lat: number; lng: number } | null {
  if (a === undefined || b === undefined) return null;
  const lat = Number(a);
  const lng = Number(b);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: r6(lat), lng: r6(lng) };
}
const COORDS = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*\+?\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
}
/** Strip bidi marks and trailing junk Google adds to place names (`…12214‬`). */
const cleanName = (s: string) => s.replace(/[‎‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);

/** Read a pin (or at least a place name) from a Google Maps URL. Never fetches anything. */
export function parseMapsUrl(input: string | URL): MapsParse {
  let u: URL;
  try {
    u = typeof input === "string" ? new URL(input) : input;
  } catch {
    return null;
  }
  if (isConsentHost(u)) {
    const next = u.searchParams.get("continue");
    return next ? parseMapsUrl(next) : null;
  }
  if (isAppleHost(u)) {
    // maps.apple.com/place?coordinate=LAT,LNG&name=… (current) or /?ll=LAT,LNG&q=… (older shares)
    let p: { lat: number; lng: number } | null = null;
    for (const k of ["coordinate", "ll", "sll", "center", "q", "daddr"]) {
      const m = (u.searchParams.get(k) ?? "").match(COORDS);
      if (m && (p = pair(m[1], m[2]))) break;
    }
    const nq = u.searchParams.get("q") ?? "";
    const name = cleanName(u.searchParams.get("name") || (nq && !COORDS.test(nq) ? nq : "") || u.searchParams.get("address") || "");
    if (p) return { pin: { ...p, name } };
    return name ? { name } : null;
  }
  if (!isMapsHost(u)) return null;
  const path = u.pathname;
  const raw = u.href;

  // place name: /maps/place/NAME/… (or the q / query text when it is not a coordinate pair)
  let name = "";
  const pm = path.match(/\/maps\/place\/([^/@]+)/);
  if (pm && !COORDS.test(safeDecode(pm[1]))) name = cleanName(safeDecode(pm[1]));
  const q = u.searchParams.get("q") ?? u.searchParams.get("query") ?? u.searchParams.get("daddr") ?? u.searchParams.get("destination") ?? "";
  if (!name && q && !COORDS.test(q) && !/^place_id:/i.test(q)) name = cleanName(q.replace(/^loc:/i, ""));

  // 1. the place's own position: …!3dLAT!4dLNG (the last pair belongs to the selected place)
  const all = [...raw.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  const last = all.at(-1);
  let p = last ? pair(last[1], last[2]) : null;
  // 2. an explicit coordinate pair in the query (?q=24.7,46.6 / query= / ll= / center= / daddr= / destination=)
  if (!p) {
    for (const k of ["q", "query", "ll", "center", "daddr", "destination", "sll"]) {
      const m = (u.searchParams.get(k) ?? "").replace(/^loc:/i, "").match(COORDS);
      if (m && (p = pair(m[1], m[2]))) break;
    }
  }
  // 3. a coordinate pair as the path's search / place / dir segment (/maps/search/24.7,+46.6)
  if (!p) {
    const m = safeDecode(path).match(/\/maps\/(?:search|place|dir)\/(?:[^/]*\/)?\s*(-?\d{1,3}\.\d+)\s*,\s*\+?\s*(-?\d{1,3}\.\d+)/);
    if (m) p = pair(m[1], m[2]);
  }
  // 4. the viewport centre (/@LAT,LNG,17z): close to the place when the link was shared from it
  if (!p) {
    const m = path.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
    if (m) p = pair(m[1], m[2]);
  }
  if (p) return { pin: { ...p, name } };
  return name ? { name } : null;
}
