import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loginMerchant, reserveLogin, SUSPENDED_MESSAGE, verifyPasswordOrDummy } from "@/lib/auth";
import { clientIp, failedMessage, hitIp, lockedResponse, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";
import { isTrustedDevice, sendLoginSms, smsUsable, startChallenge } from "@/lib/twoFactor";
import { phoneHint } from "@/lib/sms";

const WINDOW = 15 * 60e3;

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const b = await jsonBody(req);
  // bounded: the login guard keys its in-memory slots by this string
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  // brute-force guard: 30 attempts per address (behind the proxy; skipped on loopback) every 15 minutes, and the
  // password lockout of lib/auth (LOGIN_GUARD): 5 wrong passwords lock this e-mail for this client, 50 lock it for all
  const ip = hitIp(req, "login", 30, WINDOW);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const r = reserveLogin(email, clientIp(req));
  if (!r.ok) {
    const { body, init } = r.reason === "locked" ? lockedResponse(r.retryAfterSec) : tooMany(r.retryAfterSec);
    return NextResponse.json(body, init);
  }
  let m;
  let ok = false;
  try {
    m = await db.merchant.findUnique({ where: { email } });
    // unknown e-mail: a dummy bcrypt compare still runs, so timing does not reveal registered addresses
    ok = await verifyPasswordOrDummy(String(b.password ?? ""), m?.passwordHash);
  } catch (e) {
    r.settle(false); // never leave the reservation in flight
    throw e;
  }
  if (!ok || !m) {
    const f = r.settle(false);
    if (!f.ok && f.locked) {
      console.warn(`[auth] password sign-in locked for ${Math.round(f.retryAfterSec / 60)} min after repeated failures (owner login)`);
      const { body, init } = lockedResponse(f.retryAfterSec);
      return NextResponse.json(body, init);
    }
    const left = !f.ok && !f.locked ? f : { failures: 1, remaining: 4 };
    return NextResponse.json({ error: failedMessage("البريد أو كلمة المرور غير صحيحة", left), remaining: left.remaining }, { status: 401 });
  }
  r.settle(true);
  if (m.suspendedAt) return NextResponse.json({ error: SUSPENDED_MESSAGE, suspended: true }, { status: 403 });
  // round 19: with two-step sign-in on (and this browser not remembered) the password opens no session yet; the code
  // step (api/auth/login/2fa) does. An SMS account gets its code now.
  if (m.twoFactor && !(await isTrustedDevice(m))) {
    await startChallenge(m);
    const sms = m.twoFactor === "sms" ? await sendLoginSms(m) : undefined;
    return NextResponse.json({ twoFactor: m.twoFactor, sms, smsUsable: smsUsable(m), phoneHint: m.twoFactor === "sms" ? phoneHint(m.phone) : undefined });
  }
  await loginMerchant(m.id, m.sessionVersion);
  return NextResponse.json({ ok: true });
}
