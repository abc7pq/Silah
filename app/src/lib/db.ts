import { newPrismaClient, type PrismaClient } from "./prisma";

const g = globalThis as unknown as { prisma?: PrismaClient };

/**
 * One Prisma client per process. Since round 9 the database is Postgres (Supabase): DATABASE_URL is the transaction
 * pooler, opened through the pg driver adapter since Prisma 7 (lib/prisma.ts: pool size, timeouts), and the Prisma CLI
 * migrates through DIRECT_URL (prisma.config.ts). The SQLite tuning of round 8 (WAL mode,
 * busy_timeout) went with SQLite: Postgres readers never wait for a writer, and row locks replace the file lock.
 * In development the client is kept on globalThis so every HMR copy of a route shares one connection pool.
 */
export const db = g.prisma ?? newPrismaClient();
/** Kept for callers that awaited the round-8 SQLite tuning; on Postgres there is nothing to wait for. */
export const dbReady: Promise<void> = Promise.resolve();
if (process.env.NODE_ENV !== "production") g.prisma = db;
