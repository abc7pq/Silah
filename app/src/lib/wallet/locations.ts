// Store locations carried by a pass (Apple `locations` + `maxDistance`, Google class `merchantLocations`): the lock
// screen / Wallet suggests the card near a branch.
import { db } from "@/lib/db";
import { effectivePlan } from "@/lib/limits";
import type { LocationRow } from "./content";

/** Apple Wallet reads at most 10 locations; Google's merchantLocations takes at most 10 as well. */
export const PASS_MAX_LOCATIONS = 10;

/**
 * The merchant's active locations a pass may carry, in a stable order (oldest first, then id) and capped by the plan in
 * force now (`limits.locations`: a downgrade keeps the oldest ones) and by the wallets' limit of 10. passLocations()
 * then keeps the ones assigned to the card.
 */
export async function passLocationRows(merchantId: string): Promise<LocationRow[]> {
  const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
  if (!m) return [];
  const cap = Math.min(PASS_MAX_LOCATIONS, Math.max(0, Math.floor(effectivePlan(m).limits.locations || 0)));
  if (!cap) return [];
  return (await db.location.findMany({
    where: { merchantId, active: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: cap,
  })) as LocationRow[];
}
