// In-process background scheduler. Started once from src/instrumentation.ts (Node runtime) — runs with `next dev` and `next start`.
// Every tick (in this order — the due work first, then the steps that only queue work for later):
//  (a) claims due ScheduledJob rows (pending → running, atomic) and runs them by kind, with retries (max 3, backoff);
//  (b) resumes AutomationRun rows that are "waiting" with resumeAt <= now;
//  (e) schedules promotion start/end pushes (Promotion.config.pushStart / pushEnd) as promotion_push jobs (each one fans
//      out into per-recipient push_send jobs when it runs);
//  (f) starts date-based automation triggers (birthday, scheduled) once per customer per Riyadh day as automation_trigger
//      jobs, paging through the customers (no cap; a big merchant is covered over a few ticks);
//  (c) every 15 min evaluates the merchants' push rules (pushRules.ts) → push_send jobs with a dedupeKey (rule/card/date);
//      each merchant has its own minute in the quarter hour (hash of its id), so they are not all evaluated on one tick;
//  (d) fans due scheduled manual pushes (PushMessage status "scheduled") out into one push_send job per recipient;
//  (g) once an hour per stamp card with a stamp life, re-syncs wallet passes whose stamps expired since their last sync
//      (100 holders per card per tick, continued on the next tick);
//  (h) once a day prunes finished jobs / old outbox rows / finished runs (RETENTION).
// Each step runs on its own: a step that throws is recorded in TickResult.stepErrors and the next step still runs.
// Because (a) runs first, a job queued by (c)–(f) on this tick runs on the NEXT tick (≤ 60 s later), and a slow
// enqueue step can no longer hold back the pushes that are already due.
// All day boundaries (rule dedupe per day, birthdays, schedules) use the Asia/Riyadh calendar, whatever the server time zone.
// Env: SCHEDULER_INTERVAL_MS (default 60000), SCHEDULER_DISABLED=1.
//
// Delivery guarantees (round 6):
//  - Every customer-facing push is one push_send job with a unique dedupeKey (rule/card/day, push:<id>:<card>,
//    promo-push:<promo>:<which>:<at>:<card>), so a fan-out that is retried, interrupted or run by two processes never
//    queues a recipient twice, and a failing recipient is retried alone (it no longer re-sends to everyone reached).
//  - A claimed job holds a lease: runAt = claim time + JOB_LEASE_MS while "running". Only a running job whose lease ran
//    out goes back to "pending", so a second process sharing the DB does not steal live jobs. A PushMessage left in
//    "sending" (restart mid fan-out) is fanned out again after SENDING_STALE_MS; recipients already queued are skipped.
//  - Still at-least-once per recipient: a process killed after the push left but before the job was marked done
//    re-sends that one push after the lease (Web Push has no idempotency key). Automation runs resume from their last
//    parked node, so steps after it can repeat after a crash. Run one scheduler per database (SCHEDULER_DISABLED=1 on
//    side builds).
import { db } from "./db";
import { configFromRow, stampLife, STAMP_EARN_KINDS } from "./cardModel";
import { appleConfig, googleConfig } from "./wallet/env";
import { queueWalletSync } from "./wallet/sync";
import { publicOrigin } from "./publicUrl";
import { logSend, fillTemplate, deliverPush } from "./outbox";
import { fastForwardRuns, parseGraph, resumeDueRun, runAutomation } from "./automations";
import { ALL_PRESETS, buildEvents, dueRules, isBirthdayToday, parseConfig, riyadhDateKey, riyadhParts, riyadhTime, triggerLabel, type EvalRule } from "./pushRules";
import { audienceRows, cleanRules, recipientVars } from "@/components/messages/audience";
import { parseAudience } from "@/components/messages/ops";
import { hasFeature } from "./limits";
import { isLocked } from "./access";
import { merchantRfm } from "./rfm";
import { NOT_UNDONE } from "./scanner";

export const RULE_EVAL_EVERY_MS = 15 * 60e3;
export const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [60e3, 5 * 60e3, 15 * 60e3];
const LOG_CAP = 200;
const DAY = 864e5;
/** A claimed job's lease: it counts as interrupted (and is retried) only once this has passed. */
export const JOB_LEASE_MS = 5 * 60e3;
/** Step (a) keeps claiming due jobs for at most this long / this many per tick (a fan-out of thousands spans ticks). */
const JOB_TICK_BUDGET_MS = 20_000;
const JOB_TICK_MAX = 1000;
/** A PushMessage still "sending" this long after its time was interrupted mid fan-out: it is fanned out again. */
export const SENDING_STALE_MS = 10 * 60e3;

type TickResult = {
  at: string;
  reason: string;
  jobs: { done: number; failed: number; retried: number };
  runsResumed: number;
  rulesEvaluated: boolean;
  ruleJobs: number;
  scheduledPushes: number;
  promotionJobs: number;
  triggerJobs: number;
  /** wallet passes re-synced because stamps expired (g) */
  stampRefresh: number;
  /** (h) rows removed by the daily retention pass (only on the tick that ran it) */
  pruned?: { jobs: number; outbox: number; runs: number };
  /** steps that threw on this tick (the others still ran) */
  stepErrors: { step: string; error: string }[];
  ms: number;
  /** kept for the dashboard: the first step error's message (every error is in stepErrors) */
  error?: string;
};

/** One step of a tick (see tickSteps). Tests pass their own list through `tick({ steps })`. */
export type TickStep = { name: string; run: () => Promise<void> };
export type TickOpts = {
  merchantId?: string;
  forceRules?: boolean;
  reason?: string;
  ruleLookbackMs?: number;
  /** Test seam: replaces the real steps (nothing touches the database then). */
  steps?: TickStep[];
};

type State = {
  timer?: ReturnType<typeof setInterval>;
  startedAt?: string;
  intervalMs?: number;
  chain: Promise<unknown>;
  /** the global (not merchant-scoped) tick that is queued or running — a concurrent global tick() joins it */
  inFlight?: Promise<TickResult>;
  ticks: number;
  lastTick?: TickResult;
  lastRuleEvalAt: Record<string, number>;
  /** per card id: when its wallet holders were last checked for expired stamps (g) */
  lastStampRefreshAt: Record<string, number>;
  /** (g) per card id: the last holder id checked when a scan did not finish in one tick (continued next tick) */
  stampRefreshScan: Record<string, string>;
  /** (f) paging cursor per automation:trigger:day (last customer id queued; done = reached the end once) */
  triggerScan: Record<string, { after: string; done: boolean }>;
  /** (h) when finished jobs / old outbox rows / finished runs were last pruned */
  lastPruneAt?: number;
  disabled?: boolean;
};

/**
 * (h) Retention. Jobs, outbox rows and automation runs were only ever deleted with their customer; a mass push adds one
 * job and one outbox row per recipient, so the tables grew without bound and every purge (LIKE scans under the write
 * lock) slowed with them. Finished jobs are plumbing (kept a month for the dashboard's recent lists); the outbox is the
 * merchant's «سجل الإرسال», kept OUTBOX_KEEP_DAYS (env, default 180); finished runs keep their log for 90 days.
 */
export const RETENTION = {
  jobsDays: 30,
  outboxDays: Math.max(30, Number(process.env.OUTBOX_KEEP_DAYS) || 180),
  runsDays: 90,
} as const;
const PRUNE_EVERY_MS = 24 * 36e5;

