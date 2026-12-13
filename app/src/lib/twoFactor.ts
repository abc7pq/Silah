import "server-only";
import { cookies } from "next/headers";
import { timingSafeEqual } from "crypto";
import { db } from "./db";
import { COOKIE_SECURE, purposeKey, signFor } from "./auth";
import { seal, unseal, spendBackupCode, looksLikeBackupCode } from "./twoFactorCore";
import { verifyTotp } from "./totp";
import { checkSmsCode, isSaudiMobile, sendSmsCode, smsConfigured, type SmsSend } from "./sms";
import { hit } from "./rateLimit";

/**
 * Two-step sign-in for business owners (round 19, owner decision 4: optional, encouraged). Second factor: an
 * authenticator app (TOTP, free, the main option) or an SMS code to the owner's confirmed Saudi mobile (Twilio Verify),
 * plus 10 one-time backup codes. Staff scanner logins are unchanged.
 *
 * Sign-in: the password step (api/auth/login) does not open a session when 2FA is on; it sets CHALLENGE_COOKIE (signed,
 * 10 minutes, tied to the account's sessionVersion and twoFactorVersion) and the code step (api/auth/login/2fa) opens
 * the session. «تذكّر هذا الجهاز 30 يومًا» sets TRUST_COOKIE: that browser skips the code step until twoFactorVersion
 * moves (2FA turned off or reset, "sign out everywhere").
 */

export const CHALLENGE_COOKIE = "silah_2fa";
export const TRUST_COOKIE = "silah_2fa_trust";
const CHALLENGE_MS = 10 * 60e3;
export const TRUST_DAYS = 30;

type TwoFactorOwner = { id: string; twoFactor: string; totpSecret: string; totpLastStep: number; backupCodes: string; twoFactorVersion: number; sessionVersion: number; phone: string; phoneVerifiedAt: Date | null };

const totpKey = () => purposeKey("totp-secret");
export const sealTotpSecret = (secret: string) => seal(totpKey(), secret);
export const openTotpSecret = (sealed: string) => unseal(totpKey(), sealed);

/* ---------- signed cookies ---------- */

function pack(purpose: string, payload: object) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${signFor(purpose, data)}`;
}

function unpack<T extends { exp: number }>(purpose: string, value: string | undefined): T | null {
  const [data, sig] = String(value ?? "").split(".");
  if (!data || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(signFor(purpose, data));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString()) as T;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

type Challenge = { id: string; v: number; tf: number; exp: number };
type Trust = { id: string; tf: number; exp: number };

/** Whether this browser was remembered for this account (and nothing reset 2FA since). */
export async function isTrustedDevice(m: Pick<TwoFactorOwner, "id" | "twoFactorVersion">) {
  const t = unpack<Trust>("2fa-trust", (await cookies()).get(TRUST_COOKIE)?.value);
  return !!t && t.id === m.id && t.tf === m.twoFactorVersion;
}

export async function rememberDevice(m: Pick<TwoFactorOwner, "id" | "twoFactorVersion">) {
  (await cookies()).set(TRUST_COOKIE, pack("2fa-trust", { id: m.id, tf: m.twoFactorVersion, exp: Date.now() + TRUST_DAYS * 864e5 }), {
    httpOnly: true, sameSite: "lax", secure: COOKIE_SECURE, path: "/", maxAge: TRUST_DAYS * 86400,
  });
}

export async function startChallenge(m: Pick<TwoFactorOwner, "id" | "sessionVersion" | "twoFactorVersion">) {
  (await cookies()).set(CHALLENGE_COOKIE, pack("2fa-challenge", { id: m.id, v: m.sessionVersion, tf: m.twoFactorVersion, exp: Date.now() + CHALLENGE_MS }), {
    httpOnly: true, sameSite: "strict", secure: COOKIE_SECURE, path: "/api/auth", maxAge: CHALLENGE_MS / 1000,
  });
}

export async function endChallenge() {
  (await cookies()).set(CHALLENGE_COOKIE, "", { httpOnly: true, sameSite: "strict", secure: COOKIE_SECURE, path: "/api/auth", maxAge: 0 });
}

/** The merchant waiting at the code step, or null (no challenge, expired, or the account changed since). */
export async function challengedMerchant() {
  const c = unpack<Challenge>("2fa-challenge", (await cookies()).get(CHALLENGE_COOKIE)?.value);
  if (!c) return null;
  const m = await db.merchant.findUnique({ where: { id: c.id } });
  if (!m || m.suspendedAt || !m.twoFactor || m.sessionVersion !== c.v || m.twoFactorVersion !== c.tf) return null;
  return m;
}

/* ---------- codes ---------- */

/** Whether the account's SMS option can work right now (Twilio configured, a confirmed Saudi mobile). */
export const smsUsable = (m: Pick<TwoFactorOwner, "phone" | "phoneVerifiedAt">) => smsConfigured() && !!m.phoneVerifiedAt && isSaudiMobile(m.phone);

/** Text a sign-in code: 5 per account per hour, 3 per number per 10 minutes. */
export async function sendLoginSms(m: Pick<TwoFactorOwner, "id" | "phone" | "phoneVerifiedAt">): Promise<SmsSend | "limited"> {
  if (!smsUsable(m)) return "unavailable";
  if (!hit(`2fa-sms:${m.id}`, 5, 60 * 60e3).ok || !hit(`sms-to:${m.phone}`, 3, 10 * 60e3).ok) return "limited";
  return sendSmsCode(m.phone, m.id, "sms:2fa");
}

export type FactorUsed = "totp" | "sms" | "backup";

/**
 * Check a second-step code for the account: a backup code (used up), otherwise the account's method (an authenticator
 * code is accepted once: totpLastStep; an SMS code is checked by Twilio). Both writes are conditional, so two requests
 * racing with the same code cannot both pass.
 */
export async function checkSecondFactor(m: TwoFactorOwner, code: string): Promise<FactorUsed | null> {
  const c = String(code ?? "").trim();
  if (!c) return null;
  if (looksLikeBackupCode(c)) {
    const rest = spendBackupCode(m.backupCodes, c);
    if (rest === null) return null;
    const u = await db.merchant.updateMany({ where: { id: m.id, backupCodes: m.backupCodes }, data: { backupCodes: rest } });
    return u.count === 1 ? "backup" : null;
  }
  const digits = c.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\s/g, "");
  if (m.twoFactor === "totp") {
    const secret = openTotpSecret(m.totpSecret);
    if (!secret) return null;
    const step = verifyTotp(secret, digits, { afterStep: m.totpLastStep });
    if (step === null) return null;
    const u = await db.merchant.updateMany({ where: { id: m.id, totpLastStep: { lt: step } }, data: { totpLastStep: step } });
    return u.count === 1 ? "totp" : null;
  }
  if (m.twoFactor === "sms") return (await checkSmsCode(m.phone, digits)) ? "sms" : null;
  return null;
}
