import { NextResponse } from "next/server";
import { logout, MERCHANT_COOKIE } from "@/lib/auth";
import { crossSiteResponse, isSameOriginRequest, origin } from "@/lib/origin";

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  await logout(MERCHANT_COOKIE);
  // the public origin, never req.url: behind the proxy its origin is the listen address (https://localhost:3000, QA 2026-12-20 SIL-05)
  return NextResponse.redirect(new URL("/login", await origin()), 303);
}
