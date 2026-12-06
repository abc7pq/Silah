import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient; prismaReady?: Promise<void> };

/**
 * SQLite tuning, once per client (round 8). The scheduler writes in short bursts (job claims, outbox rows, wallet
 * version bumps) every minute; in the default rollback-journal mode every one of those writes blocks every reader of
 * the dashboard and the customer pages for its duration, and a reader holding the DB blocks the writer. WAL lets
 * readers and the single writer proceed together (the mode is persistent in the DB file, so every connection — the
 * dev server, tests, scripts — sees it once set), and busy_timeout makes a connection wait up to 5 s for the write
 * lock instead of failing at once with SQLITE_BUSY ("database is locked") when two writes meet (busy_timeout is
 * per connection: it covers the pool's first connection, the one almost every query of this process uses).
 * PRAGMAs that return a row must go through $queryRawUnsafe: $executeRawUnsafe rejects them on SQLite ("Execute
 * returned results"). Nothing awaits this on the hot path; a failure is logged and the app runs as before.
 */
function tune(client: PrismaClient): Promise<void> {
  return (async () => {
    await client.$queryRawUnsafe("PRAGMA journal_mode=WAL");
    await client.$queryRawUnsafe("PRAGMA busy_timeout=5000");
  })().catch((e) => console.error("[db] sqlite pragma failed", e instanceof Error ? e.message : e));
}

function create(): PrismaClient {
  const client = new PrismaClient();
  g.prismaReady = tune(client);
  return client;
}

export const db = g.prisma ?? create();
/** Resolves once the SQLite PRAGMAs above were applied (tests / scripts that want a deterministic start). */
export const dbReady: Promise<void> = g.prismaReady ?? Promise.resolve();
if (process.env.NODE_ENV !== "production") g.prisma = db;
