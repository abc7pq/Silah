// Called once per Next.js server start (`next dev` and `next start`). Starts the background scheduler (src/lib/scheduler.ts)
// in the Node.js runtime only. startScheduler() is idempotent via a globalThis flag, so HMR / a double register never
// starts two loops. Set SCHEDULER_DISABLED=1 to turn it off, SCHEDULER_INTERVAL_MS to change the 60 s interval.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SCHEDULER_DISABLED === "1") {
    console.log("[scheduler] disabled (SCHEDULER_DISABLED=1)");
    return;
  }
  const g = globalThis as unknown as { __silahSchedulerRegistered?: boolean };
  if (g.__silahSchedulerRegistered) return;
  g.__silahSchedulerRegistered = true;
  try {
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  } catch (e) {
    g.__silahSchedulerRegistered = false;
    console.error("[scheduler] failed to start", e);
  }
}
