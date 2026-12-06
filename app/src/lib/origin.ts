import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { PUBLIC_APP_URL, publicOrigin } from "./publicUrl";

/** A reverse proxy is declared (TRUSTED_PROXY_HOPS, see rateLimit.ts): only then do the x-forwarded-* headers count. */
const BEHIND_PROXY = Number(process.env.TRUSTED_PROXY_HOPS) > 0;

/**
 * Server-side public origin: NEXT_PUBLIC_APP_URL / APP_URL when set, otherwise the current request's host.
 * `x-forwarded-host` / `x-forwarded-proto` are honoured only behind a declared proxy: a client can send them itself,
 * and this origin ends up in shared places (the Google Wallet class of a card: homepage and callback URL for every
 * holder; the webServiceURL of every .pkpass), so without a proxy they would let one customer repoint them.
 * Production should set NEXT_PUBLIC_APP_URL anyway (phones cannot open "localhost"); then the headers are not used.
 */
export async function origin() {
  const h = await headers();
  const fwdHost = BEHIND_PROXY ? h.get("x-forwarded-host")?.split(",")[0]?.trim() : null;
  const host = fwdHost || h.get("host") || "localhost:3000";
  const fwdProto = BEHIND_PROXY ? h.get("x-forwarded-proto")?.split(",")[0]?.trim() : null;
  const proto = fwdProto || (host.startsWith("localhost") || host.startsWith("127.") || host.startsWith("[::1]") ? "http" : "https");
  return publicOrigin(`${proto}://${host}`);
}

/**
 * CSRF guard for state-changing route handlers (cookies are SameSite=Lax, this adds an explicit check).
 * A browser always sends `Origin` on a cross-origin POST, and cannot forge it: when present it must name this app
 * (the host the request was sent to, or NEXT_PUBLIC_APP_URL). With no `Origin`, a browser's `Sec-Fetch-Site:
 * cross-site` is refused too; non-browser clients (curl, server-to-server, the e2e API context) send neither and pass,
 * as they carry no victim's cookies.
 */
export function isSameOriginRequest(req: Request): boolean {
  const o = req.headers.get("origin");
  if (!o) return req.headers.get("sec-fetch-site") !== "cross-site";
  if (o === "null") return false;
  let host: string;
  try {
    host = new URL(o).host.toLowerCase();
  } catch {
    return false;
  }
  const allowed = [req.headers.get("host"), req.headers.get("x-forwarded-host")?.split(",")[0]];
  if (PUBLIC_APP_URL) {
    try {
      allowed.push(new URL(PUBLIC_APP_URL).host);
    } catch {}
  }
  return allowed.some((h) => !!h && h.trim().toLowerCase() === host);
}

/** 403 for a request that failed isSameOriginRequest. */
export function crossSiteResponse() {
  return NextResponse.json({ error: "طلب غير مسموح من موقع آخر." }, { status: 403 });
}
