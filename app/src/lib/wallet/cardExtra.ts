// CustomerCard.extra is one JSON bag with several writers: the wallet message, the Google save intent, the push
// subscription flags and the scanner's undo info. Each writer reads the bag, changes one key and writes it back, and the
// scanner's balance writes are guarded by CustomerCard.version (`where { id, version }`): a wallet writer that ignores the
// version can hand the scanner a stale copy of `extra` (its own key lost) and, written unguarded, can erase the scanner's
// key the same way. This is the only way wallet code changes `extra`: a guarded write (same version check, version + 1)
// retried after a conflict, so no concurrent writer loses its key.
import { db } from "@/lib/db";

export type ExtraRow = { id: string; version: number; extra: string; installedVia: string; installedAt: Date | null; status: string };

/** Other CustomerCard fields a patch may set in the same write. */
export type ExtraPatch = Partial<{ installedVia: string; installedAt: Date; status: string; pushOptIn: boolean; walletUpdatedAt: Date }>;

export function parseExtra(s: string | null | undefined): Record<string, unknown> {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Read the card, let `mutate` change its `extra` (and return other fields to set), write under the version guard; on a
 * conflict read again and retry (up to `tries`, then throws). Returns the row as it was read plus the `extra` that was
 * written, or null when the card no longer exists.
 */
export async function patchCardExtra(id: string, mutate: (extra: Record<string, unknown>, cc: ExtraRow) => ExtraPatch | void, tries = 6): Promise<{ row: ExtraRow; extra: string } | null> {
  for (let i = 0; i < tries; i++) {
    const cc = await db.customerCard.findUnique({ where: { id }, select: { id: true, version: true, extra: true, installedVia: true, installedAt: true, status: true } });
    if (!cc) return null;
    const extra = parseExtra(cc.extra);
    const more = mutate(extra, cc) ?? {};
    const json = JSON.stringify(extra);
    const r = await db.customerCard.updateMany({ where: { id, version: cc.version }, data: { ...more, extra: json, version: { increment: 1 } } });
    if (r.count === 1) return { row: cc, extra: json };
    // a scanner write landed in between: short random pause so a burst does not collide again in lock-step
    await new Promise((res) => setTimeout(res, 5 + Math.random() * 15 * (i + 1)));
  }
  throw new Error(`card ${id} busy: extra could not be updated after ${tries} tries`);
}
