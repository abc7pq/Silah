import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { currentMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonBody } from "@/lib/http";
import { fastForward, listScheduled, schedulerStatus, tick } from "@/lib/scheduler";
import { recentWebPush } from "@/lib/webpush";

export const dynamic = "force-dynamic";

/**
 * A developer / test tool (manual tick, fast-forward). In production it answers 404 unless the request carries
 * `x-scheduler-secret` equal to SCHEDULER_TICK_SECRET (set only for an operator's tests); the background loop needs no
 * route. Outside production a signed-in merchant may use it, as the dashboard's dev buttons do.
 */
function allowed(req: Request) {
  if (process.env.NODE_ENV !== "production") return true;
  const secret = process.env.SCHEDULER_TICK_SECRET ?? "";
  const given = req.headers.get("x-scheduler-secret") ?? "";
  if (secret.length < 16 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}
const notFound = () => NextResponse.json({ error: "not found" }, { status: 404 });

/**
 * POST /api/scheduler/tick (merchant session) — runs one scheduler tick for this merchant now.
 * Body (optional): { fastForward?: { runId? | jobId? | pushId? | automationId? | all?: true }, evalRules?: boolean }
 * fastForward makes the target(s) due now (resumeAt / runAt / scheduledAt = now) before the tick.
 */
export async function POST(req: Request) {
  if (!allowed(req)) return notFound();
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = (await jsonBody(req)) as { fastForward?: { runId?: string; jobId?: string; pushId?: string; automationId?: string; all?: boolean }; evalRules?: boolean };
  let advanced = 0;
  // `fastForward: true` / a string would otherwise read `.runId` off a primitive
  if (b.fastForward && typeof b.fastForward === "object") {
    const f = b.fastForward;
    advanced = await fastForward(m.id, { runId: f.runId ? String(f.runId) : undefined, jobId: f.jobId ? String(f.jobId) : undefined, pushId: f.pushId ? String(f.pushId) : undefined, automationId: f.automationId ? String(f.automationId) : undefined, all: f.all === true });
  }
  const result = await tick({ merchantId: m.id, forceRules: !!b.evalRules, reason: b.fastForward ? "fast-forward" : "manual" });
  return NextResponse.json({ ok: !result.error, advanced, result });
}

/**
 * GET — scheduler status + this merchant's scheduled items (?automationId= to filter runs of one automation), and the
 * last Web Push answers for THIS merchant's customer cards only (time, card id, push-service host, status code; never
 * an endpoint URL or a key).
 */
export async function GET(req: Request) {
  if (!allowed(req)) return notFound();
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const automationId = new URL(req.url).searchParams.get("automationId") || undefined;
  const recent = recentWebPush();
  const ids = [...new Set(recent.map((r) => r.customerCardId))];
  const mine = new Set(ids.length ? (await db.customerCard.findMany({ where: { id: { in: ids }, card: { merchantId: m.id } }, select: { id: true } })).map((c) => c.id) : []);
  const webpush = recent
    .filter((r) => mine.has(r.customerCardId))
    .slice(0, 10)
    .map((r) => ({ at: r.at, customerCardId: r.customerCardId, endpointHost: r.endpointHost, statusCode: r.statusCode, error: r.error ? r.error.slice(0, 120) : undefined }));
  return NextResponse.json({ status: schedulerStatus(), items: await listScheduled(m.id, { automationId }), webpush });
}
