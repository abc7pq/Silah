import { NextResponse } from "next/server";
import { clearLoginGuard, consumeResetToken, loginMerchant } from "@/lib/auth";
import { passwordProblem } from "@/lib/passwordPolicy";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";

/**
 * Set a new password with a reset token (see /api/auth/forgot). The token is claimed with a conditional update inside
 * the same transaction that stores the password and bumps sessionVersion, so it works once and ends every other
 * session. The e-mail's sign-in lockout is cleared (control of the mailbox was just proven) and this browser is
 * signed in. 20 attempts per address per 15 minutes.
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const ip = hitIp(req, "reset", 20, 15 * 60e3);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  const token = String(b.token ?? "");
  const password = String(b.password ?? "");
  const weak = passwordProblem(password);
  if (weak) return NextResponse.json({ error: weak, field: "password" }, { status: 400 });
  if (b.password2 !== undefined && String(b.password2) !== password) return NextResponse.json({ error: "كلمتا المرور غير متطابقتين", field: "password2" }, { status: 400 });
  const m = await consumeResetToken(token, password);
  if (!m) return NextResponse.json({ error: "رابط إعادة التعيين غير صالح أو انتهت صلاحيته.", expired: true }, { status: 400 });
  clearLoginGuard(m.email);
  console.log("[auth] password reset completed; every other session of the account was ended");
  // round 19: a reset link proves the mailbox, not the second factor: an account with two-step sign-in signs in again
  if (m.twoFactor) return NextResponse.json({ ok: true, signIn: true });
  await loginMerchant(m.id, m.sessionVersion);
  return NextResponse.json({ ok: true });
}
