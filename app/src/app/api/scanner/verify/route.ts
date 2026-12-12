import { NextResponse } from "next/server";
import { currentScanner, loginScanner, reserveLogin, verifyPassword } from "@/lib/auth";
import { clientIp, hit, lockedResponse, reset, tooMany } from "@/lib/rateLimit";
import { jsonBody } from "@/lib/http";

/**
 * Kiosk exit: accepts the password of the signed-in scanner account or the merchant owner's password.
 * The owner-password branch goes through the same login guard as the sign-in forms (reserveLogin: 5 wrong tries per
 * client, 50 per e-mail, 15-minute lock), so a manager cannot guess the owner's password here faster than at /login.
 */
export async function POST(req: Request) {
  const s = await currentScanner();
  if (!s) return NextResponse.json({ ok: false, error: "سجّل الدخول أولا" }, { status: 401 });
  // the kiosk is a shared device: 10 wrong passwords in 5 minutes (per scanner account) lock the exit for the rest of the window
  const key = `kiosk-exit:${s.merchant.id}:${s.manager?.id ?? "owner"}`;
  const limit = hit(key, 10, 5 * 60e3);
  if (!limit.ok) {
    const { body, init } = tooMany(limit.retryAfterSec);
    return NextResponse.json({ ok: false, ...body }, init);
  }
  const { password } = await jsonBody(req);
  const pw = String(password ?? "").slice(0, 200);
  let ok = !!pw && !!s.manager && (await verifyPassword(pw, s.manager.passwordHash));
  if (!ok && pw) {
    const r = reserveLogin(s.merchant.email, clientIp(req));
    if (!r.ok) {
      const { body, init } = r.reason === "locked" ? lockedResponse(r.retryAfterSec) : tooMany(r.retryAfterSec);
      return NextResponse.json({ ok: false, ...body }, init);
    }
    try {
      ok = await verifyPassword(pw, s.merchant.passwordHash);
    } finally {
      r.settle(ok);
    }
  }
  if (ok) reset(key);
  // leaving a server-side kiosk session: this device gets a normal scanner session of the same account again
  if (ok && s.kiosk) await loginScanner(s.manager?.id ?? s.merchant.id, s.merchant.id);
  return NextResponse.json(ok ? { ok: true } : { ok: false, error: "كلمة المرور غير صحيحة" });
}
