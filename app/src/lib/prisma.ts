// Prisma 7 (round 24): the client is generated into src/generated/prisma and talks to Postgres through the pg driver
// adapter. DATABASE_URL stays the Supabase transaction pooler. Its Prisma-only parameters are taken out of the URL
// before pg sees it:
//   connection_limit → the pool size (`max`, 5 as before);
//   pgbouncer        → nothing to do: the pg driver does not keep prepared statements across a pooled connection.
// Timeouts match Prisma 6 (5 s to connect, idle connections closed after 5 min); Prisma 7's own defaults are no
// connect timeout and 10 s idle.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

export function poolConfig(raw: string | undefined) {
  const u = new URL(raw || "postgresql://localhost/silah");
  const limit = Number(u.searchParams.get("connection_limit"));
  u.searchParams.delete("connection_limit");
  u.searchParams.delete("pgbouncer");
  return {
    connectionString: u.toString(),
    max: Number.isInteger(limit) && limit > 0 ? limit : 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 300_000,
  };
}

/** A new client with its own pool. The app uses the one in lib/db.ts; seeds, scripts and test helpers make their own. */
export function newPrismaClient(url = process.env.DATABASE_URL) {
  return new PrismaClient({ adapter: new PrismaPg(poolConfig(url)) });
}

export { PrismaClient };
