import { NextResponse } from "next/server";
import { logout, SCANNER_COOKIE } from "@/lib/auth";
import { crossSiteResponse, isSameOriginRequest, origin } from "@/lib/origin";

export async function POST(req: Request) {
  // another site must not be able to sign the scanner out (logout CSRF)
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  await logout(SCANNER_COOKIE);
  // the public origin, never req.url (behind the proxy it is the listen address; QA 2026-12-20 SIL-05)
  return NextResponse.redirect(new URL("/scanner", await origin()), 303);
}
