import { NextResponse } from "next/server";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { challengedMerchant, sendLoginSms } from "@/lib/twoFactor";

/** «أرسل الرمز مرة أخرى» at the code step of an SMS account (limits in lib/twoFactor sendLoginSms). */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const m = await challengedMerchant();
  if (!m) return NextResponse.json({ error: "انتهت مهلة الخطوة الثانية. سجّل الدخول من جديد.", restart: true }, { status: 401 });
  if (m.twoFactor !== "sms") return NextResponse.json({ error: "حسابك يستخدم تطبيق المصادقة." }, { status: 400 });
  const r = await sendLoginSms(m);
  if (r === "sent") return NextResponse.json({ ok: true });
  if (r === "limited") return NextResponse.json({ error: "أرسلنا عدة رموز مؤخرًا. انتظر قليلًا، أو استخدم أحد الرموز الاحتياطية." }, { status: 429 });
  return NextResponse.json({ error: "تعذّر إرسال الرسالة الآن. استخدم أحد الرموز الاحتياطية، أو حاول بعد قليل." }, { status: 502 });
}
