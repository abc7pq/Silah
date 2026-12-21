import "server-only";
import { cookies } from "next/headers";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "./db";
import { isLocked } from "./access";

// Session signing key. A production server without AUTH_SECRET would sign every session with a public default,
// so it refuses to start instead; development keeps a fixed key so local sessions survive restarts.
const SECRET = (() => {
  const s = process.env.AUTH_SECRET?.trim();
  if (s && s !== "change-me-to-a-long-random-string") return s;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set: generate a long random value and put it in the environment (see .env.example)");
  return "silah-dev-secret";
})();
// Cookies are HTTPS-only in production (the app is served behind TLS there); localhost development has no TLS.
const SECURE = process.env.NODE_ENV === "production";
export const MERCHANT_COOKIE = "silah_session";
export const SCANNER_COOKIE = "silah_scanner";
/** Set when someone signs out of the scanner on this browser: stops the owner's dashboard session from
 *  re-opening the scanner automatically, so the device can be handed to a manager. Its value is tied to the
 *  dashboard session that was active at sign-out, so a later sign-up / login never inherits it (and both clear it). */
export const SCANNER_OUT_COOKIE = "silah_scanner_out";
/** Readable by scripts and carries nothing but "1": lets the static landing page show «لوحة التحكم» to a signed-in
 *  owner (QA 2026-12-08). Never trusted for access; the session cookie decides. */
export const SIGNED_IN_HINT = "silah_in";
/** Marks a dashboard session opened from /admin («فتح لوحة التاجر كأنك هو»); written and read in lib/admin.ts. */
export const IMPERSONATE_COOKIE = "silah_admin_as";
const MAX_AGE = 60 * 60 * 24 * 30;

/** `v` = the account's sessionVersion when the token was issued (Merchant for "m" and for an owner "s", Manager for a
 *  manager "s"). Tokens issued before versioning have no `v` and count as 0, the column's default, so they stay valid
 *  until the first password change. */
/** kiosk: a scanner session locked to the customer-facing tablet (earn only, code lookups, masked cards; round 17C) */
type Payload = { k: "m" | "s"; id: string; mid: string; exp: number; v?: number; kiosk?: boolean };

function sign(data: string) {
  return createHmac("sha256", SECRET).update(data).digest("base64url");
}

/** HMAC with the session secret under a purpose prefix (the /admin session uses "admin"): a value signed for one
 *  purpose never verifies as another, nor as a merchant / scanner token. */
export function signFor(purpose: string, data: string) {
  return createHmac("sha256", SECRET).update(`${purpose}:${data}`).digest("base64url");
}

/** A 32-byte key derived from the session secret for one purpose (round 19 seals authenticator secrets with it). */
export const purposeKey = (purpose: string) => createHash("sha256").update(`${purpose}:${SECRET}`).digest();

export const COOKIE_SECURE = SECURE;

