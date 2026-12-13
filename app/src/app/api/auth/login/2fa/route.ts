import { NextResponse } from "next/server";
import { loginMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { hit, hitIp, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";
import { challengedMerchant, checkSecondFactor, endChallenge, rememberDevice } from "@/lib/twoFactor";
import { backupCodesLeft } from "@/lib/twoFactorCore";

const RESTART = "انتهت مهلة الخطوة الثانية. سجّل الدخول من جديد.";

/**
 * The code step of two-step sign-in (round 19): the challenge cookie from the password step plus an authenticator code,
 * an SMS code or a backup code. Opens the dashboard session; `remember` keeps this browser trusted for 30 days.
 * 10 wrong codes per account per 15 minutes end the challenge (the password step must be passed again).
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const ip = hitIp(req, "2fa", 30, 15 * 60e3);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const m = await challengedMerchant();
  if (!m) return NextResponse.json({ error: RESTART, restart: true }, { status: 401 });
  if (!hit(`2fa-try:${m.id}`, 10, 15 * 60e3).ok) {
    await endChallenge();
    return NextResponse.json({ error: "محاولات كثيرة برمز غير صحيح. انتظر 15 دقيقة ثم سجّل الدخول من جديد.", restart: true }, { status: 429 });
  }
  const b = await jsonBody(req);
  const used = await checkSecondFactor(m, String(b.code ?? "").slice(0, 40));
  if (!used) return NextResponse.json({ error: "الرمز غير صحيح أو انتهت صلاحيته.", field: "code" }, { status: 401 });
  await endChallenge();
  if (b.remember === true) await rememberDevice(m);
  await loginMerchant(m.id, m.sessionVersion);
  if (used === "backup") {
    const after = await db.merchant.findUnique({ where: { id: m.id }, select: { backupCodes: true } });
    return NextResponse.json({ ok: true, backupLeft: backupCodesLeft(after?.backupCodes ?? "[]") });
  }
  return NextResponse.json({ ok: true });
}
