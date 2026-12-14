import type { PrismaClient } from "../../src/generated/prisma/client";

/** Context handed to every area seed module in prisma/seeds/*.ts (run after the core seed). */
export type SeedCtx = {
  db: PrismaClient;
  now: Date;
  merchantId: string; // demo merchant (demo@silah.sa)
  stampCardId: string; // active stamp card, slug alrukn-stamps
  cashCardId: string; // inactive cashback card, slug alrukn-cashback
  locationId: string;
  managerId: string; // cashier@silah.sa
  customerIds: string[];
  customerCardIds: string[]; // stamp-card instances, same order as customerIds
};

/** Each area module default-exports one of these. Must be idempotent against a freshly wiped DB. */
export type AreaSeed = (ctx: SeedCtx) => Promise<void>;
