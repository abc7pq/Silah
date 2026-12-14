import { coordsFromText, firstUrl, isAppleHost, isConsentHost, isMapsHost, isShortHost, parseMapsUrl, pinFromPreview, type MapsPin } from "./mapsLink";

export type MapsLinkResult = { ok: true; pin: MapsPin } | { ok: false; name?: string; error: string };

const MAX_HOPS = 5;
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; SilahBot/1.0; +https://silah.win)", "Accept-Language": "ar,en" };
const googleOnly = (u: URL) => u.protocol === "https:" && (isMapsHost(u) || isConsentHost(u)) && (!u.port || u.port === "443") && !u.username && !u.password;

/** A body of at most 3 MB (a Maps page is ~230 KB). */
async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 3_000_000) {
      await reader.cancel().catch(() => {});
      break;
    }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** GET a Google Maps page, following redirects only between Google's Maps and consent hosts. */
async function getGoogle(start: URL, fetchImpl: typeof fetch): Promise<string | null> {
  let u = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!googleOnly(u)) return null;
    const res = await fetchImpl(u, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(5000), headers: HEADERS });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      await res.body?.cancel().catch(() => {});
      u = new URL(loc, u);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    return readCapped(res);
  }
  return null;
}

/** A Maps link that names a place without coordinates (`?q=NAME&ftid=…`): read the place's position from the
 *  preview data the page links to. Two Google requests at most after redirects; null when anything is off. */
async function pinFromPlacePage(u: URL, fetchImpl: typeof fetch): Promise<{ lat: number; lng: number } | null> {
  try {
    const html = await getGoogle(u, fetchImpl);
    const m = html?.match(/href="(\/maps\/preview\/place\?[^"]+)"/);
    if (!m) return null;
    const preview = new URL(m[1].replace(/&amp;/g, "&"), "https://www.google.com");
    const body = await getGoogle(preview, fetchImpl);
    return body ? pinFromPreview(body) : null;
  } catch {
    return null;
  }
}

/**
 * Read a pin from a pasted Google Maps link, following Google's short-link redirects (`maps.app.goo.gl/…`). Only
 * Google's short-link and Maps hosts are ever requested, https only, one hop at a time, 5 s per hop: the text is user
 * input, so this must never become a way to make the server fetch an arbitrary address.
 */
export async function resolveMapsText(text: string, fetchImpl: typeof fetch = fetch): Promise<MapsLinkResult> {
  const c = coordsFromText(text);
  if (c) return { ok: true, pin: { ...c, name: "" } };
  let u = firstUrl(String(text ?? "").slice(0, 2000));
  if (!u || u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return { ok: false, error: "هذا ليس رابط خرائط Google." };
  if (!(isShortHost(u) || isMapsHost(u) || isConsentHost(u) || isAppleHost(u))) return { ok: false, error: "هذا ليس رابط خرائط Google أو Apple." };

  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const parsed = parseMapsUrl(u);
    if (parsed && "pin" in parsed) return { ok: true, pin: parsed.pin };
    if (!isShortHost(u)) {
      // a Maps page without coordinates in its address (`?q=NAME&ftid=…`, the iPhone app's share): ask Google's own
      // place data first, then hand back the name to search for
      if (parsed?.name && isMapsHost(u) && u.searchParams.get("ftid")) {
        const p = await pinFromPlacePage(u, fetchImpl);
        if (p) return { ok: true, pin: { ...p, name: parsed.name } };
      }
      return parsed?.name ? { ok: false, name: parsed.name, error: "no-coords" } : { ok: false, error: "لم نجد موقعًا في هذا الرابط. حدده على الخريطة." };
    }
    let res: Response;
    try {
      res = await fetchImpl(u, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (compatible; SilahBot/1.0; +https://silah.win)", "Accept-Language": "ar,en" } });
    } catch {
      return { ok: false, error: "تعذّر فتح الرابط. حاول مرة أخرى أو حدد الموقع على الخريطة." };
    }
    const loc = res.headers.get("location");
    await res.body?.cancel().catch(() => {});
    if (!loc || res.status < 300 || res.status >= 400) return { ok: false, error: "انتهت صلاحية هذا الرابط أو لم يعد يعمل." };
    let next: URL;
    try {
      next = new URL(loc, u);
    } catch {
      return { ok: false, error: "هذا ليس رابط خرائط Google." };
    }
    if (next.protocol !== "https:" || !(isShortHost(next) || isMapsHost(next) || isConsentHost(next) || isAppleHost(next))) return { ok: false, error: "هذا الرابط لا يؤدي إلى خرائط Google." };
    u = next;
  }
  return { ok: false, error: "لم نجد موقعًا في هذا الرابط. حدده على الخريطة." };
}