export async function pruneOldRows(now: Date, merchantId?: string) {
  const before = (days: number) => new Date(+now - days * DAY);
  const mWhere = merchantId ? { merchantId } : {};
  const jobs = await db.scheduledJob.deleteMany({ where: { ...mWhere, status: { in: ["done", "failed", "cancelled"] }, OR: [{ doneAt: { lt: before(RETENTION.jobsDays) } }, { doneAt: null, createdAt: { lt: before(RETENTION.jobsDays) } }] } });
  const outbox = await db.outboxLog.deleteMany({ where: { ...mWhere, createdAt: { lt: before(RETENTION.outboxDays) } } });
  const runs = await db.automationRun.deleteMany({ where: { ...mWhere, status: { in: ["done", "failed", "cancelled"] }, updatedAt: { lt: before(RETENTION.runsDays) } } });
  return { jobs: jobs.count, outbox: outbox.count, runs: runs.count };
}
const G = globalThis as unknown as { __silahScheduler?: State };
const state = (): State => {
  const s = (G.__silahScheduler ??= { chain: Promise.resolve(), ticks: 0, lastRuleEvalAt: {}, lastStampRefreshAt: {}, stampRefreshScan: {}, triggerScan: {} });
  s.lastStampRefreshAt ??= {}; // a state object kept alive across HMR from before this field existed
  s.stampRefreshScan ??= {};
  s.triggerScan ??= {};
  return s;
};

export function schedulerStatus() {
  const s = state();
  return { running: !!s.timer, disabled: !!s.disabled, startedAt: s.startedAt ?? null, intervalMs: s.intervalMs ?? null, ticks: s.ticks, lastTick: s.lastTick ?? null };
}

/** Start the single background loop (idempotent: HMR / a double register never starts two loops). */
export function startScheduler() {
  const s = state();
  if (process.env.SCHEDULER_DISABLED === "1") {
    s.disabled = true;
    console.log("[scheduler] disabled (SCHEDULER_DISABLED=1)");
    return;
  }
  if (s.timer) return;
  const ms = Math.max(5_000, Number(process.env.SCHEDULER_INTERVAL_MS) || 60_000);
  s.intervalMs = ms;
  s.startedAt = new Date().toISOString();
  s.timer = setInterval(() => {
    tick({ reason: "interval" }).catch((e) => console.error("[scheduler] tick failed", e));
  }, ms);
  s.timer.unref?.();
  console.log(`[scheduler] started — every ${Math.round(ms / 1000)}s`);
  // first tick shortly after boot
  setTimeout(() => tick({ reason: "boot" }).catch(() => null), 3_000).unref?.();
}

/**
 * Run one tick. Ticks are serialized in-process; job / run claims are atomic in the DB, so nothing is processed twice.
 * merchantId limits the work to one merchant (manual tick from the dashboard).
 * Overlap guard: a global tick (interval, boot, a plain tick()) that finds one already queued or running joins it and
 * gets its result — the interval used to chain a new tick behind a slow one every 60 s, so a tick that took minutes was
 * followed by a burst of back-to-back ticks. A merchant-scoped manual tick (the dashboard's "run now") still gets its
 * own run, after the current one; those are bounded by the user's clicks.
 */
export function tick(opts: TickOpts = {}): Promise<TickResult> {
  const s = state();
  // SCHEDULER_DISABLED used to stop only the interval: a "send now" or «تشغيل دورة الآن» on a PC pointed at the
  // production database still ran production jobs with the PC's own VAPID / wallet keys (every push 401 → after five,
  // the customer's real subscription was deleted). A disabled scheduler now runs no tick at all, unless the operator's
  // private test server opts in with SCHEDULER_MANUAL_TICKS=1 (review 2026-12-12).
  if (process.env.SCHEDULER_DISABLED === "1" && process.env.SCHEDULER_MANUAL_TICKS !== "1") {
    const at = new Date().toISOString();
    return Promise.resolve({ at, reason: opts.reason ?? "manual", jobs: { done: 0, failed: 0, retried: 0 }, runsResumed: 0, rulesEvaluated: false, ruleJobs: 0, scheduledPushes: 0, promotionJobs: 0, triggerJobs: 0, stampRefresh: 0, stepErrors: [], ms: 0, error: "scheduler disabled on this machine (SCHEDULER_DISABLED=1)" });
  }
  if (!opts.merchantId && s.inFlight) return s.inFlight;
  // the marker is cleared inside p's own settle step, so a caller that awaited p and calls tick() again gets a new run,
  // never the finished one (clearing it a microtask later did exactly that)
  const p: Promise<TickResult> = s.chain.then(() => doTick(opts)).finally(() => {
    if (s.inFlight === p) s.inFlight = undefined;
  });
  s.chain = p.catch(() => null);
  if (!opts.merchantId) s.inFlight = p;
  return p;
}

/**
 * Run the steps in order, each on its own: a step that throws (one merchant's bad data, a locked table, a provider
 * outage inside a fan-out) is recorded in `res.stepErrors` and logged, and the following steps still run. Before, the
 * whole tick shared one try/catch, so a failing enqueue step silently skipped the due jobs and runs after it.
 */
export async function runSteps(steps: TickStep[], res: Pick<TickResult, "stepErrors">) {
  for (const st of steps) {
    try {
      await st.run();
    } catch (e) {
      const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      res.stepErrors.push({ step: st.name, error });
      console.error(`[scheduler] step ${st.name} failed`, e);
    }
  }
}

async function doTick(opts: TickOpts): Promise<TickResult> {
  const t0 = Date.now();
  const now = new Date();
  const s = state();
  const res: TickResult = { at: now.toISOString(), reason: opts.reason ?? "manual", jobs: { done: 0, failed: 0, retried: 0 }, runsResumed: 0, rulesEvaluated: false, ruleJobs: 0, scheduledPushes: 0, promotionJobs: 0, triggerJobs: 0, stampRefresh: 0, stepErrors: [], ms: 0 };
  await runSteps(opts.steps ?? tickSteps(opts, now, res), res);
  if (res.stepErrors.length) res.error = res.stepErrors.map((x) => `${x.step}: ${x.error}`).join(" | ").slice(0, 600);
  res.ms = Date.now() - t0;
  s.ticks++;
  s.lastTick = res;
  const busy = res.jobs.done + res.jobs.failed + res.jobs.retried + res.runsResumed + res.ruleJobs + res.scheduledPushes + res.promotionJobs + res.triggerJobs;
  if (busy || res.error || res.reason !== "interval")
    console.log(`[scheduler] tick(${res.reason}) jobs ${res.jobs.done}✓/${res.jobs.failed}✗/${res.jobs.retried}↻ · runs ${res.runsResumed} · rules ${res.ruleJobs} · scheduled ${res.scheduledPushes} · promos ${res.promotionJobs} · triggers ${res.triggerJobs}${res.stepErrors.length ? ` · ${res.stepErrors.length} step error(s)` : ""} · ${res.ms}ms`);
  return res;
}

