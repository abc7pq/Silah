import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hit, hitIp, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { PUBLIC_APP_URL } from "@/lib/publicUrl";
import { jsonBody } from "@/lib/http";
import { notifyOwner } from "@/lib/notifyOwner";
import { formatPhone } from "@/lib/phone";

/** The one answer, whether or not an account exists for the e-mail. */
const GENERIC = "إذا كان هذا البريد مسجّلا لدينا فسنتواصل معك على جوالك أو بريدك المسجّل خلال يوم عمل، ونرسل لك رابطًا لتعيين كلمة مرور جديدة.";

/**
 * Password reset request. Silah has no e-mail provider yet, so the request no longer pretends to send an e-mail
 * (round 16): it alerts the platform owner on Telegram (lib/notifyOwner), who creates a single-use link from
 * /admin › the merchant › «رابط إعادة التعيين» and sends it to the account's own phone or e-mail.
 * Always answers GENERIC (and the same status) so it never reveals which e-mails are registered; the lookup and the
 * alert run after the response is sent (`after`), so timing reveals nothing either. Limits: 10 requests per address
 * per hour (429), and at most 3 alerts per e-mail per hour (silently: the same answer, no new alert).
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const ip = hitIp(req, "forgot", 10, 60 * 60e3);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "البريد الإلكتروني غير صحيح", field: "email" }, { status: 400 });
  if (hit(`forgot:email:${email}`, 3, 60 * 60e3).ok) {
    after(async () => {
      try {
        const m = await db.merchant.findUnique({ where: { email }, select: { id: true, email: true, phone: true, companyName: true, name: true } });
        if (!m) return;
        const admin = PUBLIC_APP_URL ? `${PUBLIC_APP_URL}/admin/merchants/${m.id}` : `/admin/merchants/${m.id}`;
        await notifyOwner(
          [
            "🔑 صِلة: طلب إعادة تعيين كلمة المرور",
            `${m.companyName || m.name} — ${m.email}`,
            `الجوال: ${m.phone ? formatPhone(m.phone) : "غير مسجّل"}`,
            `أنشئ رابطًا من ${admin} («رابط إعادة التعيين») وأرسله إلى جوال الحساب أو بريده فقط.`,
          ].join("\n"),
        );
      } catch (e) {
        console.error("[auth:reset] request failed", e instanceof Error ? e.message : e);
      }
    });
  }
  return NextResponse.json({ ok: true, message: GENERIC });
}
