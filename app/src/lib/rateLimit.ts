import "server-only";

/**
 * Small in-process rate limiter for the public endpoints (owner / scanner login, kiosk exit, sign-up, leads, join,
 * feedback, the automation webhook, pass downloads). Fixed window per key, kept in memory on globalThis so HMR and route
 * bundles share one table. One Node process = one table; a multi-instance deployment needs a shared store
 * (Redis) behind the same interface, which is why callers only use `hit()` and `reset()`.
 */
type Entry = { count: number; resetAt: number };
const G = globalThis as unknown as { __silahRateLimit?: Map<string, Entry> };
const table = (): Map<string, Entry> => (G.__silahRateLimit ??= new Map());
const MAX_KEYS = 10_000;

export type RateResult = { ok: true } | { ok: false; retryAfterSec: number };

/** Count one attempt for `key`; blocked once `max` attempts were made inside the current `windowMs` window. */
export function hit(key: string, max: number, windowMs: number, now = Date.now()): RateResult {
  const t = table();
  if (t.size > MAX_KEYS) for (const [k, e] of t) if (e.resetAt <= now) t.delete(k);
  const e = t.get(key);
  if (!e || e.resetAt <= now) {
    t.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  e.count++;
  if (e.count > max) return { ok: false, retryAfterSec: Math.max(1, Math.ceil((e.resetAt - now) / 1000)) };
  return { ok: true };
}

/** True while `key` already holds `max` attempts in its current window (read-only: counts nothing). */
export function isBlocked(key: string, max: number, now = Date.now()): boolean {
  const e = table().get(key);
  return !!e && e.resetAt > now && e.count >= max;
}

/** Forget a key. */
export function reset(key: string) {
  table().delete(key);
}

/**
 * Client address behind the reverse proxy, or null when it is unknown or the loopback address.
 * `x-forwarded-for` is read from the RIGHT: the last TRUSTED_PROXY_HOPS entries (default 1) were appended by our own
 * proxies, and the entry before them is the client as the first trusted proxy saw it. Reading the first entry instead
 * would let any client prepend a made-up address and escape every per-address limit. One proxy (nginx / Caddy) → 1;
 * a CDN in front of it (Cloudflare → nginx) → 2. `x-real-ip` is only a fallback when no forwarded chain exists.
 * Next.js fills x-forwarded-for itself for direct connections ("::1" / "127.0.0.1" on localhost); the loopback address
 * returns null so local development and the e2e suite (dozens of sign-ups from one address in a few minutes) are not
 * throttled, while in production every request arrives through the proxy. Per-account limits apply either way.
 * An IPv6 client is keyed by its /64: one subscriber or server gets a whole /64 (2^64 addresses), so keying the full
 * address would let a single client walk past every per-address limit.
 */
export function clientIp(req: { headers: Pick<Headers, "get"> }): string | null {
  const hops = Math.max(1, Math.floor(Number(process.env.TRUSTED_PROXY_HOPS) || 1));
  const chain = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const forwarded = chain.length ? chain[Math.max(0, chain.length - hops)] : "";
  const ip = (forwarded || req.headers.get("x-real-ip")?.trim() || "").replace(/^::ffff:/i, "");
  if (!ip || ip === "::1" || ip === "127.0.0.1" || ip === "localhost") return null;
  return ip.includes(":") ? ipv6Prefix64(ip) : ip.slice(0, 64);
}

/** "2001:db8:1:2:aa::5" → "2001:db8:1:2::/64"; anything unparsable is returned trimmed, as before. */
export function ipv6Prefix64(ip: string): string {
  const bare = ip.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const halves = bare.split("::");
  if (halves.length > 2) return bare.slice(0, 64);
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const groups = halves.length === 2 ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return bare.slice(0, 64);
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Shorthand for the per-address check: always ok when the address is unknown (see clientIp). */
export function hitIp(req: Request, prefix: string, max: number, windowMs: number): RateResult {
  const ip = clientIp(req);
  return ip ? hit(`${prefix}:ip:${ip}`, max, windowMs) : { ok: true };
}

/**
 * Anonymous customer endpoints (per client address, loopback exempt like every hitIp limit). A shop counter or a
 * mall Wi-Fi shares one address, so the numbers leave room for a queue of real customers; the limits that cannot be
 * dodged by changing address are kept in the database (referral payout cap, ratings per card, card-link SMS per phone).
 */
export const PUBLIC_LIMITS = {
  /** joins through /join/{slug} for one card (review 2026-12-19B, L4: a café's Wi-Fi or a carrier address is shared
   *  by a whole queue; every request counts, a 409 must not become a cheap «is this number registered?» probe) */
  joinCard: { max: 40, windowMs: 10 * 60e3 },
  /** joins across all cards */
  joinAny: { max: 100, windowMs: 60 * 60e3 },
  /** ratings / feedback posts */
  feedback: { max: 20, windowMs: 60 * 60e3 },
} as const;

/** «دقيقة» / «دقيقتين» / «5 دقائق» / «15 دقيقة» for a wait in seconds, as it reads after «بعد» or «لمدة». */
export function minutesPhrase(sec: number) {
  const min = Math.max(1, Math.ceil(sec / 60));
  return min === 1 ? "دقيقة" : min === 2 ? "دقيقتين" : min <= 10 ? `${min} دقائق` : `${min} دقيقة`;
}

/** Arabic 429 body shared by the limited endpoints. */
export function tooMany(retryAfterSec: number) {
  return {
    body: { error: `محاولات كثيرة. حاول مجددًا بعد ${minutesPhrase(retryAfterSec)}.` },
    init: { status: 429, headers: { "retry-after": String(retryAfterSec) } },
  };
}

/* ---------- password lockout answers (the counting itself lives in lib/auth: reserveLogin / LOGIN_GUARD) ---------- */

/** From this failure on, the wrong-password answer says how many tries are left (LOGIN_GUARD.perClient is 5). */
const LOCKOUT_WARN_AFTER = 3;
/** How long a lock lasts, for the message (must match LOGIN_GUARD.lockMs in lib/auth). */
const LOCK_MS = 15 * 60e3;

/** 429 body for a locked account. */
export function lockedResponse(retryAfterSec: number) {
  return {
    body: { error: `تم إيقاف تسجيل الدخول مؤقتًا بعد عدة محاولات خاطئة. حاول مجددًا بعد ${minutesPhrase(retryAfterSec)}.`, locked: true },
    init: { status: 429, headers: { "retry-after": String(retryAfterSec) } },
  };
}

/** The wrong-password message, plus the tries left from the `warnAfter`-th failure on. */
export function failedMessage(base: string, f: { failures: number; remaining: number }) {
  if (f.failures < LOCKOUT_WARN_AFTER) return base;
  const left = f.remaining === 1 ? "محاولة واحدة" : f.remaining === 2 ? "محاولتان" : f.remaining <= 10 ? `${f.remaining} محاولات` : `${f.remaining} محاولة`;
  return `${base}. تبقّت لك ${left} قبل إيقاف تسجيل الدخول مؤقتًا لمدة ${minutesPhrase(LOCK_MS / 1000)}.`;
}
