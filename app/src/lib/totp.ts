import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { latinDigits } from "./digits";

/**
 * TOTP (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), the codes Google Authenticator, Microsoft Authenticator,
 * 1Password and similar apps show. Used as the second factor of the platform-owner login on /admin.
 * Pure: no database, no Next imports, so tests/unit can load it directly.
 */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_STEP_SEC = 30;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** Decodes base32 (case, spaces and "=" padding ignored); null on any other character. */
export function base32Decode(s: string): Buffer | null {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) return null;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret: 20 bytes (160 bits, the RFC 4226 recommendation), base32. */
export const newTotpSecret = () => base32Encode(randomBytes(20));

/** The code for one time step (counter). `digits` 6 by default. */
export function hotp(key: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", key).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export const totpStep = (now = Date.now()) => Math.floor(now / 1000 / TOTP_STEP_SEC);

export function totp(secret: string, now = Date.now(), digits = 6): string {
  const key = base32Decode(secret);
  if (!key || !key.length) throw new Error("bad TOTP secret");
  return hotp(key, totpStep(now), digits);
}

/**
 * The time step `code` matches, or null. Accepts one step either side (a phone clock 30 s off still works).
 * `afterStep`: steps at or before it are refused, so a code that was already used cannot be replayed.
 * Arabic-Indic / Persian digits (an Arabic keyboard) count as 0–9 (round 37, review 2026-12-19B L30).
 */
export function verifyTotp(secret: string, code: string, opts: { now?: number; afterStep?: number; window?: number } = {}): number | null {
  const key = base32Decode(secret);
  const c = latinDigits(code).replace(/\s/g, "");
  if (!key || !key.length || !/^\d{6}$/.test(c)) return null;
  const cur = totpStep(opts.now);
  const w = opts.window ?? 1;
  let match: number | null = null;
  for (let s = cur - w; s <= cur + w; s++) {
    // compare every candidate (no early exit) so timing does not say which step matched
    const ok = timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(c));
    if (ok && match === null && (opts.afterStep === undefined || s > opts.afterStep)) match = s;
  }
  return match;
}

/** otpauth:// link for the authenticator app (what the QR code holds). */
export function otpauthUrl(secret: string, account: string, issuer = "Silah Admin") {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_STEP_SEC}`;
}
