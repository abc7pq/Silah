import "server-only";
import { headers } from "next/headers";
import { clientIp, hit, isBlocked } from "./rateLimit";

/**
 * A customer card's serial (NNNNNN-NNN-NNN, ~40 bits) is the card's bearer key: whoever has it sees the card page, the
 * details page (name, phone, e-mail, birthday) and the wallet passes. Guessing is only practical when wrong guesses
 * are free, so every public lookup by serial goes through guardSerial(): each serial that does NOT exist counts one miss
 * for the client's address (IPv6 by /64, see clientIp), and once an address has SERIAL_MISS.max misses in the window
 * every lookup from it answers "not found" until the window ends — existing serials included, so a blocked guesser
 * learns nothing. Real customers open their own card from a link or the home screen and practically never miss.
 * Loopback (local development, the e2e suite) is not counted, like every per-address limit.
 */
export const SERIAL_MISS = { max: 40, windowMs: 15 * 60e3 } as const;

async function missKey(prefix: string): Promise<string | null> {
  try {
    const ip = clientIp({ headers: await headers() });
    return ip ? `${prefix}:ip:${ip}` : null;
  } catch {
    return null; // outside a request (scripts, tests): nothing to count
  }
}

async function guarded<T>(prefix: string, lookup: () => Promise<T | null>): Promise<T | null> {
  const key = await missKey(prefix);
  if (key && isBlocked(key, SERIAL_MISS.max)) return null;
  const row = await lookup();
  if (!row && key) hit(key, SERIAL_MISS.max, SERIAL_MISS.windowMs);
  return row;
}

export const guardSerial = <T>(lookup: () => Promise<T | null>) => guarded("serial-miss", lookup);

/**
 * The same count for `?ref=` lookups, on its own key: a dead referral link (the inviter removed their card) shared
 * among people behind one address blocks only further ref lookups, never their card pages and passes (review
 * 2026-12-21, DI-4). The join itself goes on without a payout.
 */
export const guardRef = <T>(lookup: () => Promise<T | null>) => guarded("ref-miss", lookup);
