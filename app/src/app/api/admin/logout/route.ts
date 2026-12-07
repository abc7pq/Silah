import { NextResponse } from "next/server";
import { endAdminSession } from "@/lib/admin";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  await endAdminSession();
  return NextResponse.json({ ok: true });
}
