import { NextResponse } from "next/server";
import { logout, MERCHANT_COOKIE } from "@/lib/auth";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  await logout(MERCHANT_COOKIE);
  return NextResponse.redirect(new URL("/login", req.url), 303);
}
