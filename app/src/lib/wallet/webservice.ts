// Helpers for the Apple Wallet web service (https://developer.apple.com/documentation/walletpasses/adding_a_web_service_to_update_passes).
// Wallet calls us with "Authorization: ApplePass <authenticationToken>" (the token we put into pass.json).
import { createHash, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { normalizeSerial, safeDecode } from "@/lib/ids";
import { appleConfig } from "./env";

/** Route params arrive decoded; a stray "%" in the URL must be a 401/404, not a URIError 500 (shared with the pass routes). */
export { safeDecode };

const same = (a: string, b: string) => a.length === b.length && a.length > 0 && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The customer card for a Wallet request, or null when the pass type / token do not match. */
export async function authorizedPass(req: Request, passType: string, serial: string) {
  const cfg = appleConfig();
  if (!cfg || passType !== cfg.passTypeId) return null;
  const m = /^ApplePass\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const cc = await db.customerCard.findUnique({ where: { code: normalizeSerial(safeDecode(serial)) }, include: { card: true } });
  if (!cc || !same(cc.walletToken, m[1])) return null;
  return cc;
}

/** sha256 of a pass's web-service token: VoidedPass keeps only this, never the token itself. */
export const passTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** How long a voided pass is kept for iPhones that ask after the delete (round 17C). */
export const VOIDED_PASS_KEEP_DAYS = 30;

/** A deleted card's voided pass for a Wallet request (same pass type + token), or null. */
export async function voidedPassFor(req: Request, passType: string, serial: string) {
  const cfg = appleConfig();
  if (!cfg || passType !== cfg.passTypeId) return null;
  const m = /^ApplePass\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const v = await db.voidedPass.findUnique({ where: { serial: normalizeSerial(safeDecode(serial)) } });
  if (!v || v.passTypeId !== passType || !same(v.tokenHash, passTokenHash(m[1]))) return null;
  return v;
}

/** The devices a voided pass still has: [{ d: deviceLibraryId, t: pushToken }]. */
export function voidedDevices(devices: string): { d: string; t: string }[] {
  try {
    const a = JSON.parse(devices);
    return Array.isArray(a) ? a.filter((x) => x && typeof x.d === "string" && typeof x.t === "string") : [];
  } catch {
    return [];
  }
}

/** Operations log rows are kept this long (the dashboard shows the latest dozen; the rest is for debugging). */
export const WALLET_LOG_KEEP_DAYS = 60;
const gl = globalThis as unknown as { __silahWalletLogWrites?: number };

export function walletLog(customerCardId: string, provider: "apple" | "google", action: string, ok: boolean, status: number, detail = "") {
  // every ~250th write prunes rows older than WALLET_LOG_KEEP_DAYS (no separate job to schedule)
  gl.__silahWalletLogWrites = (gl.__silahWalletLogWrites ?? 0) + 1;
  if (gl.__silahWalletLogWrites % 250 === 0) void pruneWalletLogs();
  return db.walletSyncLog.create({ data: { customerCardId, provider, action, ok, status, detail: detail.slice(0, 500) } }).catch(() => null);
}

export async function pruneWalletLogs(keepDays = WALLET_LOG_KEEP_DAYS) {
  const r = await db.walletSyncLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - keepDays * 864e5) } } }).catch(() => ({ count: 0 }));
  return r.count;
}

/** Whole-second comparison: HTTP dates have no milliseconds. */
export function notModifiedSince(lastModified: Date, ifModifiedSince: string | null) {
  if (!ifModifiedSince) return false;
  const since = Date.parse(ifModifiedSince);
  return Number.isFinite(since) && Math.floor(lastModified.getTime() / 1000) * 1000 <= since;
}
