import { NextResponse } from "next/server";
import { logout, SCANNER_COOKIE } from "@/lib/auth";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";

export async function POST(req: Request) {
  // another site must not be able to sign the scanner out (logout CSRF)
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  await logout(SCANNER_COOKIE);
  return NextResponse.redirect(new URL("/scanner", req.url), 303);
}
