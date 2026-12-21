import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { schedulerStatus } from "@/lib/scheduler";

export const dynamic = "force-dynamic";

/**
 * GET /api/health: for the server watchdog (`deploy/silah-watch.sh`, every 2 minutes). Answers 200 when the database
 * answers and the scheduler is running (or deliberately disabled, as on the PC), 503 otherwise. Public on purpose and
 * says only yes / no per part: no timings, versions or counts. The server watchdog treats "disabled" as a failure
 * (round 38: SCHEDULER_DISABLED must never reach production); deploy.sh accepts it, so a deploy is judged on the build,
 * not on the env.
 */
export async function GET() {
  let dbOk = false;
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8_000)),
    ]);
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const s = schedulerStatus();
  // before the first tick (3 s after boot) count from the start
  const lastAt = Date.parse(s.lastTick?.at ?? s.startedAt ?? "");
  const interval = s.intervalMs ?? 60_000;
  // running with a tick inside the last 5 intervals (the loop ticks every interval even when there is nothing to do)
  const scheduler = s.disabled ? "disabled" : !s.running ? "stopped" : Date.now() - lastAt < interval * 5 ? "running" : "stale";
  const ok = dbOk && (scheduler === "running" || scheduler === "disabled");
  return NextResponse.json(
    { ok, db: dbOk, scheduler },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
