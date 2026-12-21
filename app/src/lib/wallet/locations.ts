// Store locations carried by a pass (Apple `locations` + `maxDistance`, Google class `merchantLocations`): the lock
// screen / Wallet suggests the card near a branch.
import { db } from "@/lib/db";
import { effectivePlan } from "@/lib/limits";
import { isLocked } from "@/lib/access";
import { getPlan } from "@/config/plans";
import type { LocationRow } from "./content";

/** Apple Wallet reads at most 10 locations; Google's merchantLocations takes at most 10 as well. */
export const PASS_MAX_LOCATIONS = 10;

/**
 * How many locations a pass of this merchant carries. A locked account keeps its plan's cap: locations are display
 * data, not a sellable limit, and a pass rebuilt while locked (stamp expiry, «إزالة / استعادة») lost its branches for
 * good, since activation re-syncs nothing (review 2026-12-21C, LC-5). Pure.
 */
export function passLocationCap(m: Parameters<typeof effectivePlan>[0], now = Date.now()) {
  const plan = isLocked(m, now) ? getPlan(m.plan) : effectivePlan(m);
  return Math.min(PASS_MAX_LOCATIONS, Math.max(0, Math.floor(plan.limits.locations || 0)));
}

/**
 * The merchant's active locations a pass may carry, in a stable order (oldest first, then id) and capped by the plan in
 * force now (`limits.locations`: a downgrade keeps the oldest ones) and by the wallets' limit of 10. passLocations()
 * then keeps the ones assigned to the card.
 */
export async function passLocationRows(merchantId: string): Promise<LocationRow[]> {
  const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
  if (!m) return [];
  const cap = passLocationCap(m);
  if (!cap) return [];
  return (await db.location.findMany({
    where: { merchantId, active: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: cap,
  })) as LocationRow[];
}
