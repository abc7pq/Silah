import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createResetToken, RESET_TTL_MS } from "@/lib/auth";
import { hit, hitIp, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { PUBLIC_APP_URL } from "@/lib/publicUrl";
import { logSend } from "@/lib/outbox";
import { jsonBody } from "@/lib/http";

/** The one answer, whether or not an account exists for the e-mail. */
const GENERIC = "إذا كان هذا البريد مسجّلا لدينا فستصلك خلال دقائق رسالة فيها رابط لتعيين كلمة مرور جديدة. الرابط صالح لمدة 30 دقيقة ولمرة واحدة.";

/**
 * Password reset request. Always answers GENERIC (and the same status) so it never reveals which e-mails are
 * registered; the lookup, token and message are done after the response is sent (`after`), so timing reveals
 * nothing either. Limits: 10 requests per address per hour (429), and at most 3 messages per e-mail per hour
 * (silently: the same answer is returned, no new token).
 * Delivery is log-only like every other e-mail in this project (OutboxLog, without the link); the link itself is
 * printed to the server console in development only. Links use NEXT_PUBLIC_APP_URL, never request headers (a forged
 * Host must not end up in a reset e-mail); development falls back to the request's own origin.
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
  const base = PUBLIC_APP_URL || (process.env.NODE_ENV !== "production" ? new URL(req.url).origin : "");
  if (hit(`forgot:email:${email}`, 3, 60 * 60e3).ok) {
    after(async () => {
      try {
        const m = await db.merchant.findUnique({ where: { email }, select: { id: true, email: true } });
        if (!m) return;
        const raw = await createResetToken(m.id);
        await logSend({
          merchantId: m.id,
          channel: "email",
          to: m.email,
          subject: "إعادة تعيين كلمة المرور في صِلة",
          body: `وصلنا طلب لإعادة تعيين كلمة مرور حسابك في صِلة. افتح الرابط في هذه الرسالة خلال ${Math.round(RESET_TTL_MS / 60e3)} دقيقة لتعيين كلمة مرور جديدة (لمرة واحدة). إذا لم تطلب ذلك فتجاهل هذه الرسالة وستبقى كلمة مرورك كما هي.`,
          source: "auth:reset",
        });
        if (!base) console.warn("[auth:reset] NEXT_PUBLIC_APP_URL is not set: no reset link can be built in production");
        else if (process.env.NODE_ENV !== "production") console.log(`[auth:reset] dev reset link for ${m.email}: ${base}/reset-password?token=${raw}`);
      } catch (e) {
        console.error("[auth:reset] request failed", e instanceof Error ? e.message : e);
      }
    });
  }
  return NextResponse.json({ ok: true, message: GENERIC });
}