export function encodeToken(p: Payload) {
  const data = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function decodeToken(token: string | undefined): Payload | null {
  if (!token) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const expected = sign(data);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString()) as Payload;
    if (p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

/** Shown on owner / scanner sign-in when the right password belongs to an account suspended on /admin. */
export const SUSPENDED_MESSAGE = "هذا الحساب موقوف مؤقتًا. تواصل مع فريق صِلة لإعادة تفعيله.";
/** Shown on scanner sign-in when the account's trial / subscription is over (lib/access.ts). */
export const LOCKED_MESSAGE = "انتهت فترة التجربة أو الاشتراك لهذا النشاط، لذا توقف الماسح. يستطيع صاحب النشاط تجديد الاشتراك من لوحة التحكم.";

export const hashPassword = (pw: string) => bcrypt.hash(pw, 10);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

let dummyHash: Promise<string> | null = null;
/** Password check that costs the same whether or not the account exists: with no hash, a bcrypt compare against a
 *  throw-away hash still runs (and fails), so response time does not reveal which e-mails are registered. */
export async function verifyPasswordOrDummy(pw: string, hash: string | null | undefined) {
  if (hash) return verifyPassword(pw, hash);
  dummyHash ??= hashPassword(randomBytes(18).toString("base64url"));
  await verifyPassword(pw, await dummyHash);
  return false;
}

async function setCookie(name: string, p: Payload) {
  const jar = await cookies();
  jar.set(name, encodeToken(p), { httpOnly: true, sameSite: "lax", secure: SECURE, path: "/", maxAge: MAX_AGE });
  if (name === MERCHANT_COOKIE) jar.set(SIGNED_IN_HINT, "1", { httpOnly: false, sameSite: "lax", secure: SECURE, path: "/", maxAge: MAX_AGE });
}

/** Scanner sign-out marker for one dashboard session (empty when there is none). */
function outMarker(merchantToken: string | undefined) {
  return merchantToken ? sign(`out:${merchantToken}`).slice(0, 32) : "";
}

async function merchantVersion(merchantId: string) {
  return (await db.merchant.findUnique({ where: { id: merchantId }, select: { sessionVersion: true } }))?.sessionVersion ?? 0;
}

export async function loginMerchant(merchantId: string, sessionVersion?: number) {
  const jar = await cookies();
  // a scanner session of ANOTHER merchant (or an invalid one) on this browser must not hijack the new owner's scanner
  const sp = decodeToken(jar.get(SCANNER_COOKIE)?.value);
  if (jar.get(SCANNER_COOKIE) && (!sp || sp.k !== "s" || sp.mid !== merchantId)) jar.delete(SCANNER_COOKIE);
  // a real sign-in ends any «opened from /admin» marker left in this browser, so the admin sign-out never mistakes this
  // session for an impersonation (round 37, L31)
  jar.delete(IMPERSONATE_COOKIE);
  const v = sessionVersion ?? (await merchantVersion(merchantId));
  await setCookie(MERCHANT_COOKIE, { k: "m", id: merchantId, mid: merchantId, exp: Date.now() + MAX_AGE * 1000, v });
  jar.delete(SCANNER_OUT_COOKIE);
}

/** Re-issue THIS browser's dashboard session at a new sessionVersion (after a password change bumped it), so the
 *  person who changed the password stays signed in while every other session of the account ends. */
export async function refreshMerchantSession(merchantId: string, sessionVersion: number) {
  await setCookie(MERCHANT_COOKIE, { k: "m", id: merchantId, mid: merchantId, exp: Date.now() + MAX_AGE * 1000, v: sessionVersion });
}

/** Scanner session: managerId, or the owner (id === mid) when the merchant logs in to the scanner.
 *  The token carries that account's current sessionVersion (read here, so callers need not pass it). */
export async function loginScanner(id: string, merchantId: string, opts: { kiosk?: boolean } = {}) {
  const v =
    id === merchantId
      ? await merchantVersion(merchantId)
      : ((await db.manager.findUnique({ where: { id }, select: { sessionVersion: true } }))?.sessionVersion ?? 0);
  await setCookie(SCANNER_COOKIE, { k: "s", id, mid: merchantId, exp: Date.now() + MAX_AGE * 1000, v, ...(opts.kiosk ? { kiosk: true } : {}) });
  const jar = await cookies();
  jar.delete(SCANNER_OUT_COOKIE);
  // a kiosk tablet must not keep the owner's dashboard open behind the kiosk (a customer could reach it)
  if (opts.kiosk) {
    jar.delete(MERCHANT_COOKIE);
    jar.delete(SIGNED_IN_HINT);
  }
}

/** Signing out of the scanner never touches the dashboard session; it only stops the owner fallback below
 *  (for the current dashboard session) so the scanner shows its login form, ready for a manager. Signing out of
 *  the dashboard also ends the owner fallback (a separate scanner sign-in, if any, is kept). */
export async function logout(name: string) {
  const jar = await cookies();
  jar.delete(name);
  if (name === MERCHANT_COOKIE) jar.delete(SIGNED_IN_HINT);
  if (name === SCANNER_COOKIE) {
    const marker = outMarker(jar.get(MERCHANT_COOKIE)?.value);
    if (marker) jar.set(SCANNER_OUT_COOKIE, marker, { httpOnly: true, sameSite: "lax", secure: SECURE, path: "/", maxAge: MAX_AGE });
    else jar.delete(SCANNER_OUT_COOKIE);
  }
}

/**
 * The signed-in merchant owner, INCLUDING an account whose trial / subscription ended (locked, lib/access.ts). Only the
 * subscribe page (/billing) and its two actions (ask to subscribe, enter an activation code) use this; everything else
 * goes through currentMerchant(), which refuses a locked account.
 */
export async function sessionMerchant() {
  const p = decodeToken((await cookies()).get(MERCHANT_COOKIE)?.value);
  if (!p || p.k !== "m") return null;
  const m = await db.merchant.findUnique({ where: { id: p.id } });
  // a password change / reset bumps sessionVersion: every token issued before it stops working
  if (!m || (p.v ?? 0) !== m.sessionVersion) return null;
  // suspended on /admin by the platform owner: no dashboard (suspending also bumps sessionVersion)
  if (m.suspendedAt) return null;
  return m;
}

/** The signed-in merchant owner, or null — also null when the account is locked (trial / subscription over), so every
 *  dashboard action and API route refuses it without a check of its own. */
export async function currentMerchant() {
  const m = await sessionMerchant();
  return m && !isLocked(m) ? m : null;
}

/** Dashboard pages and actions: a locked account goes to the subscribe page, a missing session to sign-in. */
export async function requireMerchant() {
  const m = await sessionMerchant();
  if (!m) redirect("/login");
  if (isLocked(m)) redirect("/billing");
  return m;
}

/** Resolve a scanner identity; null when the manager / merchant no longer exists, the manager is inactive, or the
 *  token's session version `v` is older than the account's (password changed / reset since it was issued). */
async function scannerUser(id: string, mid: string, v: number | undefined) {
  const merchant = await db.merchant.findUnique({ where: { id: mid } });
  // suspended on /admin, or trial / subscription over (locked): the scanner refuses every user of the account
  if (!merchant || merchant.suspendedAt || isLocked(merchant)) return null;
  if (id === mid) {
    if ((v ?? 0) !== merchant.sessionVersion) return null;
    return {
      merchant,
      manager: null,
      kiosk: false,
      role: "owner" as const,
      // the owner's real name (sign-up "name"), falling back to the business name
      name: merchant.name.trim() || merchant.companyName.trim() || "المالك",
      locationName: merchant.companyName,
    };
  }
  const manager = await db.manager.findUnique({ where: { id }, include: { location: true } });
  if (!manager || !manager.active || manager.merchantId !== merchant.id || (v ?? 0) !== manager.sessionVersion) return null;
  return { merchant, manager, kiosk: false, role: "manager" as const, name: manager.name, locationName: manager.location?.name ?? merchant.companyName };
}

export type ScannerUser = NonNullable<Awaited<ReturnType<typeof scannerUser>>>;

/**
 * Who is using the scanner: the scanner session (a manager, or the owner who signed in there), otherwise the
 * owner's dashboard session, so an owner who is already signed in opens the scanner directly. Managers have
 * no dashboard session and still sign in. A scanner session that is no longer valid (manager deleted or
 * deactivated, merchant gone) or that belongs to ANOTHER merchant than the dashboard session falls back to the
 * owner. The fallback is off after a scanner sign-out made during the same dashboard session on this browser.
 */
export async function currentScanner(): Promise<ScannerUser | null> {
  const jar = await cookies();
  const mTok = jar.get(MERCHANT_COOKIE)?.value;
  const mp = decodeToken(mTok);
  const owner = mp && mp.k === "m" ? mp : null;
  const sp = decodeToken(jar.get(SCANNER_COOKIE)?.value);
  // a kiosk session stands alone: never the owner's dashboard session behind it, and nothing when it is no longer valid
  if (sp && sp.k === "s" && sp.kiosk) {
    const s = await scannerUser(sp.id, sp.mid, sp.v);
    return s ? { ...s, kiosk: true } : null;
  }
  if (sp && sp.k === "s" && (!owner || sp.mid === owner.id)) {
    const s = await scannerUser(sp.id, sp.mid, sp.v);
    if (s) return s;
  }
  if (!owner) return null;
  const out = jar.get(SCANNER_OUT_COOKIE)?.value;
  if (out && out === outMarker(mTok)) return null;
  return scannerUser(owner.id, owner.id, owner.v);
}

/** The merchant OWNER behind the current dashboard session, or behind a scanner session signed in with the owner's
 *  own credentials (managers never qualify). Lets owner-only actions offered on the scanner (card activation) work. */
export async function currentOwner() {
  const m = await currentMerchant();
  if (m) return m;
  const s = await currentScanner();
  // a kiosk is the customer-facing tablet: earn only, never the owner, even when the owner started it
  // (review 2026-12-21C, AUTHZ-2: card activate / pause and geocode authorise on this)
  return s && s.role === "owner" && !s.kiosk ? s.merchant : null;
}

/* ---------- password sign-in guard (owner login + scanner login) ---------- */

/**
 * Lockout keyed by e-mail + client, with a higher e-mail-wide ceiling:
 * - per client (the address from `clientIp`, which reads x-forwarded-for from the trusted right end; "local" when
 *   unknown / loopback): `perClient` wrong passwords within `windowMs` lock password sign-in for that e-mail FROM THAT
 *   CLIENT for `lockMs`, even with the right password. Someone guessing from elsewhere only locks themselves out, so
 *   the owner can still sign in from their own shop or phone.
 * - per e-mail, across all clients: `perEmail` wrong passwords within `windowMs` lock the e-mail everywhere for
 *   `lockMs`. This caps distributed guessing (many addresses); locking the owner out this way takes ~10 distinct
 *   addresses every 15 minutes instead of one.
 * The attempt is RESERVED before the password is checked (one synchronous step: check + count in flight), so parallel
 * requests can never get more guesses than the limit: a request that would exceed it while others are still being
 * checked is refused at once. A correct password clears that client's count (not the e-mail-wide one).
 * Counters are kept in memory on globalThis (one table per Node process, shared by HMR / route bundles), like
 * lib/rateLimit; a multi-instance deployment needs a shared store behind the same two functions.
 * Keyed by the e-mail typed whether or not the account exists, so the answers never reveal registered addresses.
 */
export const LOGIN_GUARD = { perClient: 5, perEmail: 50, windowMs: 15 * 60e3, lockMs: 15 * 60e3 } as const;

type Slot = { fails: number; windowEnd: number; lockUntil: number; inflight: number };
const GG = globalThis as unknown as { __silahLoginGuard?: Map<string, Slot> };
const slots = (): Map<string, Slot> => (GG.__silahLoginGuard ??= new Map());

function slot(key: string, now: number): Slot {
  const t = slots();
  if (t.size > 10_000) for (const [k, s] of t) if (!s.inflight && s.lockUntil <= now && s.windowEnd <= now) t.delete(k);
  let s = t.get(key);
  if (!s) t.set(key, (s = { fails: 0, windowEnd: 0, lockUntil: 0, inflight: 0 }));
  if (s.windowEnd && s.windowEnd <= now) {
    s.fails = 0;
    s.windowEnd = 0;
  }
  return s;
}

const normEmail = (email: string) => email.trim().toLowerCase();
const emailKey = (email: string) => `e:${normEmail(email)}`;
const clientKey = (email: string, client: string | null) => `c:${normEmail(email)}|${client || "local"}`;
const secsLeft = (until: number, now: number) => Math.max(1, Math.ceil((until - now) / 1000));

export type LoginSettle = { ok: true } | { ok: false; locked: true; retryAfterSec: number } | { ok: false; locked: false; failures: number; remaining: number };
export type LoginReservation =
  | { ok: true; settle: (success: boolean) => LoginSettle }
  /** locked: an active lock (show the lock message); busy: other attempts for this e-mail are still being checked */
  | { ok: false; reason: "locked" | "busy"; retryAfterSec: number };

/** Reserve one password attempt for `email` from `client` (see LOGIN_GUARD). Call `settle()` exactly once with the
 *  outcome (use try/finally: an unsettled reservation keeps counting as in flight). */
export function reserveLogin(email: string, client: string | null, now = Date.now()): LoginReservation {
  const e = slot(emailKey(email), now);
  const c = slot(clientKey(email, client), now);
  const lockUntil = Math.max(e.lockUntil, c.lockUntil);
  if (lockUntil > now) return { ok: false, reason: "locked", retryAfterSec: secsLeft(lockUntil, now) };
  if (c.fails + c.inflight >= LOGIN_GUARD.perClient || e.fails + e.inflight >= LOGIN_GUARD.perEmail) return { ok: false, reason: "busy", retryAfterSec: 5 };
  c.inflight++;
  e.inflight++;
  let done = false;
  return {
    ok: true,
    settle(success: boolean): LoginSettle {
      if (done) return { ok: true };
      done = true;
      c.inflight = Math.max(0, c.inflight - 1);
      e.inflight = Math.max(0, e.inflight - 1);
      const at = Date.now();
      if (success) {
        c.fails = 0;
        c.windowEnd = 0;
        return { ok: true };
      }
      for (const s of [c, e]) {
        if (s.windowEnd && s.windowEnd <= at) s.fails = 0;
        if (!s.fails) s.windowEnd = at + LOGIN_GUARD.windowMs;
        s.fails++;
      }
      let locked = false;
      if (e.fails >= LOGIN_GUARD.perEmail) {
        Object.assign(e, { fails: 0, windowEnd: 0, lockUntil: at + LOGIN_GUARD.lockMs });
        console.warn(`[auth] password sign-in locked for every client for ${LOGIN_GUARD.lockMs / 60e3} min: ${LOGIN_GUARD.perEmail} failures for one e-mail`);
        locked = true;
      }
      if (c.fails >= LOGIN_GUARD.perClient) {
        Object.assign(c, { fails: 0, windowEnd: 0, lockUntil: at + LOGIN_GUARD.lockMs });
        locked = true;
      }
      if (locked) return { ok: false, locked: true, retryAfterSec: Math.ceil(LOGIN_GUARD.lockMs / 1000) };
      return { ok: false, locked: false, failures: c.fails, remaining: LOGIN_GUARD.perClient - c.fails };
    },
  };
}

/** Forget every counter and lock for an e-mail (after a password reset proved control of the mailbox). */
export function clearLoginGuard(email: string) {
  const t = slots();
  // the plain key (/login, the scanner login) and the kiosk-exit key (round 36 L21, `kiosk:<e-mail>`): a password reset
  // or the admin's reset frees both
  const names = [email, `kiosk:${normEmail(email)}`];
  const exact = new Set(names.map(emailKey));
  const prefixes = names.map((n) => `c:${normEmail(n)}|`);
  for (const k of [...t.keys()]) if (exact.has(k) || prefixes.some((p) => k.startsWith(p))) t.delete(k);
}

/* ---------- password reset tokens (AuthToken kind "reset") ---------- */

export const RESET_TTL_MS = 30 * 60e3;
/** Only this SHA-256 of the token is stored; the token itself exists only in the link that is sent. */
export const hashAuthToken = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** New single-use reset token for a merchant (32 random bytes, 30 minutes). Earlier unused reset tokens of the same
 *  merchant are retired, so only the latest link works; rows expired for more than a day are deleted. */
export const createResetToken = (merchantId: string) => createAuthToken(merchantId, "reset", RESET_TTL_MS);

async function createAuthToken(merchantId: string, kind: "reset" | "verify", ttlMs: number) {
  const raw = randomBytes(32).toString("base64url");
  const now = new Date();
  await db.$transaction([
    db.authToken.deleteMany({ where: { merchantId, expiresAt: { lt: new Date(now.getTime() - 864e5) } } }),
    db.authToken.updateMany({ where: { merchantId, kind, usedAt: null }, data: { usedAt: now } }),
    db.authToken.create({ data: { merchantId, kind, tokenHash: hashAuthToken(raw), expiresAt: new Date(now.getTime() + ttlMs) } }),
  ]);
  return raw;
}

/**
 * Retire a merchant's unused links (both kinds by default): a reset or confirmation link sent before the e-mail, the
 * password or the sign-in factor changed must not work after it (review 2026-12-21C, AUTHZ-1). Returns the Prisma
 * promise, so a caller can put it in the same `$transaction([...])` as the change itself.
 */
export function retireAuthTokens(merchantId: string, kinds: ("reset" | "verify")[] = ["reset", "verify"]) {
  return db.authToken.updateMany({ where: { merchantId, usedAt: null, kind: { in: kinds } }, data: { usedAt: new Date() } });
}

/** The unused, unexpired reset token row for a raw token, or null. */
export async function findResetToken(raw: string) {
  if (!raw || raw.length > 200) return null;
  const t = await db.authToken.findUnique({ where: { tokenHash: hashAuthToken(raw) } });
  if (!t || t.kind !== "reset" || t.usedAt || t.expiresAt <= new Date()) return null;
  return t;
}

/**
 * Use a reset token: in one transaction, claim it (conditional update: only one request can win), set the new
 * password, bump sessionVersion (every existing dashboard and owner scanner session ends) and retire the merchant's
 * other reset tokens. Returns the merchant (id, e-mail, new sessionVersion) or null when the token is not valid.
 */
export async function consumeResetToken(raw: string, newPassword: string) {
  const t = await findResetToken(raw);
  if (!t) return null;
  const passwordHash = await hashPassword(newPassword);
  return db.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.authToken.updateMany({ where: { id: t.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (claimed.count !== 1) return null;
    const m = await tx.merchant.update({
      where: { id: t.merchantId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
      select: { id: true, email: true, sessionVersion: true, twoFactor: true },
    });
    await tx.authToken.updateMany({ where: { merchantId: t.merchantId, kind: "reset", usedAt: null }, data: { usedAt: now } });
    return m;
  });
}

/* ---------- e-mail confirmation tokens (AuthToken kind "verify", round 18) ---------- */

export const VERIFY_TTL_HOURS = 72;

/** New single-use confirmation token (72 hours); only the latest link of a merchant works. */
export const createVerifyToken = (merchantId: string) => createAuthToken(merchantId, "verify", VERIFY_TTL_HOURS * 3600e3);

/**
 * Use a confirmation token: claim it (conditional update, one winner) and set Merchant.emailVerifiedAt if not set yet.
 * Returns "ok", "already" (the account was confirmed before: a second click on an old link is not an error for the
 * reader) or null when the token is unknown, used or expired. Confirming needs no session: the link proves the mailbox.
 */
export async function consumeVerifyToken(raw: string): Promise<"ok" | "already" | null> {
  if (!raw || raw.length > 200) return null;
  const t = await db.authToken.findUnique({ where: { tokenHash: hashAuthToken(raw) } });
  if (!t || t.kind !== "verify") return null;
  const m = await db.merchant.findUnique({ where: { id: t.merchantId }, select: { emailVerifiedAt: true } });
  if (!m) return null;
  if (t.usedAt || t.expiresAt <= new Date()) return m.emailVerifiedAt ? "already" : null;
  return db.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.authToken.updateMany({ where: { id: t.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (claimed.count !== 1) return m.emailVerifiedAt ? "already" : null;
    await tx.merchant.updateMany({ where: { id: t.merchantId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
    await tx.authToken.updateMany({ where: { merchantId: t.merchantId, kind: "verify", usedAt: null }, data: { usedAt: now } });
    return m.emailVerifiedAt ? "already" : "ok";
  });
}