/** The real steps of a tick, in the order they run (see the header). */
function tickSteps(opts: TickOpts, now: Date, res: TickResult): TickStep[] {
  const s = state();
  const mWhere = opts.merchantId ? { merchantId: opts.merchantId } : {};
  return [
    {
      name: "orphans",
      run: async () => {
        // a claimed job's runAt is its lease end (claim + JOB_LEASE_MS); a "running" job past it was interrupted
        // (restart / crash) → retry it. A job another live process is running keeps its lease and is left alone.
        await db.scheduledJob.updateMany({ where: { ...mWhere, status: "running", runAt: { lt: now } }, data: { status: "pending" } });
        await db.automationRun.updateMany({
          where: { ...mWhere, status: "running", cursor: { not: "" }, updatedAt: { lt: new Date(+now - 10 * 60e3) } },
          data: { status: "waiting" },
        });
      },
    },
    // (a) due jobs first: what is due now is never delayed by the enqueue steps below
    { name: "a:jobs", run: () => runDueJobs(mWhere, res) },
    // (b) automation runs waiting for their time
    {
      name: "b:runs",
      run: async () => {
        const runs = await db.automationRun.findMany({ where: { ...mWhere, status: "waiting", resumeAt: { lte: new Date() } }, orderBy: { resumeAt: "asc" }, take: 50 });
        for (const r of runs) {
          try {
            if (await resumeDueRun(r.id)) res.runsResumed++;
          } catch (e) {
            console.error("[scheduler] resume failed", r.id, e);
          }
        }
      },
    },
    // (e) promotions → jobs
    { name: "e:promotions", run: async () => void (res.promotionJobs = await schedulePromotionPushes(now, opts.merchantId)) },
    // (f) birthday / scheduled automation triggers → jobs
    { name: "f:triggers", run: async () => void (res.triggerJobs = await enqueueAutomationTriggers(now, opts.merchantId)) },
    // (c) push rules every 15 min per merchant, each in its own minute of the quarter hour
    {
      name: "c:rules",
      run: async () => {
        const merchants = opts.merchantId
          ? [opts.merchantId]
          : (await db.autoPushRule.findMany({ where: { enabled: true }, select: { merchantId: true }, distinct: ["merchantId"] })).map((r) => r.merchantId);
        for (const mid of merchants) {
          const last = s.lastRuleEvalAt[mid] ?? 0;
          if (!opts.forceRules && ruleSlot(mid, +now) === ruleSlot(mid, last)) continue;
          s.lastRuleEvalAt[mid] = +now;
          res.rulesEvaluated = true;
          try {
            res.ruleJobs += (await enqueueRuleSends(mid, now, opts.ruleLookbackMs ?? 2 * DAY)).enqueued;
          } catch (e) {
            // one merchant's rules must not stop the others'; recorded like a failed step
            res.stepErrors.push({ step: `c:rules:${mid}`, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
            console.error("[scheduler] rule evaluation failed", mid, e);
          }
        }
      },
    },
    // (d) scheduled manual pushes
    { name: "d:scheduled-pushes", run: async () => void (res.scheduledPushes = await sendDueScheduledPushes(now, opts.merchantId)) },
    // (g) wallet passes whose stamps expired (a manual tick for one merchant checks right away)
    { name: "g:stamp-refresh", run: async () => void (res.stampRefresh = await refreshExpiredStampPasses(now, opts.merchantId, !!opts.merchantId)) },
    // (h) retention: once a day on an interval tick; a manual tick does it for its merchant right away
    {
      name: "h:prune",
      run: async () => {
        if (opts.merchantId) res.pruned = await pruneOldRows(now, opts.merchantId);
        else if (+now - (s.lastPruneAt ?? 0) >= PRUNE_EVERY_MS) {
          s.lastPruneAt = +now;
          res.pruned = await pruneOldRows(now);
        }
      },
    },
  ];
}

/** (a) jobs: batches of 100 until the tick's budget (time / count) is used; jobs queued by a job (fan-outs) follow. */
async function runDueJobs(mWhere: { merchantId?: string }, res: TickResult) {
  const jobDeadline = Date.now() + JOB_TICK_BUDGET_MS;
  let jobsSeen = 0;
  while (jobsSeen < JOB_TICK_MAX && Date.now() < jobDeadline) {
    const due = await db.scheduledJob.findMany({ where: { ...mWhere, status: "pending", runAt: { lte: new Date() } }, orderBy: { runAt: "asc" }, take: 100 });
    if (!due.length) break;
    for (const j of due) {
      if (jobsSeen >= JOB_TICK_MAX || Date.now() >= jobDeadline) break;
      jobsSeen++;
      // claim with a lease (runAt = lease end while running); the real due time is put back when it finishes
      const claimed = await db.scheduledJob.updateMany({ where: { id: j.id, status: "pending" }, data: { status: "running", attempts: { increment: 1 }, runAt: new Date(Date.now() + JOB_LEASE_MS) } });
      if (claimed.count !== 1) continue;
      const attempts = j.attempts + 1;
      try {
        await runJob(j.kind, j.merchantId, parse(j.payload), attempts);
        await db.scheduledJob.update({ where: { id: j.id }, data: { status: "done", doneAt: new Date(), lastError: "", runAt: j.runAt } });
        res.jobs.done++;
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        if (attempts < MAX_ATTEMPTS) {
          await db.scheduledJob.update({ where: { id: j.id }, data: { status: "pending", runAt: new Date(Date.now() + BACKOFF_MS[attempts - 1]), lastError: msg } });
          res.jobs.retried++;
        } else {
          await db.scheduledJob.update({ where: { id: j.id }, data: { status: "failed", doneAt: new Date(), lastError: msg, runAt: j.runAt } });
          res.jobs.failed++;
        }
      }
    }
  }
}

/**
 * (c) Each merchant's rules are evaluated once per RULE_EVAL_EVERY_MS, in the merchant's own minute of the quarter hour
 * (a stable hash of its id → 0–14 min). Two evaluations happen when `now` and the last evaluation fall in different
 * slots, so after a restart every merchant is evaluated on the first tick and they spread out from there.
 */
export function rulePhaseMs(merchantId: string) {
  let h = 0;
  for (let i = 0; i < merchantId.length; i++) h = (h * 31 + merchantId.charCodeAt(i)) >>> 0;
  return (h % 15) * 60e3;
}
export const ruleSlot = (merchantId: string, t: number) => Math.floor((t - rulePhaseMs(merchantId)) / RULE_EVAL_EVERY_MS);

function parse(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/* ------------------------------------------------------------------ jobs */
async function runJob(kind: string, merchantId: string, p: Record<string, unknown>, attempt: number) {
  // trial / subscription over and the grace days passed (lib/access.ts): queued sends are dropped, not retried
  const acct = await db.merchant.findUnique({ where: { id: merchantId }, select: { trial: true, trialEndsAt: true, paidUntil: true } });
  if (acct && isLocked(acct)) return;
  switch (kind) {
    case "push_send":
      return runPushSend(merchantId, p, attempt);
    case "promotion_push":
      return runPromotionPush(merchantId, p);
    case "automation_trigger":
      return runAutomationTrigger(merchantId, p);
    default:
      throw new Error(`نوع مهمة غير معروف: ${kind}`);
  }
}

/** One push to one customer card. Push-service errors are retried; the OutboxLog row is written once, with the final outcome. */
async function runPushSend(merchantId: string, p: Record<string, unknown>, attempt: number) {
  const customerCardId = String(p.customerCardId ?? "");
  // deleted / erased since it was queued: nothing to deliver, and no new log row carrying the old name (PDPL)
  if (customerCardId && !(await db.customerCard.findFirst({ where: { id: customerCardId, card: { merchantId } }, select: { id: true } }))) return;
  const body = String(p.body ?? "");
  // attempt: the wallet pass gets the message once, on the first try (a retry only re-sends the Web Push)
  const r = await deliverPush({ merchantId, customerCardId, body, url: p.url ? String(p.url) : undefined, attempt });
  if (r.status === "failed" && attempt < MAX_ATTEMPTS) throw new Error(r.result?.error || "تعذّر التوصيل إلى خدمة الإشعارات");
  await logSend({ merchantId, channel: "push", to: String(p.to ?? ""), subject: String(p.subject ?? ""), body, source: String(p.source ?? ""), customerCardId, status: r.status });
  if (r.status === "failed") throw new Error(r.result?.error || "تعذّر التوصيل إلى خدمة الإشعارات");
}

/* ------------------------------------------------------------------ job creation */
export type JobRow = { merchantId: string; kind: string; runAt: Date; dedupeKey: string; payload: string };
/** The three ScheduledJob operations createJobsDeduped needs (db.scheduledJob, or a stand-in in unit tests). */
export type JobStore = {
  findMany(args: { where: { dedupeKey: { in: string[] } }; select: { dedupeKey: true } }): Promise<{ dedupeKey: string | null }[]>;
  createMany(args: { data: JobRow[] }): Promise<{ count: number }>;
  create(args: { data: JobRow }): Promise<unknown>;
};

/**
 * Insert jobs that each carry a unique dedupeKey, in chunks of `chunk` (500): the keys already in the table are skipped
 * (one IN query per chunk, unless `precheck` is false because the caller just did it), the rest go in with ONE
 * createMany, and when that fails — a concurrent fan-out or a second process won the unique index between the check and
 * the insert — the chunk falls back to one create per row, so the others still get in. Duplicate keys inside `rows`
 * are inserted once. Returns how many rows were created. Shared by the rule sends, the mass-push fan-out, the promotion
 * pushes and the automation triggers (three of them used to insert row by row: one round trip per recipient).
 */
export async function createJobsDeduped(rows: JobRow[], o: { store?: JobStore; chunk?: number; precheck?: boolean } = {}): Promise<number> {
  const store = o.store ?? (db.scheduledJob as unknown as JobStore);
  const chunk = Math.max(1, o.chunk ?? 500);
  const seen = new Set<string>();
  const unique = rows.filter((r) => !seen.has(r.dedupeKey) && !!seen.add(r.dedupeKey));
  let created = 0;
  for (let i = 0; i < unique.length; i += chunk) {
    const part = unique.slice(i, i + chunk);
    let data = part;
    if (o.precheck !== false) {
      const existing = new Set((await store.findMany({ where: { dedupeKey: { in: part.map((r) => r.dedupeKey) } }, select: { dedupeKey: true } })).map((j) => j.dedupeKey));
      data = part.filter((r) => !existing.has(r.dedupeKey));
    }
    if (!data.length) continue;
    try {
      created += (await store.createMany({ data })).count;
    } catch {
      for (const d of data) {
        try {
          await store.create({ data: d });
          created++;
        } catch {
          /* unique dedupeKey: queued by someone else meanwhile */
        }
      }
    }
  }
  return created;
}

/* ------------------------------------------------------------------ (c) push rules */
/** Evaluate a merchant's enabled push rules and enqueue each due send once (dedupeKey rule/card/date). */
export async function enqueueRuleSends(merchantId: string, now: Date, lookbackMs: number) {
  const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { id: true, companyName: true, name: true, plan: true, trial: true, trialEndsAt: true, paidUntil: true, settings: true } });
  if (!m) return { enqueued: 0, due: 0, rules: 0 };
  // plan gates at send time: rules switched on during the trial (or before a downgrade) stop with the feature
  const kinds = [...(hasFeature(m, "auto_push") ? ["preset"] : []), ...(hasFeature(m, "custom_push") ? ["custom"] : [])];
  const ruleRows = await db.autoPushRule.findMany({ where: { merchantId, enabled: true, kind: { in: kinds } } });
  if (!ruleRows.length) return { enqueued: 0, due: 0, rules: 0 };
  const [cards, customers, feedbacks] = await Promise.all([
    db.card.findMany({ where: { merchantId }, select: { id: true, name: true, status: true } }),
    // automatic pushes are marketing: only customers who agreed to it (PDPL; QA 2026-12-08 R1). A card whose customer
    // is not loaded here is skipped below («!cu»).
    db.customer.findMany({ where: { merchantId, marketing: true }, select: { id: true, name: true, phone: true, birthday: true, createdAt: true } }),
    db.feedback.findMany({ where: { merchantId, createdAt: { gte: new Date(+now - 60 * DAY) } }, select: { customerId: true, createdAt: true } }),
  ]);
  const activeIds = cards.filter((c) => c.status === "active").map((c) => c.id);
  // only what buildEvents (CardSnap) and the payload below read — not the full row with its `extra` JSON and tokens
  const ccs = await db.customerCard.findMany({
    where: { cardId: { in: activeIds } },
    select: {
      id: true, cardId: true, customerId: true, code: true, createdAt: true, stamps: true, points: true, rewardsAvailable: true, rewardsRedeemed: true,
      visits: true, expiresAt: true, lastVisitAt: true, installedAt: true, lastRewardAt: true, lastRedeemAt: true, referredById: true, status: true,
    },
  });
  const ccById = new Map(ccs.map((c) => [c.id, c]));
  // merchantId already scopes the rows; an IN list of every card id only made the query heavier
  const txs = (
    await db.transaction.findMany({
      // undone operations never fire rules (review 2026-12-12: an undone stamp still sent the feedback / stamp pushes)
      where: { merchantId, kind: { in: ["stamp", "redeem"] }, createdAt: { gte: new Date(+now - 60 * DAY) }, ...NOT_UNDONE },
      select: { customerCardId: true, kind: true, amount: true, balance: true, createdAt: true },
    })
  ).filter((t) => ccById.has(t.customerCardId));
  const rules: EvalRule[] = ruleRows.map((r) => {
    const def = r.kind === "preset" ? ALL_PRESETS.find((p) => p.trigger === r.trigger) : undefined;
    return { id: r.id, trigger: r.trigger, enabled: r.enabled, message: r.message, cardId: r.cardId, config: parseConfig(r.config, def) };
  });
  // the merchant's own RFM bands (settings), not the defaults: «غير نشط» means what their dashboard says it means
  const events = buildEvents({ cards: ccs, txs, customers, feedbacks, now, rfm: merchantRfm(m.settings) });
  const dueAll = dueRules(rules, events, now, { lookbackMs });
  // one send per rule, card and Riyadh calendar day
  const keyOf = (ruleId: string, ccId: string, at: Date) => `rule:${ruleId}:${ccId}:${riyadhDateKey(at)}`;
  // what is already queued is filtered out BEFORE the cap: with the cap first, 500 already-queued sends at the top of
  // the list hid every older one for the rest of the lookback window
  const existing = new Set<string>();
  const allKeys = dueAll.map((d) => keyOf(d.rule.id, d.event.customerCardId, d.dueAt));
  for (let i = 0; i < allKeys.length; i += 500)
    for (const j of await db.scheduledJob.findMany({ where: { dedupeKey: { in: allKeys.slice(i, i + 500) } }, select: { dedupeKey: true } })) if (j.dedupeKey) existing.add(j.dedupeKey);
  const due = dueAll.filter((d) => !existing.has(keyOf(d.rule.id, d.event.customerCardId, d.dueAt))).slice(0, 500);
  const base = publicOrigin();
  const custById = new Map(customers.map((c) => [c.id, c]));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const ruleById = new Map(ruleRows.map((r) => [r.id, r]));
  // «تذكير الإحالة» invites friends: only for cards whose referral program is on and a plan that includes it (it used to
  // go to every new customer, promising a reward that did not exist; review 2026-12-12)
  const referralCards = new Set<string>();
  if (hasFeature(m, "referral") && ruleRows.some((r) => r.trigger === "referral_reminder"))
    for (const c of await db.card.findMany({ where: { id: { in: activeIds } } })) if (configFromRow(c).info.referral.enabled) referralCards.add(c.id);
  const rows: JobRow[] = [];
  for (const d of due) {
    if (rows.length >= LOG_CAP) break;
    const dedupeKey = keyOf(d.rule.id, d.event.customerCardId, d.dueAt);
    const cc = ccById.get(d.event.customerCardId);
    const cu = custById.get(d.event.customerId);
    if (!cc || !cu) continue;
    if (d.rule.trigger === "referral_reminder" && !referralCards.has(cc.cardId)) continue;
    const vars = recipientVars({ name: cu.name, stamps: cc.stamps, points: cc.points, rewardsAvailable: cc.rewardsAvailable, serial: cc.code }, m.companyName || m.name, cardById.get(cc.cardId)?.name ?? "", base);
    const rr = ruleById.get(d.rule.id);
    rows.push({
      merchantId, kind: "push_send", runAt: now, dedupeKey,
      payload: JSON.stringify({
        customerCardId: cc.id, to: `${cu.name} · ${cc.code}`, subject: rr?.name || triggerLabel(d.rule.trigger),
        body: fillTemplate(d.rule.message, vars), source: `rule:${d.rule.id}:${cc.id}:${d.dueAt.getTime()}`, ruleId: d.rule.id, dueAt: d.dueAt.toISOString(),
      }),
    });
  }
  // the keys were checked above (before the cap); one createMany instead of one insert per send
  const enqueued = await createJobsDeduped(rows, { precheck: false });
  return { enqueued, due: due.length, rules: new Set(due.map((d) => d.rule.id)).size };
}

/* ------------------------------------------------------------------ (d) scheduled manual pushes */
type Row = Awaited<ReturnType<typeof audienceRows>>[number];

/** Deliver a manual push to each recipient (real Web Push for subscribed devices) + one OutboxLog row each (capped). */
export async function fanOutPush(merchantId: string, brand: string, cardName: string, cardId: string | null, pushId: string, message: string, rows: Row[], subject = "إشعار يدوي") {
  const base = publicOrigin();
  const codes = rows.slice(0, LOG_CAP).map((r) => r.serial.split(" ")[0]).filter(Boolean);
  const ccs = await db.customerCard.findMany({ where: { code: { in: codes }, ...(cardId ? { cardId } : {}) }, select: { id: true, code: true } });
  const idByCode = new Map(ccs.map((c) => [c.code, c.id]));
  let sent = 0;
  for (const r of rows.slice(0, LOG_CAP)) {
    const code = r.serial.split(" ")[0] ?? "";
    const row = await logSend({
      merchantId, channel: "push", to: `${r.name} · ${code || r.phone}`, subject, body: fillTemplate(message, recipientVars(r, brand, cardName, base)),
      source: `push:${pushId}`, customerCardId: idByCode.get(code), deliver: !!idByCode.get(code),
    });
    if (row.status === "sent") sent++;
  }
  if (rows.length > LOG_CAP)
    await logSend({ merchantId, channel: "push", to: `+${rows.length - LOG_CAP} من العملاء الآخرين`, subject: `${subject} (ملخص)`, body: message, source: `push:${pushId}`, deliver: false });
  return sent;
}

/**
 * Queue one push_send job per recipient for a mass push (scheduled manual push, promotion push). dedupeKey =
 * `<fanKey>:<customerCardId>`: running the same fan-out again (retry, restart mid-way, a second process) skips everyone
 * already queued, and each recipient's delivery is retried on its own by the job machinery. Rows map to their first
 * card (restricted to cardId when given), as the immediate fanOutPush does.
 */
export async function enqueuePushFanOut(o: { merchantId: string; fanKey: string; source: string; subject: string; message: string; brand: string; cardName: string; cardId: string | null; rows: Row[]; runAt?: Date }) {
  const base = publicOrigin();
  const firstCode = (r: Row) => r.serial.split(" ")[0] ?? "";
  const keyOf = (ccId: string) => `${o.fanKey}:${ccId}`;
  let queued = 0;
  let recipients = 0;
  for (let i = 0; i < o.rows.length; i += 500) {
    const chunk = o.rows.slice(i, i + 500);
    const codes = chunk.map(firstCode).filter(Boolean);
    const ccs = codes.length ? await db.customerCard.findMany({ where: { code: { in: codes }, card: { merchantId: o.merchantId }, ...(o.cardId ? { cardId: o.cardId } : {}) }, select: { id: true, code: true } }) : [];
    const idByCode = new Map(ccs.map((c) => [c.code, c.id]));
    const data: JobRow[] = [];
    const seen = new Set<string>();
    for (const r of chunk) {
      const ccId = idByCode.get(firstCode(r));
      if (!ccId || seen.has(ccId)) continue;
      seen.add(ccId);
      recipients++;
      data.push({
        merchantId: o.merchantId, kind: "push_send", runAt: o.runAt ?? new Date(), dedupeKey: keyOf(ccId),
        payload: JSON.stringify({ customerCardId: ccId, to: `${r.name} · ${firstCode(r)}`, subject: o.subject, body: fillTemplate(o.message, recipientVars(r, o.brand, o.cardName, base)), source: o.source }),
      });
    }
    // already-queued recipients are skipped, the rest inserted in one statement (per-row fallback on a race)
    queued += await createJobsDeduped(data);
  }
  return { queued, recipients };
}

/* ------------------------------------------------------------------ (g) stamp life → wallet passes */
/** How often each stamp card's wallet holders are checked for expired stamps (a pass is at most this stale). */
export const STAMP_REFRESH_EVERY_MS = 60 * 60e3;

/** Holders checked per stamp card per tick; a bigger card's scan continues from its last id on the next tick. */
export const STAMP_REFRESH_PAGE = 100;

/**
 * Stamp life makes stamps expire silently: the scanner stops counting them, but a pass already in Apple / Google Wallet
 * keeps showing them until something else syncs it. Once an hour per stamp card (at once with `force`, used by the
 * manual tick), every holder whose pass is in a wallet is checked: when fewer stamps are valid now than were valid at
 * the pass's last sync, the pass is re-synced ("stamps expired"). Nothing to do when no wallet is configured.
 * Round 8: at most STAMP_REFRESH_PAGE holders per card per tick (id order, cursor kept in memory, continued next tick —
 * the step used to load every holder of every card and await each sync serially), and the syncs go through the shared
 * wallet queue (SYNC_CONCURRENCY at a time, one in flight per card). A manual tick waits for its page's syncs so the
 * result it reports is final; an interval tick does not.
 */
export async function refreshExpiredStampPasses(now: Date, merchantId?: string, force = false) {
  if (!appleConfig() && !googleConfig()) return 0;
  const s = state();
  const cards = await db.card.findMany({ where: { ...(merchantId ? { merchantId } : {}), type: "stamp", status: { not: "paused" } } });
  let synced = 0;
  const waits: Promise<void>[] = [];
  for (const card of cards) {
    const cfg = configFromRow(card);
    if (!(Number(cfg.settings.stampLifeDays) > 0)) continue;
    const cursor = s.stampRefreshScan[card.id]; // set while a scan of this card is still in progress
    if (cursor === undefined) {
      if (!force && +now - (s.lastStampRefreshAt[card.id] ?? 0) < STAMP_REFRESH_EVERY_MS) continue;
      s.lastStampRefreshAt[card.id] = +now;
    }
    const holders = await db.customerCard.findMany({
      where: { cardId: card.id, status: { not: "removed" }, stamps: { gt: 0 }, ...(cursor ? { id: { gt: cursor } } : {}), OR: [{ appleDevices: { some: {} } }, { installedVia: "google" }, { extra: { contains: "googleSavedAt" } }] },
      select: { id: true, stamps: true, createdAt: true, walletUpdatedAt: true },
      orderBy: { id: "asc" },
      take: STAMP_REFRESH_PAGE,
    });
    if (holders.length < STAMP_REFRESH_PAGE) delete s.stampRefreshScan[card.id];
    else s.stampRefreshScan[card.id] = holders[holders.length - 1].id;
    if (!holders.length) continue;
    // one query for the page (not one per holder): the stamp-earning rows of these holders, newest first, grouped in memory
    const txByHolder = new Map<string, { kind: string; amount: number; createdAt: Date; note: string }[]>();
    const rows = await db.transaction.findMany({
      where: { customerCardId: { in: holders.map((h) => h.id) }, kind: { in: [...STAMP_EARN_KINDS] }, amount: { gt: 0 }, NOT: { device: { contains: ":undo" } } },
      orderBy: { createdAt: "desc" },
      select: { customerCardId: true, kind: true, amount: true, createdAt: true, note: true },
    });
    for (const t of rows) {
      const list = txByHolder.get(t.customerCardId) ?? [];
      if (list.length < 80) list.push(t);
      txByHolder.set(t.customerCardId, list);
    }
    for (const h of holders) {
      const txs = txByHolder.get(h.id) ?? [];
      const opts = { stamps: h.stamps, issuedAt: h.createdAt };
      // the pass built at the last sync counted the stamps valid then; only a drop since needs a new version
      if (stampLife(txs, cfg, now, opts).active >= stampLife(txs, cfg, h.walletUpdatedAt, opts).active) continue;
      const p = queueWalletSync(h.id, { reason: "stamps expired" });
      if (force) waits.push(p);
      synced++;
    }
  }
  if (waits.length) await Promise.all(waits);
  return synced;
}

/**
 * (d) Due scheduled manual pushes → one push_send job per recipient (dedupeKey push:<id>:<customerCardId>), then the
 * message is "sent" (= queued; the jobs deliver and log each recipient, step (a) of the same tick starts at once).
 * A message left in "sending" by an interrupted fan-out is picked up again after SENDING_STALE_MS, and a failed fan-out
 * is retried in 5 min: both re-run the fan-out, which skips every recipient already queued — nobody gets it twice.
 */
export async function sendDueScheduledPushes(now: Date, merchantId?: string) {
  const list = await db.pushMessage.findMany({
    where: { ...(merchantId ? { merchantId } : {}), OR: [{ status: "scheduled", scheduledAt: { lte: now } }, { status: "sending", scheduledAt: { lte: new Date(+now - SENDING_STALE_MS) } }] },
    orderBy: { scheduledAt: "asc" },
    take: 20,
  });
  let n = 0;
  for (const p of list) {
    const claimed = await db.pushMessage.updateMany({ where: { id: p.id, status: p.status }, data: { status: "sending" } });
    if (claimed.count !== 1) continue;
    try {
      const m = await db.merchant.findUniqueOrThrow({ where: { id: p.merchantId }, select: { companyName: true, name: true } });
      const brand = m.companyName || m.name;
      const card = p.cardId ? await db.card.findUnique({ where: { id: p.cardId }, select: { id: true, name: true, status: true } }) : null;
      let recipients = 0;
      const fan = { merchantId: p.merchantId, fanKey: `push:${p.id}`, source: `push:${p.id}`, subject: "إشعار مجدول", brand };
      if (p.audience.startsWith("customer:")) {
        // single-customer push scheduled from the customer profile (its text is sent as written, no placeholders)
        const cc = await db.customerCard.findFirst({ where: { customerId: p.audience.slice(9), card: { merchantId: p.merchantId }, ...(p.cardId ? { cardId: p.cardId } : {}) }, include: { customer: true } });
        // marketing consent is checked again at send time: the customer may have withdrawn it since it was scheduled
        if (cc && cc.customer.marketing) {
          const key = `${fan.fanKey}:${cc.id}`;
          if (!(await db.scheduledJob.findUnique({ where: { dedupeKey: key }, select: { id: true } })))
            await db.scheduledJob
              .create({ data: { merchantId: p.merchantId, kind: "push_send", runAt: new Date(), dedupeKey: key, payload: JSON.stringify({ customerCardId: cc.id, to: `${cc.customer.name} · ${cc.code}`, subject: fan.subject, body: p.message, source: fan.source }) } })
              .catch(() => null); // unique dedupeKey: already queued
          recipients = 1;
        }
      } else {
        const rows = card && card.status === "active" ? await audienceRows(p.merchantId, cleanRules(parseAudience(p.audience).rules), "push", card.id) : [];
        await enqueuePushFanOut({ ...fan, message: p.message, cardName: card?.name ?? "", cardId: card?.id ?? null, rows });
        recipients = rows.length;
      }
      await db.pushMessage.update({ where: { id: p.id }, data: { status: "sent", recipients } });
      n++;
    } catch (e) {
      console.error("[scheduler] scheduled push failed", p.id, e);
      await db.pushMessage.update({ where: { id: p.id }, data: { status: "scheduled", scheduledAt: new Date(Date.now() + 5 * 60e3) } }).catch(() => null);
    }
  }
  return n;
}

/* ------------------------------------------------------------------ (e) promotions */
type PromoPush = { at?: string; text?: string; active?: boolean };
function promoPushes(p: { id: string; config: string; startsAt: Date | null; endsAt: Date | null }) {
  const cfg = parse(p.config) as { pushStart?: PromoPush; pushEnd?: PromoPush };
  const out: { which: "start" | "end"; at: Date; text: string }[] = [];
  for (const [which, v, fallback] of [["start", cfg.pushStart, p.startsAt], ["end", cfg.pushEnd, p.endsAt]] as const) {
    if (!v?.active || !String(v.text ?? "").trim()) continue;
    const at = v.at ? new Date(v.at) : fallback;
    if (!at || isNaN(+at)) continue;
    out.push({ which, at, text: String(v.text).trim() });
  }
  return out;
}

/** Create (once) a promotion_push job for every active promotion push from 2 days ago to 60 days ahead. */
export async function schedulePromotionPushes(now: Date, merchantId?: string) {
  const promos = await db.promotion.findMany({ where: { ...(merchantId ? { merchantId } : {}), status: "active" }, select: { id: true, merchantId: true, config: true, startsAt: true, endsAt: true } });
  const rows: JobRow[] = [];
  for (const p of promos) {
    for (const x of promoPushes(p)) {
      if (+x.at < +now - 2 * DAY || +x.at > +now + 60 * DAY) continue;
      rows.push({ merchantId: p.merchantId, kind: "promotion_push", runAt: x.at, dedupeKey: `promo:${p.id}:${x.which}:${x.at.toISOString()}`, payload: JSON.stringify({ promotionId: p.id, which: x.which, at: x.at.toISOString() }) });
    }
  }
  // one existence check per 500 (not one findUnique per push every minute) and one insert statement
  return createJobsDeduped(rows);
}

async function runPromotionPush(merchantId: string, p: Record<string, unknown>) {
  const promo = await db.promotion.findFirst({ where: { id: String(p.promotionId ?? ""), merchantId } });
  if (!promo) throw new Error("العرض لم يعد موجودًا");
  const x = promoPushes(promo).find((y) => y.which === p.which && y.at.toISOString() === p.at);
  if (promo.status !== "active" || !x) return; // edited / paused since: the new time gets its own job
  const m = await db.merchant.findUniqueOrThrow({ where: { id: merchantId }, select: { companyName: true, name: true } });
  const card = promo.cardId ? await db.card.findUnique({ where: { id: promo.cardId }, select: { id: true, name: true, status: true } }) : null;
  // a promotion tied to a card that was deleted since must not fall back to the whole customer base
  if (promo.cardId && !card) return;
  if (card && card.status !== "active") return;
  const rows = await audienceRows(merchantId, [], "push", card?.id);
  // per-recipient jobs: a retry of this job (or a crash mid-way) never re-sends to customers already queued
  await enqueuePushFanOut({
    merchantId, fanKey: `promo-push:${promo.id}:${x.which}:${x.at.toISOString()}`, source: `push:promo-${promo.id}`,
    subject: x.which === "start" ? `بداية العرض: ${promo.name}` : `نهاية العرض: ${promo.name}`,
    message: x.text, brand: m.companyName || m.name, cardName: card?.name ?? "", cardId: card?.id ?? null, rows,
  });
}

/* ------------------------------------------------------------------ (f) date-based automation triggers */
/** A daily trigger fires at its time (Riyadh) or up to this long after (server was down / just enabled) — never later. */
export const TRIGGER_CATCH_UP_MS = 3 * 36e5;
/** Customers read per page / at most per trigger and tick; a bigger merchant is covered over the next ticks. */
const TRIGGER_PAGE = 1000;
const TRIGGER_SCAN_PER_TICK = 5000;

function hhmm(v: unknown, fallback: [number, number]): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? "").trim());
  return m && +m[1] < 24 && +m[2] < 60 ? [+m[1], +m[2]] : fallback;
}

