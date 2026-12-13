import { NextResponse } from "next/server";
import { consumeVerifyToken } from "@/lib/auth";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";

/**
 * Confirm the merchant's e-mail with the single-use token from the confirmation link (round 18). The /verify-email
 * page posts it from the browser, so a mail scanner that only fetches the link confirms nothing. No session needed:
 * the token proves the mailbox. 30 attempts per address per 15 minutes.
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const ip = hitIp(req, "verify", 30, 15 * 60e3);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  const r = await consumeVerifyToken(String(b.token ?? ""));
  if (!r) return NextResponse.json({ error: "رابط التأكيد غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا من لوحة التحكم.", expired: true }, { status: 400 });
  return NextResponse.json({ ok: true, already: r === "already" });
}
