import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "crypto";

/**
 * Pure helpers of two-step sign-in (round 19), testable without a database: backup codes and secret sealing.
 * The server side (cookies, database) is lib/twoFactor.ts.
 */

export const BACKUP_CODE_COUNT = 10;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L: read aloud or copied by hand

/** "K7QM-3XTP": 8 characters from a 31-letter alphabet (~40 bits), one-time. */
export function newBackupCode() {
  let s = "";
  // at least one letter: an all-digit code would be read as an authenticator / SMS code
  while (!/[A-Z]/.test(s)) {
    s = "";
    for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

/** Upper case, no spaces or dashes, Arabic-Indic digits made Latin: what the owner typed, ready to hash. */
export function normBackupCode(code: string) {
  return String(code ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .toUpperCase()
    .replace(/[\s-]/g, "");
}

export const looksLikeBackupCode = (code: string) => /^[A-Z0-9]{8}$/.test(normBackupCode(code)) && /[A-Z]/.test(normBackupCode(code));

export const hashBackupCode = (code: string) => createHash("sha256").update(`silah-backup:${normBackupCode(code)}`).digest("hex");

/** The plain codes (shown once) and the JSON of their hashes (stored). */
export function makeBackupCodes(n = BACKUP_CODE_COUNT) {
  const codes = Array.from({ length: n }, newBackupCode);
  return { codes, stored: JSON.stringify(codes.map(hashBackupCode)) };
}

/** The stored JSON without `code`'s hash, or null when `code` is not one of the unused codes. */
export function spendBackupCode(stored: string, code: string): string | null {
  let list: unknown;
  try {
    list = JSON.parse(stored || "[]");
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const h = hashBackupCode(code);
  const i = list.indexOf(h);
  if (i < 0) return null;
  return JSON.stringify(list.filter((_, j) => j !== i));
}

export function backupCodesLeft(stored: string) {
  try {
    const l = JSON.parse(stored || "[]");
    return Array.isArray(l) ? l.length : 0;
  } catch {
    return 0;
  }
}

/** AES-256-GCM: "v1.<iv>.<tag>.<ciphertext>" (base64url). */
export function seal(key: Buffer, plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** The plain text, or null when the value was not sealed with this key (or was changed). */
export function unseal(key: Buffer, sealed: string): string | null {
  const [v, iv, tag, ct] = String(sealed ?? "").split(".");
  if (v !== "v1" || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
