import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { LEAD_ERRORS, saudiMobile } from "@/components/customer/lib";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { jsonBody } from "@/lib/http";

/** Same messages and phone rule as the landing lead form (Modals.tsx); `field` tells the form which input to mark. */
export async function POST(req: Request) {
  // the lead form is public and unauthenticated: 10 submissions per address (behind the proxy) per hour
  const limit = hitIp(req, "leads", 10, 60 * 60e3);
  if (!limit.ok) {
    const { body, init } = tooMany(limit.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  const name = String(b.name ?? "").trim().slice(0, 120);
  if (!name) return NextResponse.json({ error: LEAD_ERRORS.name, field: "name" }, { status: 400 });
  const phone = saudiMobile(String(b.phone ?? "").slice(0, 30));
  if (!phone) return NextResponse.json({ error: LEAD_ERRORS.phone, field: "phone" }, { status: 400 });
  await db.lead.create({
    data: { name, phone, business: String(b.business ?? "").slice(0, 120), city: String(b.city ?? "").slice(0, 60), cardType: String(b.cardType ?? "").slice(0, 20) },
  });
  return NextResponse.json({ ok: true });
}
