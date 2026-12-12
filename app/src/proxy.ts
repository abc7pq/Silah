import { NextResponse, type NextRequest } from "next/server";

/**
 * CSRF guard for every state-changing /api request (Next 16 proxy, formerly middleware). The session cookies are
 * SameSite=Lax, which already stops a cross-site POST in modern browsers; this is the explicit second line, the same
 * rule as isSameOriginRequest() in src/lib/origin.ts (copied here: that module imports next/headers for other helpers).
 *
 * A browser always sends `Origin` on a cross-origin POST / PUT / PATCH / DELETE and cannot forge it, so when present it
 * must name this app (the host the request was sent to, the forwarded host behind a declared proxy, or
 * NEXT_PUBLIC_APP_URL). Without `Origin`, `Sec-Fetch-Site: cross-site` is refused too. Non-browser clients (curl,
 * server-to-server, Playwright's page.request) send neither and pass: they carry no victim's cookies.
 *
 * Paths called by third parties with no browser cookie are left alone: the Apple Wallet web service and the Google
 * Wallet callback (/api/wallet/apple/*, /api/wallet/google/*) and the scheduler tick (cron). (The inbound automation
 * webhook /api/automations/hook/* went with the automation editor in round 16.) /api/pass/* and /api/wallet/admin (dashboard session) are browser-called and stay guarded.
 */
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const EXEMPT = [/^\/api\/wallet\/(apple|google)\//, /^\/api\/scheduler\/tick$/];
const PUBLIC_APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");

function sameOrigin(req: NextRequest): boolean {
  const o = req.headers.get("origin");
  if (!o) return req.headers.get("sec-fetch-site") !== "cross-site";
  if (o === "null") return false;
  let host: string;
  try {
    host = new URL(o).host.toLowerCase();
  } catch {
    return false;
  }
  // x-forwarded-host counts like in isSameOriginRequest: a browser cannot set it on a cross-site request, and behind a
  // proxy that rewrites Host it is the only header that still names the public site
  const allowed = [req.headers.get("host"), req.headers.get("x-forwarded-host")?.split(",")[0]];
  if (PUBLIC_APP_URL) {
    try {
      allowed.push(new URL(PUBLIC_APP_URL).host);
    } catch {}
  }
  return allowed.some((h) => !!h && h.trim().toLowerCase() === host);
}

export function proxy(req: NextRequest) {
  if (!MUTATING.has(req.method)) return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (EXEMPT.some((re) => re.test(path))) return NextResponse.next();
  if (!sameOrigin(req)) return NextResponse.json({ error: "طلب غير مسموح من موقع آخر." }, { status: 403 });
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
