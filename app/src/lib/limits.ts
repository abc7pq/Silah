import { db } from "./db";
import type { Prisma } from "@/generated/prisma/client";
import { limitMessage, lockedMessage, type FeatureKey, type LimitKind } from "@/config/plans";
import { accessOf, planNow, type AccessOwner } from "./access";
import { defaultConfig } from "./cardModel";
import type { CardType } from "@/config/cardTypes";

export { limitMessage, lockedMessage };

type PlanOwner = AccessOwner;

/** Whole days left in the trial, or null when the merchant is not on a running trial. */
export function trialDaysLeft(m: Pick<AccessOwner, "trial" | "trialEndsAt" | "paidUntil">, now = Date.now()) {
  const a = accessOf(m, now);
  return a.state === "trial" ? a.daysLeft : null;
}

/** The plan whose limits and features apply now (lib/access.ts): the one plan (every feature) during the trial, while
 *  subscribed and in the grace days; nothing once the account is locked (trial / subscription over, grace passed). */
export function effectivePlan(m: PlanOwner) {
  return planNow(m);
}

/**
 * Run `fn` in one database transaction that first takes a Postgres lock for this merchant and this kind of limit
 * (round 26). A count-then-insert inside `fn` then cannot be passed by a second request arriving at the same moment:
 * the second one waits for the first to commit and counts again. The lock is transaction-scoped
 * (pg_advisory_xact_lock), so it is released on commit or rollback, works across processes, and is safe on the
 * transaction pooler. Keys of other merchants or other kinds never wait for each other.
 */
export async function withMerchantLock<T>(merchantId: string, kind: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('silah:limit'), hashtext(${`${kind}:${merchantId}`}))`;
      return fn(tx);
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/** null when one more card may be active, else the Arabic refusal (locked account, or the fair-use ceiling). Pass the
 *  transaction of withMerchantLock(m.id, "cards", …) as `client` so the count and the status change cannot race. */
export async function canActivateCard(m: { id: string } & PlanOwner, excludeId?: string, client: Pick<Prisma.TransactionClient, "card"> = db) {
  const plan = effectivePlan(m);
  const active = await client.card.count({ where: { merchantId: m.id, status: "active", ...(excludeId ? { NOT: { id: excludeId } } : {}) } });
  return active < plan.limits.cards ? null : limitMessage("cards", plan);
}

/** null when `used` is still under the limit, else the Arabic refusal (locked account, or the fair-use ceiling). */
export function checkLimit(m: PlanOwner, kind: LimitKind, used: number): string | null {
  const plan = effectivePlan(m);
  return used < plan.limits[kind] ? null : limitMessage(kind, plan);
}

/** Whether a feature works for the merchant now: every feature, unless the account is locked. */
export function hasFeature(m: PlanOwner, feature: FeatureKey) {
  return effectivePlan(m).features.includes(feature);
}

/** Server-side guard for actions and API routes: null when allowed, else the Arabic message. */
export function requireFeature(m: PlanOwner, feature: FeatureKey): string | null {
  return hasFeature(m, feature) ? null : lockedMessage(feature);
}

/** Every feature key the merchant's effective plan includes (for client components). */
export function planFeatures(m: PlanOwner): FeatureKey[] {
  return [...effectivePlan(m).features];
}

function parse(s: string | null | undefined): Record<string, unknown> {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/**
 * Plan gates on a card save (builder → POST /api/cards, PUT /api/cards/[id]), applied to the serialised row data.
 * Without `custom_fields` the two field names on the card stay what they were (the type's defaults for a new card or a
 * type change); without `referral` the referral settings stay what they were (off for a new card). Saved values keep
 * displaying; only editing is locked. Returns the data to store and the features whose edits were dropped.
 */
export function gateCardConfig<T extends { type: string; design: string; info: string }>(
  m: PlanOwner,
  data: T,
  prev?: { type: string; design: string; info: string } | null,
): { data: T; dropped: FeatureKey[] } {
  const dropped: FeatureKey[] = [];
  const design = parse(data.design);
  const info = parse(data.info);
  const sameType = !!prev && prev.type === data.type;
  if (!hasFeature(m, "custom_fields")) {
    const defaults = defaultConfig(data.type as CardType).design;
    const base = sameType ? parse(prev!.design) : {};
    for (const k of ["labelLeft", "labelRight"] as const) {
      const keep = typeof base[k] === "string" ? (base[k] as string) : defaults[k];
      if (design[k] !== undefined && design[k] !== keep) dropped.push("custom_fields");
      design[k] = keep;
    }
  }
  if (!hasFeature(m, "referral")) {
    const before = prev ? parse(prev.info).referral : undefined;
    const keep = before ?? defaultConfig(data.type as CardType).info.referral;
    if (info.referral !== undefined && JSON.stringify(info.referral) !== JSON.stringify(keep)) dropped.push("referral");
    info.referral = keep;
  }
  return { data: { ...data, design: JSON.stringify(design), info: JSON.stringify(info) }, dropped: [...new Set(dropped)] };
}
