import { coordsFromText, firstUrl, isAppleHost, isConsentHost, isMapsHost, isShortHost, parseMapsUrl, type MapsPin } from "./mapsLink";

export type MapsLinkResult = { ok: true; pin: MapsPin } | { ok: false; name?: string; error: string };

const MAX_HOPS = 5;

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
      // a Maps page without coordinates in its address (a place id only): hand back the name to search for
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
