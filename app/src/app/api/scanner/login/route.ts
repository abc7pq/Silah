import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { LOCKED_MESSAGE, loginScanner, reserveLogin, SUSPENDED_MESSAGE, verifyPasswordOrDummy } from "@/lib/auth";
import { isLocked } from "@/lib/access";
import { clientIp, failedMessage, hitIp, lockedResponse, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";

const WINDOW = 15 * 60e3;

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const b = await jsonBody(req);
  // bounded: the login guard keys its in-memory slots by this string
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  const pw = String(b.password ?? "");
  // same guard as the owner login: 30 attempts per address (behind the proxy) every 15 minutes, and the password
  // lockout of lib/auth (LOGIN_GUARD, e-mail + client with an e-mail-wide ceiling) shared with the owner login
  const ip = hitIp(req, "scanner-login", 30, WINDOW);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const r = reserveLogin(email, clientIp(req));
  if (!r.ok) {
    const { body, init } = r.reason === "locked" ? lockedResponse(r.retryAfterSec) : tooMany(r.retryAfterSec);
    return NextResponse.json(body, init);
  }
  let who: { id: string; mid: string } | null = null;
  try {
    // a failed attempt always costs two bcrypt compares (dummy ones for unknown accounts): timing reveals nothing
    const mgr = await db.manager.findUnique({ where: { email } });
    if ((await verifyPasswordOrDummy(pw, mgr && mgr.active ? mgr.passwordHash : null)) && mgr) who = { id: mgr.id, mid: mgr.merchantId };
    else {
      const owner = await db.merchant.findUnique({ where: { email } });
      if ((await verifyPasswordOrDummy(pw, owner?.passwordHash)) && owner) who = { id: owner.id, mid: owner.id };
    }
  } catch (e) {
    r.settle(false);
    throw e;
  }
  if (who) {
    r.settle(true);
    const mid = who.mid;
    // round 19: an owner with two-step sign-in opens the scanner through the dashboard session (which passed the code
    // step); a password alone never opens it
    if (who.id === who.mid) {
      const o = await db.merchant.findUnique({ where: { id: who.id }, select: { twoFactor: true } });
      if (o?.twoFactor) return NextResponse.json({ error: "حسابك محمي بالتحقق بخطوتين. سجّل الدخول إلى لوحة التحكم على هذا الجهاز، ثم افتح الماسح منها.", twoFactor: true }, { status: 403 });
    }
    const acct = await db.merchant.findUnique({ where: { id: mid }, select: { suspendedAt: true, trial: true, trialEndsAt: true, paidUntil: true } });
    if (acct?.suspendedAt) return NextResponse.json({ error: SUSPENDED_MESSAGE, suspended: true }, { status: 403 });
    if (acct && isLocked(acct)) return NextResponse.json({ error: LOCKED_MESSAGE, locked: true }, { status: 403 });
    await loginScanner(who.id, who.mid);
    return NextResponse.json({ ok: true });
  }
  const f = r.settle(false);
  if (!f.ok && f.locked) {
    console.warn(`[auth] password sign-in locked for ${Math.round(f.retryAfterSec / 60)} min after repeated failures (scanner login)`);
    const { body, init } = lockedResponse(f.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const left = !f.ok && !f.locked ? f : { failures: 1, remaining: 4 };
  return NextResponse.json({ error: failedMessage("بيانات الدخول غير صحيحة أو الحساب موقوف", left), remaining: left.remaining }, { status: 401 });
}
