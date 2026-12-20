import "server-only";
import { db } from "@/lib/db";
import { normalizeSerial, safeDecode } from "@/lib/ids";
import { guardSerial } from "@/lib/serialGuard";
import { STAMP_EARN_KINDS, stampLife, type CardConfig, type StampLifeInfo } from "@/lib/cardModel";

/**
 * Prisma reads an include in a separate query, so a card (or its merchant / customer) deleted between the two reads
 * comes back as null although the types say it cannot. Such a half-deleted row is "not found" (round 27: the card page
 * answered 500 instead of 404 while an account was being deleted).
 */
function whole<T extends { card: unknown; customer: unknown } | null>(cc: T): T | null {
  if (!cc || !cc.card || !cc.customer) return null;
  const merchant = (cc.card as { merchant?: unknown }).merchant;
  return merchant === null ? null : cc;
}

/** Load a customer card by its public serial (NNNNNN-NNN-NNN). Every lookup by serial is guarded (lib/serialGuard). */
export async function loadPass(serial: string) {
  const cc = await guardSerial(() =>
    db.customerCard.findUnique({
      where: { code: normalizeSerial(safeDecode(serial)) },
      include: {
        card: { include: { merchant: true } },
        customer: true,
        transactions: { orderBy: { createdAt: "desc" }, take: 8 },
        // registered iPhones: the evidence behind «في Apple Wallet» (lib/wallet/state.ts, round 35)
        _count: { select: { appleDevices: true } },
      },
    }),
  );
  return whole(cc);
}

export async function findPass(serial: string) {
  return whole(await guardSerial(() => db.customerCard.findUnique({ where: { code: normalizeSerial(safeDecode(serial)) }, include: { card: true, customer: true } })));
}

/**
 * Change token of a customer card for the live-refresh poll (GET /api/pass/{serial}/version): `version` moves on every
 * balance / extra write, `walletUpdatedAt` whenever the pass content changes, `status` on remove / restore. The card
 * page re-renders (router.refresh) only when this string differs from the one it was rendered with.
 */
export function passVersion(cc: { version: number; walletUpdatedAt: Date; status: string }) {
  return `${cc.version}.${cc.walletUpdatedAt.getTime()}.${cc.status}`;
}

/** The three version fields only (one indexed lookup by serial), for the poll endpoint. */
export function findPassVersion(serial: string) {
  return guardSerial(() =>
    db.customerCard.findUnique({ where: { code: normalizeSerial(safeDecode(serial)) }, select: { version: true, walletUpdatedAt: true, status: true } }),
  );
}

export function parseExtra(s: string | null | undefined): Record<string, string> {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * Stamp-life breakdown for a customer card (null when the card has no stamp life). Server-only helper around the
 * pure stampLife() from cardModel: loads the latest stamp-earning transactions (enough to explain the stored counter).
 * Usage: `const life = await loadStampLife(cc, cfg); passView(cfg, { ...cc, stampLife: life })` — or pass
 * `activeStamps: life?.active` to applyScan.
 */
export async function loadStampLife(
  cc: { id: string; stamps: number; createdAt: Date },
  cfg: CardConfig,
  now: Date = new Date(),
): Promise<StampLifeInfo | null> {
  if (cfg.type !== "stamp" || !(cfg.settings.stampLifeDays > 0)) return null;
  const txs = await db.transaction.findMany({
    // stamps undone at the scanner («تراجع», device "…:undone") are not lots
    where: { customerCardId: cc.id, kind: { in: [...STAMP_EARN_KINDS] }, amount: { gt: 0 }, NOT: { device: { contains: ":undo" } } },
    orderBy: { createdAt: "desc" },
    take: 80,
    select: { kind: true, amount: true, createdAt: true, note: true },
  });
  return stampLife(txs, cfg, now, { stamps: cc.stamps, issuedAt: cc.createdAt });
}

/**
 * "Cards opened on this device": httpOnly cookie with the serials this browser was issued or has opened.
 * Used to decide whether re-registering with a phone already on the card may open that card here (same device)
 * or must send the link by SMS to the phone owner instead (privacy: the serial is the card's bearer key).
 */
export const DEVICE_COOKIE = "silah_cards";
const SERIAL_RE = /^\d{6}-\d{3}-\d{3}$/;

export function deviceSerials(cookieHeader: string | null | undefined): string[] {
  // `\\s`: inside a template literal a single backslash is dropped, so the old pattern only matched the cookie when
  // it came first in the header — with a session cookie before it ("a=1; silah_cards=…") the device was never recognised
  const m = new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE}=([^;]*)`).exec(cookieHeader ?? "");
  if (!m) return [];
  return safeDecode(m[1])
    .split(".")
    .filter((s) => SERIAL_RE.test(s));
}

/** Set-Cookie value adding `serial` to the device list (newest first, max 20). Secure in production like every other cookie. */
export function deviceCookie(cookieHeader: string | null | undefined, serial: string) {
  const list = [serial, ...deviceSerials(cookieHeader).filter((s) => s !== serial)].slice(0, 20);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${DEVICE_COOKIE}=${encodeURIComponent(list.join("."))}; Path=/; Max-Age=${60 * 60 * 24 * 400}; HttpOnly; SameSite=Lax${secure}`;
}

/** Server time the card HTML is made (the offline note compares it with "now" to tell a cached copy from a fresh one). */
export function renderedAt() {
  return Date.now();
}
