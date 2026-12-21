import { after, NextResponse } from "next/server";
import { notifyOwner } from "@/lib/notifyOwner";
import { publicUrl } from "@/lib/publicUrl";
import { db } from "@/lib/db";
import { LEAD_ERRORS, saudiMobile } from "@/components/customer/lib";
import { clientIp, hit, hitIp, tooMany } from "@/lib/rateLimit";
import { jsonBody } from "@/lib/http";

/** Same messages and phone rule as the landing lead form (Modals.tsx); `field` tells the form which input to mark. */
export async function POST(req: Request) {
  // the lead form is public and unauthenticated: 10 submissions per address (behind the proxy) per hour, and 30 an
  // hour for the whole platform (each lead is a Telegram alert to the owner; review 2026-12-21, SEC2-2)
  const limit = hitIp(req, "leads", 10, 60 * 60e3);
  if (!limit.ok) {
    const { body, init } = tooMany(limit.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  // the same limits as the form (QA 2026-12-08 M7): name 2–60, business 80, city 40
  const name = String(b.name ?? "").trim().slice(0, 60);
  if (name.length < 2) return NextResponse.json({ error: LEAD_ERRORS.name, field: "name" }, { status: 400 });
  const phone = saudiMobile(String(b.phone ?? "").slice(0, 30));
  if (!phone) return NextResponse.json({ error: LEAD_ERRORS.phone, field: "phone" }, { status: 400 });
  // platform-wide ceiling (round 40, SEC2-2): counted only for a valid lead (review R40-C6) and only behind the proxy;
  // loopback (dev, the e2e suite) is exempt like every per-address limit
  if (clientIp(req)) {
    const global = hit("leads:global", 30, 60 * 60e3);
    if (!global.ok) {
      const { body, init } = tooMany(global.retryAfterSec);
      return NextResponse.json(body, init);
    }
  }
  const lead = await db.lead.create({
    data: { name, phone, business: String(b.business ?? "").trim().slice(0, 80), city: String(b.city ?? "").trim().slice(0, 40), cardType: String(b.cardType ?? "").slice(0, 20) },
  });
  // the owner hears about it at once (Telegram, when configured) instead of only on /admin/leads
  after(() => notifyOwner(["📞 طلب اتصال جديد", lead.name, lead.phone, [lead.business, lead.city].filter(Boolean).join(" · "), publicUrl("/admin/leads")].filter(Boolean).join("\n")));
  return NextResponse.json({ ok: true });
}
