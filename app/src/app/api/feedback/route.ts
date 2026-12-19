import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeSerial } from "@/lib/ids";
import { guardSerial } from "@/lib/serialGuard";
import { hitIp, PUBLIC_LIMITS, tooMany } from "@/lib/rateLimit";
import { jsonBody } from "@/lib/http";
import { deviceSerials } from "@/components/customer/server";

/** Ratings one customer card can leave per 24 h (each rating runs the merchant's «review_left» automations). */
const PER_CARD_PER_DAY = 3;

export async function POST(req: Request) {
  // anonymous endpoint: per-address limit (loopback exempt) + a per-card daily cap kept in the database
  const lim = hitIp(req, "feedback", PUBLIC_LIMITS.feedback.max, PUBLIC_LIMITS.feedback.windowMs);
  if (!lim.ok) {
    const { body, init } = tooMany(lim.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = (await jsonBody(req)) as { id?: string; serial?: string; rating?: number; comment?: string };
  const cc = b.serial
    ? // the serial is a bearer key: a wrong one counts against the address (review 2026-12-19, L12)
      await guardSerial(() => db.customerCard.findUnique({ where: { code: normalizeSerial(String(b.serial)) }, include: { card: true } }))
    : await db.customerCard.findUnique({ where: { id: String(b.id ?? "") }, include: { card: true } });
  const rating = Math.round(Number(b.rating));
  if (!cc || cc.status === "removed" || !(rating >= 1 && rating <= 5)) return NextResponse.json({ error: "بيانات غير صحيحة" }, { status: 400 });
  // The card page (CardClient Feedback) sends the row id, which is not the bearer key the serial is: a rating by id
  // runs the merchant's automations for that customer, so it must come from a browser that opened the card
  // (/api/pass/{serial}/seen put the serial in the httpOnly device cookie). A rating by serial proves possession itself.
  if (!b.serial && !deviceSerials(req.headers.get("cookie")).includes(cc.code))
    return NextResponse.json({ error: "افتح البطاقة من رابطها ثم أرسل التقييم." }, { status: 403 });
  const today = await db.feedback.count({
    where: { merchantId: cc.card.merchantId, customerId: cc.customerId, cardName: cc.card.name, createdAt: { gt: new Date(Date.now() - 864e5) } },
  });
  if (today >= PER_CARD_PER_DAY)
    return NextResponse.json({ error: "شكرًا لك، وصلنا تقييمك. يمكنك إرسال تقييم جديد غدًا.", limited: true }, { status: 429 });
  await db.feedback.create({
    data: { merchantId: cc.card.merchantId, customerId: cc.customerId, rating, comment: String(b.comment ?? "").slice(0, 500), cardName: cc.card.name },
  });
  return NextResponse.json({ ok: true });
}