/** Is a "scheduled" trigger (daily / weekly / monthly) due on this Riyadh day? Day 31 in a 30-day month → the last day. */
export function scheduledOn(c: Record<string, unknown>, day: { y: number; m: number; d: number; wd: number }) {
  if (c.frequency === "weekly") return Number(c.weekday) === day.wd;
  if (c.frequency === "monthly") {
    const last = new Date(Date.UTC(day.y, day.m + 1, 0)).getUTCDate();
    return Math.min(Math.max(1, Number(c.dayOfMonth) || 1), last) === day.d;
  }
  return c.frequency === "daily" || !c.frequency;
}

/**
 * Enqueue one automation_trigger job per (automation, trigger, customer, Riyadh day) for enabled birthday / scheduled
 * triggers whose time (Riyadh) has come today. Birthdays: 29/02 is celebrated on 28/02 in non-leap years.
 */
export async function enqueueAutomationTriggers(now: Date, merchantId?: string) {
  const autos = await db.automation.findMany({ where: { ...(merchantId ? { merchantId } : {}), enabled: true, status: "active", OR: [{ graph: { contains: "\"birthday\"" } }, { graph: { contains: "\"scheduled\"" } }] } });
  const day = riyadhParts(now);
  const dayKey = riyadhDateKey(now);
  const scans = state().triggerScan;
  for (const k of Object.keys(scans)) if (!k.endsWith(`:${dayKey}`)) delete scans[k]; // other days' cursors
  let n = 0;
  const allowed = new Map<string, boolean>();
  for (const a of autos) {
    if (!allowed.has(a.merchantId)) {
      const m = await db.merchant.findUnique({ where: { id: a.merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
      allowed.set(a.merchantId, !!m && hasFeature(m, "custom_push"));
    }
    if (!allowed.get(a.merchantId)) continue;
    const g = parseGraph(a.graph);
    for (const t of g.nodes.filter((x) => x.kind === "trigger" && x.enabled && (x.type === "birthday" || x.type === "scheduled"))) {
      const [h, mi] = hhmm(t.config.time, t.type === "birthday" ? [10, 0] : [9, 0]);
      const at = riyadhTime(day.y, day.m, day.d, h, mi);
      if (+now < +at) continue;
      const scanKey = `${a.id}:${t.id}:${dayKey}`;
      // in the catch-up window: page on from the cursor (later ticks only read customers who joined since);
      // after it: only finish a scan that has not reached the end yet (a very big merchant)
      if (+now - +at > TRIGGER_CATCH_UP_MS && (!scans[scanKey] || scans[scanKey].done)) continue;
      if (t.type === "scheduled" && !scheduledOn(t.config, day)) continue;
      const scan = (scans[scanKey] ??= { after: "", done: false });
      const keyOf = (cid: string) => `auto:${a.id}:${t.id}:${cid}:${dayKey}`;
      let scanned = 0;
      while (scanned < TRIGGER_SCAN_PER_TICK) {
        // id order (cuid: creation order) as the paging cursor; birthdays: only customers who gave one
        const page = await db.customer.findMany({
          where: { merchantId: a.merchantId, ...(t.type === "birthday" ? { birthday: { not: "" } } : {}), ...(scan.after ? { id: { gt: scan.after } } : {}) },
          select: { id: true, name: true, birthday: true },
          orderBy: { id: "asc" },
          take: TRIGGER_PAGE,
        });
        scanned += page.length;
        if (page.length) scan.after = page[page.length - 1].id;
        if (page.length < TRIGGER_PAGE) scan.done = true;
        const customers = page.filter((c) => t.type !== "birthday" || isBirthdayToday(c.birthday, now));
        // customers already queued today are skipped; the rest go in with one statement per 500 (was one insert each)
        if (customers.length)
          n += await createJobsDeduped(
            customers.map((c) => ({
              merchantId: a.merchantId, kind: "automation_trigger", runAt: now, dedupeKey: keyOf(c.id),
              payload: JSON.stringify({ automationId: a.id, triggerId: t.id, triggerType: t.type, customerId: c.id, day: dayKey, label: `${a.name} · ${c.name}` }),
            })),
          );
        if (page.length < TRIGGER_PAGE) break;
      }
    }
  }
  return n;
}

async function runAutomationTrigger(merchantId: string, p: Record<string, unknown>) {
  const a = await db.automation.findFirst({ where: { id: String(p.automationId ?? ""), merchantId } });
  if (!a || !a.enabled) return; // deleted / stopped since it was queued
  const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
  if (!m || !hasFeature(m, "custom_push")) return; // plan no longer includes automations
  const customerId = String(p.customerId ?? "");
  if (!(await db.customer.findFirst({ where: { id: customerId, merchantId }, select: { id: true } }))) return; // deleted / erased since
  const type = String(p.triggerType ?? "");
  await runAutomation(a.id, customerId, { test: false, triggerType: type, source: type === "birthday" ? "عيد الميلاد" : "مجدول" });
}

/* ------------------------------------------------------------------ PDPL erasure */
/**
 * ScheduledJob rows whose payload names one of these customers / customer cards (push_send: "name · serial" + the card
 * id; automation_trigger: the customer id + "automation · name"). For an erasure:
 * `db.scheduledJob.deleteMany({ where: scheduledJobsOf(merchantId, customerIds, customerCardIds) })` in the same
 * transaction as the customer delete (any status: done rows keep the name too). At most ~200 ids per call.
 */
export function scheduledJobsOf(merchantId: string, customerIds: string[], customerCardIds: string[]) {
  return {
    merchantId,
    OR: [
      ...customerIds.filter(Boolean).map((id) => ({ payload: { contains: `"customerId":${JSON.stringify(id)}` } })),
      ...customerCardIds.filter(Boolean).map((id) => ({ payload: { contains: `"customerCardId":${JSON.stringify(id)}` } })),
    ],
  };
}

/** Delete those rows (chunked); returns how many. Safe to call after the customers are gone. */
export async function purgeScheduledJobsFor(merchantId: string, customerIds: string[], customerCardIds: string[]) {
  let n = 0;
  for (let i = 0; i < Math.max(customerIds.length, customerCardIds.length); i += 100) {
    const where = scheduledJobsOf(merchantId, customerIds.slice(i, i + 100), customerCardIds.slice(i, i + 100));
    if (!where.OR.length) continue;
    n += (await db.scheduledJob.deleteMany({ where })).count;
  }
  return n;
}

/* ------------------------------------------------------------------ fast-forward */
/** Make waiting runs / pending jobs / scheduled pushes due now (one by id, or all of a merchant). Then call tick(). */
export async function fastForward(merchantId: string, t: { runId?: string; jobId?: string; pushId?: string; all?: boolean; automationId?: string }) {
  const now = new Date(Date.now() - 1000);
  let n = 0;
  // waiting runs: only the earliest parked path(s) of each run become due (parallel paths keep their own time)
  if (t.runId || t.all || t.automationId) n += await fastForwardRuns({ merchantId, runId: t.runId, automationId: t.automationId });
  if (t.jobId || t.all) n += (await db.scheduledJob.updateMany({ where: { merchantId, status: "pending", ...(t.jobId ? { id: t.jobId } : {}) }, data: { runAt: now } })).count;
  if (t.pushId || t.all) n += (await db.pushMessage.updateMany({ where: { merchantId, status: "scheduled", ...(t.pushId ? { id: t.pushId } : {}) }, data: { scheduledAt: now } })).count;
  return n;
}

/* ------------------------------------------------------------------ listing (dashboard "المهام المجدولة") */
export type ScheduledItem = {
  id: string;
  type: "job" | "run" | "push";
  kind: string; // push_send | promotion_push | automation | scheduled_push
  label: string;
  detail: string;
  status: string; // pending | running | waiting | done | failed | cancelled | scheduled | sent
  dueAt: string | null;
  doneAt: string | null;
  error: string;
  attempts: number;
};

const KIND_LABEL: Record<string, string> = { push_send: "إشعار قاعدة تلقائية", promotion_push: "إشعار عرض", automation: "أتمتة", scheduled_push: "إشعار مجدول", automation_trigger: "بدء أتمتة" };

export async function listScheduled(merchantId: string, o: { automationId?: string; take?: number } = {}): Promise<ScheduledItem[]> {
  const take = o.take ?? 20;
  const recent = new Date(Date.now() - 7 * DAY);
  const runWhere = { merchantId, ...(o.automationId ? { automationId: o.automationId } : {}) };
  const [waiting, doneRuns, autos] = await Promise.all([
    db.automationRun.findMany({ where: { ...runWhere, status: { in: ["waiting", "running"] }, cursor: { not: "" } }, orderBy: { resumeAt: "asc" }, take }),
    db.automationRun.findMany({ where: { ...runWhere, status: { in: ["done", "failed", "cancelled"] }, updatedAt: { gte: recent }, cursor: "", resumeAt: null, context: { contains: "waitNodeId" } }, orderBy: { updatedAt: "desc" }, take: 8 }),
    db.automation.findMany({ where: { merchantId }, select: { id: true, name: true } }),
  ]);
  const custIds = [...waiting, ...doneRuns].map((r) => r.customerId).filter((x): x is string => !!x);
  const names = new Map((await db.customer.findMany({ where: { id: { in: custIds } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const autoName = new Map(autos.map((a) => [a.id, a.name]));
  const runItem = (r: (typeof waiting)[number]): ScheduledItem => {
    let lastMsg = "";
    try {
      const steps = JSON.parse(r.log || "[]") as { status: string; message: string }[];
      lastMsg = [...steps].reverse().find((s) => s.status === "fail")?.message ?? "";
    } catch {}
    return {
      id: r.id, type: "run", kind: "automation", label: autoName.get(r.automationId) ?? "أتمتة محذوفة",
      detail: r.customerId ? names.get(r.customerId) ?? "" : "", status: r.status,
      dueAt: r.resumeAt?.toISOString() ?? null, doneAt: r.status === "waiting" || r.status === "running" ? null : r.updatedAt.toISOString(), error: lastMsg, attempts: 0,
    };
  };
  const items: ScheduledItem[] = [...waiting.map(runItem), ...doneRuns.map(runItem)];
  if (!o.automationId) {
    const [pending, finished, pushes] = await Promise.all([
      db.scheduledJob.findMany({ where: { merchantId, status: { in: ["pending", "running"] } }, orderBy: { runAt: "asc" }, take }),
      db.scheduledJob.findMany({ where: { merchantId, status: { in: ["done", "failed", "cancelled"] }, doneAt: { gte: recent } }, orderBy: { doneAt: "desc" }, take: 10 }),
      db.pushMessage.findMany({ where: { merchantId, OR: [{ status: { in: ["scheduled", "sending"] } }, { status: "sent", scheduledAt: { not: null, gte: recent } }] }, orderBy: { scheduledAt: "asc" }, take }),
    ]);
    for (const j of [...pending, ...finished]) {
      const p = parse(j.payload);
      items.push({
        id: j.id, type: "job", kind: j.kind,
        label: j.kind === "push_send" && String(p.source ?? "").startsWith("push:promo-") ? KIND_LABEL.promotion_push : j.kind === "push_send" && String(p.source ?? "").startsWith("push:") ? KIND_LABEL.scheduled_push : KIND_LABEL[j.kind] ?? j.kind,
        detail: j.kind === "push_send" ? `${String(p.subject ?? "")} · ${String(p.to ?? "")}` : j.kind === "promotion_push" ? (p.which === "start" ? "إشعار بداية العرض" : "إشعار نهاية العرض") : j.kind === "automation_trigger" ? String(p.label ?? "") : "",
        status: j.status, dueAt: j.runAt.toISOString(), doneAt: j.doneAt?.toISOString() ?? null, error: j.lastError, attempts: j.attempts,
      });
    }
    for (const p of pushes)
      items.push({
        id: p.id, type: "push", kind: "scheduled_push", label: KIND_LABEL.scheduled_push, detail: p.message.slice(0, 80),
        status: p.status, dueAt: p.scheduledAt?.toISOString() ?? null, doneAt: p.status === "sent" ? (p.scheduledAt?.toISOString() ?? null) : null, error: "", attempts: 0,
      });
  }
  const open = (s: string) => ["pending", "running", "waiting", "scheduled", "sending"].includes(s);
  return items.sort((a, b) =>
    open(a.status) !== open(b.status) ? (open(a.status) ? -1 : 1)
    : open(a.status) ? +new Date(a.dueAt ?? 0) - +new Date(b.dueAt ?? 0)
    : +new Date(b.doneAt ?? 0) - +new Date(a.doneAt ?? 0),
  );
}

// The loop is started by src/instrumentation.ts only (once per server start). It must NOT self-start on import:
// `next build` imports this module while collecting page data and would otherwise run background jobs against the
// database from inside the build (three loops were seen in the build log before this was removed).
