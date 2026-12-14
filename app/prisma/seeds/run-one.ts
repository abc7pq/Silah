/**
 * Run ONE area seed module against the existing DB (no wipe) — for testing an area seed.
 *   npx tsx prisma/seeds/run-one.ts customers.ts
 * Area modules must clean up their own rows for the demo merchant first so re-runs don't duplicate.
 */
import { newPrismaClient } from "../../src/lib/prisma";
import { join } from "path";
import { pathToFileURL } from "url";
import type { AreaSeed, SeedCtx } from "./types";

const db = newPrismaClient();
(async () => {
  const file = process.argv[2];
  const m = await db.merchant.findUniqueOrThrow({ where: { email: "demo@silah.sa" } });
  const stamp = await db.card.findUniqueOrThrow({ where: { slug: "alrukn-stamps" } });
  const cash = await db.card.findUniqueOrThrow({ where: { slug: "alrukn-cashback" } });
  const loc = await db.location.findFirstOrThrow({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" } });
  const mgr = await db.manager.findUniqueOrThrow({ where: { email: "cashier@silah.sa" } });
  const ccs = await db.customerCard.findMany({ where: { cardId: stamp.id }, orderBy: { createdAt: "asc" } });
  const ctx: SeedCtx = { db, now: new Date(), merchantId: m.id, stampCardId: stamp.id, cashCardId: cash.id, locationId: loc.id, managerId: mgr.id, customerIds: ccs.map((c) => c.customerId), customerCardIds: ccs.map((c) => c.id) };
  const mod = (await import(pathToFileURL(join(__dirname, file)).href)) as { default: AreaSeed };
  await mod.default(ctx);
  console.log("ran", file);
})().finally(() => db.$disconnect());
