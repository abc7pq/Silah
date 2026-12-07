// The one place that decides which origin goes into public (customer-facing) links: QR codes, share links,
// SMS / push links, robots and sitemap. Client- and server-safe.
//
// Order: NEXT_PUBLIC_APP_URL (set it in production, see .env.example) -> APP_URL (server-only alias) -> the
// caller's fallback (the request's host on the server) -> the browser's own origin -> http://localhost:3000
// (dev, server side only). A phone cannot open "localhost", so production must set NEXT_PUBLIC_APP_URL.

const strip = (s: string) => s.trim().replace(/\/+$/, "");

/** NEXT_PUBLIC_APP_URL without a trailing slash, or "" when unset (inlined at build time on the client). */
export const PUBLIC_APP_URL = strip(process.env.NEXT_PUBLIC_APP_URL || "");

export function publicOrigin(fallback?: string | null): string {
  if (PUBLIC_APP_URL) return PUBLIC_APP_URL;
  // APP_URL is never inlined into the client bundle; on the server an explicit setting beats the request host
  if (typeof window === "undefined" && process.env.APP_URL) return strip(process.env.APP_URL);
  if (fallback) return strip(fallback);
  if (typeof window !== "undefined" && window.location?.origin) return window.location.origin;
  return "http://localhost:3000";
}

/** Absolute public URL for an app path ("/join/slug" -> "https://silah.win/join/slug"). */
export function publicUrl(path: string, fallbackOrigin?: string | null): string {
  return publicOrigin(fallbackOrigin) + (path.startsWith("/") ? path : `/${path}`);
}
