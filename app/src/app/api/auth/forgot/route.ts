import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hit, hitIp, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { PUBLIC_APP_URL } from "@/lib/publicUrl";
import { jsonBody } from "@/lib/http";
import { notifyOwner } from "@/lib/notifyOwner";
import { formatPhone } from "@/lib/phone";
import { EMAIL_BAD_MSG } from "@/lib/latin";
import { emailConfigured, sendResetEmail } from "@/lib/email";

/** The one answer, whether or not an account exists for the e-mail: e-mail delivery on (round 18) … */
const GENERIC_EMAIL = "إذا كان هذا البريد مسجّلًا لدينا فسيصله خلال دقائق رابط لتعيين كلمة مرور جديدة، صالح لمدة 30 دقيقة. إن لم تجده فابحث في مجلد الرسائل غير المرغوب فيها.";
/** … or off (no RESEND_API_KEY / SENDGRID_API_KEY): the platform owner is alerted and sends the link by hand. */
const GENERIC = "إذا كان هذا البريد مسجّلا لدينا فسنتواصل معك على جوالك أو بريدك المسجّل خلال يوم عمل، ونرسل لك رابطًا لتعيين كلمة مرور جديدة.";

/**
 * Password reset request. With e-mail delivery on (RESEND_API_KEY or SENDGRID_API_KEY, round 18) the account's own address gets a
 * single-use link (lib/email sendResetEmail). Without it (round 16 behaviour, kept for the PC and test servers) the
 * platform owner is alerted on Telegram (lib/notifyOwner), creates a link on /admin › the merchant › «رابط إعادة
 * التعيين» and sends it to the account's own phone or e-mail.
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
  // a lookup, not a creation: the lenient shape check stays, so an account made before the Latin rule can still ask for a reset
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: EMAIL_BAD_MSG, field: "email" }, { status: 400 });
  const byEmail = emailConfigured();
  if (hit(`forgot:email:${email}`, 3, 60 * 60e3).ok) {
    after(async () => {
      try {
        const m = await db.merchant.findUnique({ where: { email }, select: { id: true, email: true, phone: true, companyName: true, name: true, suspendedAt: true } });
        if (!m) return;
        if (byEmail) {
          // a suspended account gets no link: it could not sign in afterwards anyway
          if (!m.suspendedAt) await sendResetEmail({ id: m.id, email: m.email, name: m.name });
          return;
        }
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
  return NextResponse.json({ ok: true, message: byEmail ? GENERIC_EMAIL : GENERIC });
}
