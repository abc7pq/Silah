import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createHash, timingSafeEqual } from "crypto";
import { db } from "./db";
import { encodeToken, IMPERSONATE_COOKIE, MERCHANT_COOKIE, SCANNER_COOKIE, SCANNER_OUT_COOKIE, SIGNED_IN_HINT, signFor } from "./auth";
import { clientIp } from "./rateLimit";

/**
 * Platform-owner admin area (/admin). One account, configured only through the server environment (never the database,
 * so no merchant sign-up, reset link or SQL row can become an admin):
 *   ADMIN_EMAIL               the owner's e-mail (compared lower-case)
 *   ADMIN_PASSWORD_HASH_B64   base64 of a bcrypt hash (base64 because Next expands "$" in .env files)
 *   ADMIN_TOTP_SECRET         base32 secret of the authenticator app (second factor)
 * `npm run admin:setup -- --email you@example.com` prints all three and a QR code for the app.
 * With any of them missing, every /admin page answers 404 and the login API refuses.
 */
export const ADMIN_COOKIE = "silah_admin";
export const ADMIN_SESSION_MS = 8 * 60 * 60e3;
const SECURE = process.env.NODE_ENV === "production";

export type AdminConfig = { email: string; passwordHash: string; totpSecret: string };

export function adminConfig(): AdminConfig | null {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  const b64 = process.env.ADMIN_PASSWORD_HASH_B64?.trim() ?? "";
  const totpSecret = process.env.ADMIN_TOTP_SECRET?.trim().toUpperCase().replace(/\s/g, "") ?? "";
  if (!email || !b64 || !totpSecret) return null;
  const passwordHash = Buffer.from(b64, "base64").toString("utf8");
  if (!/^\$2[aby]\$\d\d\$/.test(passwordHash)) return null;
  return { email, passwordHash, totpSecret };
}

/** Changes whenever the e-mail, password or authenticator secret changes: every session issued before ends. */
const fingerprint = (c: AdminConfig) => createHash("sha256").update(`${c.email}|${c.passwordHash}|${c.totpSecret}`).digest("base64url").slice(0, 22);

type AdminPayload = { e: string; exp: number; fp: string };

function encode(p: AdminPayload) {
  const data = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${data}.${signFor("admin", data)}`;
}

function decode(token: string | undefined): AdminPayload | null {
  if (!token) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(signFor("admin", data));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString()) as AdminPayload;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

export async function startAdminSession(c: AdminConfig) {
  const jar = await cookies();
  // SameSite=Strict: the admin cookie is never sent on a request that starts on another site, not even a top-level link
  jar.set(ADMIN_COOKIE, encode({ e: c.email, exp: Date.now() + ADMIN_SESSION_MS, fp: fingerprint(c) }), {
    httpOnly: true,
    sameSite: "strict",
    secure: SECURE,
    path: "/",
    maxAge: ADMIN_SESSION_MS / 1000,
  });
}

/** Sign the admin out. A «فتح لوحة التاجر كأنك هو» session open in this browser ends with it (it was an admin session
 *  in disguise and would otherwise outlive the admin sign-in by up to 2 hours; review 2026-12-19B, L31). Only when the
 *  marker is genuine (signed, unexpired, and this browser still holds a valid admin session, checked before the admin
 *  cookie goes): a merchant signed in on their own in this browser is left alone, and a real sign-in clears any stale
 *  marker first (`loginMerchant`). */
export async function endAdminSession() {
  const impersonating = !!(await impersonatedMerchantId());
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  if (impersonating) await stopImpersonation();
}

/** The signed-in admin's e-mail, or null. */
export async function currentAdmin(): Promise<string | null> {
  const c = adminConfig();
  if (!c) return null;
  const p = decode((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!p || p.e !== c.email || p.fp !== fingerprint(c)) return null;
  return p.e;
}

/** Pages and server actions: 404 when the admin area is not configured, the login page when not signed in. */
export async function requireAdmin(): Promise<string> {
  if (!adminConfig()) notFound();
  const a = await currentAdmin();
  if (!a) redirect("/admin/login");
  return a;
}

/** One audit row per admin action (and per sign-in attempt). Never throws: a failed log write must not undo the action. */
export async function adminAudit(action: string, target = "", detail = "") {
  let ip = "";
  try {
    ip = clientIp({ headers: await headers() }) ?? "";
  } catch {}
  await db.adminAudit.create({ data: { action, target: target.slice(0, 200), detail: detail.slice(0, 1000), ip } }).catch((e) => console.error("[admin] audit write failed", e));
}

/* ---------- TOTP replay guard (one process: the VPS runs a single `next start`) ---------- */
const G = globalThis as unknown as { __silahAdminTotpStep?: number };
export const lastTotpStep = () => G.__silahAdminTotpStep;
export const rememberTotpStep = (s: number) => {
  G.__silahAdminTotpStep = Math.max(s, G.__silahAdminTotpStep ?? 0);
};

/* ---------- open a merchant's dashboard as them ("impersonation") ---------- */

/** `IMPERSONATE_COOKIE` (lib/auth) marks the dashboard session as opened from /admin: the dashboard shows a banner with a
 *  way back, and a real sign-in or the admin sign-out removes it. */
export { IMPERSONATE_COOKIE };
export const IMPERSONATE_MS = 2 * 60 * 60e3;

/** Signs this browser into the merchant's dashboard for 2 hours (its own cookie, not a password login). */
export async function startImpersonation(m: { id: string; sessionVersion: number }) {
  const jar = await cookies();
  const exp = Date.now() + IMPERSONATE_MS;
  const opts = { httpOnly: true, sameSite: "lax" as const, secure: SECURE, path: "/", maxAge: IMPERSONATE_MS / 1000 };
  jar.set(MERCHANT_COOKIE, encodeToken({ k: "m", id: m.id, mid: m.id, exp, v: m.sessionVersion }), opts);
  jar.delete(SCANNER_COOKIE);
  jar.delete(SCANNER_OUT_COOKIE);
  const data = `${m.id}.${exp}`;
  jar.set(IMPERSONATE_COOKIE, `${data}.${signFor("admin-as", data)}`, opts);
}

/** The merchant id being viewed from /admin, when this browser has both the marker and a valid admin session. */
export async function impersonatedMerchantId(): Promise<string | null> {
  const raw = (await cookies()).get(IMPERSONATE_COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, sig] = raw.split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(signFor("admin-as", `${id}.${exp}`));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return (await currentAdmin()) ? id : null;
}

export async function stopImpersonation() {
  const jar = await cookies();
  jar.delete(MERCHANT_COOKIE);
  jar.delete(SIGNED_IN_HINT);
  jar.delete(SCANNER_COOKIE);
  jar.delete(IMPERSONATE_COOKIE);
}
