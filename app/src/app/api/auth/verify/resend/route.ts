import { NextResponse } from "next/server";
import { currentMerchant } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { emailConfigured, sendVerificationEmail } from "@/lib/email";

/** «أعد إرسال رابط التأكيد» on the dashboard: a new link (the old one stops working). 3 per account per hour. */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "سجّل الدخول أولًا" }, { status: 401 });
  if (m.emailVerifiedAt) return NextResponse.json({ ok: true, already: true });
  if (!emailConfigured()) return NextResponse.json({ error: "إرسال البريد غير مفعّل بعد على هذا الخادم." }, { status: 503 });
  if (!hit(`verify-resend:${m.id}`, 3, 60 * 60e3).ok)
    return NextResponse.json({ error: "أرسلنا عدة روابط خلال الساعة الأخيرة. انتظر قليلًا ثم حاول مرة أخرى، وابحث في مجلد الرسائل غير المرغوب فيها." }, { status: 429 });
  const status = await sendVerificationEmail({ id: m.id, email: m.email, name: m.name });
  if (status !== "sent") return NextResponse.json({ error: "تعذّر إرسال الرسالة الآن. حاول بعد قليل." }, { status: 502 });
  return NextResponse.json({ ok: true });
}
