import { NextResponse } from "next/server";
import { hit, hitIp, tooMany } from "./rateLimit";

/**
 * Small helpers shared by the route handlers.
 *
 * `jsonBody`: the request body as an object, whatever was sent. `req.json()` rejects on malformed JSON (→ `{}`), but a
 * literal `null`, a number or a string parse fine and then `b.email` throws a TypeError (a 500 for a two-byte body).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function jsonBody(req: Request): Promise<Record<string, any>> {
  const v = await req.json().catch(() => ({}));
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

/** The 429 response for a per-address limit, or null when the request may go on (loopback is never limited). */
export function limitedByIp(req: Request, prefix: string, max: number, windowMs: number): NextResponse | null {
  const r = hitIp(req, prefix, max, windowMs);
  if (r.ok) return null;
  const { body, init } = tooMany(r.retryAfterSec);
  return NextResponse.json(body, init);
}

/** The 429 response for a per-key limit (a card, an account), or null. */
export function limitedByKey(key: string, max: number, windowMs: number): NextResponse | null {
  const r = hit(key, max, windowMs);
  if (r.ok) return null;
  const { body, init } = tooMany(r.retryAfterSec);
  return NextResponse.json(body, init);
}

/**
 * Web Push endpoints the server may POST to. A subscription is created by the browser, so a real one always points at
 * that browser's push service; anything else (an internal address, a cloud metadata host, a slow sink) is a request
 * the server would make on behalf of whoever holds the serial. Loopback is allowed outside production for local mocks.
 */
const PUSH_HOSTS = [
  /(^|\.)fcm\.googleapis\.com$/, // Chrome, Edge (Chromium), Brave, Opera, Vivaldi, Samsung Internet
  /(^|\.)push\.apple\.com$/, // Safari (web.push.apple.com)
  /(^|\.)push\.services\.mozilla\.com$/, // Firefox (updates.push.services.mozilla.com)
  /(^|\.)notify\.windows\.com$/, // legacy Edge
  /(^|\.)push-api\.cloud\.huawei\.com$/, // Huawei browser
  /(^|\.)push\.samsungosp\.com$/, // Samsung Internet (older)
];

export function isPushServiceEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (PUSH_HOSTS.some((re) => re.test(host))) return !u.port || u.port === "443";
  return process.env.NODE_ENV !== "production" && (host === "localhost" || host === "127.0.0.1");
}
