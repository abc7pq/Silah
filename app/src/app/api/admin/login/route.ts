import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { reserveLogin, verifyPasswordOrDummy } from "@/lib/auth";
import { adminAudit, adminConfig, lastTotpStep, rememberTotpStep, startAdminSession } from "@/lib/admin";
import { verifyTotp } from "@/lib/totp";
import { clientIp, hitIp, lockedResponse, tooMany } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";

const FAIL = "البيانات غير صحيحة";

/** Platform-owner sign-in: e-mail + password + 6-digit authenticator code, all checked in one request. */
export async function POST(req: Request) {
  const cfg = adminConfig();
  if (!cfg) return NextResponse.json({ error: "غير متاح" }, { status: 404 });
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  // 10 attempts per address every 15 minutes, plus the shared password lockout (5 wrong per client, 50 overall)
  const ip = hitIp(req, "admin-login", 10, 15 * 60e3);
  if (!ip.ok) {
    const { body, init } = tooMany(ip.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  // keyed by the e-mail TYPED: failures with any other address used to count toward the owner account's lock, so anyone
  // could lock the owner out of /admin without knowing the admin e-mail (review 2026-12-12). Per-address limits stay.
  const r = reserveLogin(`admin:${email}`, clientIp(req));
  if (!r.ok) {
    const { body, init } = r.reason === "locked" ? lockedResponse(r.retryAfterSec) : tooMany(r.retryAfterSec);
    return NextResponse.json(body, init);
  }
  let ok = false;
  let step: number | null = null;
  try {
    const a = Buffer.from(email);
    const e = Buffer.from(cfg.email);
    const emailOk = a.length === e.length && timingSafeEqual(a, e);
    // the bcrypt compare always runs, whatever the e-mail, so timing reveals nothing
    const pwOk = await verifyPasswordOrDummy(String(b.password ?? "").slice(0, 200), cfg.passwordHash);
    // Arabic-Indic / Persian digits from an Arabic keyboard count (verifyTotp normalises; review 2026-12-19B, L30)
    step = verifyTotp(cfg.totpSecret, String(b.code ?? "").slice(0, 20), { afterStep: lastTotpStep() });
    ok = emailOk && pwOk && step !== null;
  } catch (err) {
    r.settle(false);
    throw err;
  }
  if (!ok || step === null) {
    const f = r.settle(false);
    await adminAudit("login_failed", "", email ? `e-mail …${email.slice(-12)}` : "");
    if (!f.ok && f.locked) {
      console.warn("[admin] sign-in locked after repeated failures");
      const { body, init } = lockedResponse(f.retryAfterSec);
      return NextResponse.json(body, init);
    }
    return NextResponse.json({ error: FAIL }, { status: 401 });
  }
  r.settle(true);
  rememberTotpStep(step);
  await startAdminSession(cfg);
  await adminAudit("login");
  return NextResponse.json({ ok: true });
}
