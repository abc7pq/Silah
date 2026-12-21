// In-process background scheduler. Started once from src/instrumentation.ts (Node runtime) — runs with `next dev` and `next start`.
// Every tick (in this order — the due work first, then the steps that only queue work for later):
//  (a) claims due ScheduledJob rows (pending → running, atomic) and runs them by kind, with retries (max 3, backoff);
//  (b) and (f) were the automation engine (runs and date triggers), removed in round 17C;
//  (e) schedules promotion start/end pushes (Promotion.config.pushStart / pushEnd) as promotion_push jobs (each one fans
//      out into per-recipient push_send jobs when it runs);
//  (c) every 15 min evaluates the merchants' push rules (pushRules.ts) → push_send jobs with a dedupeKey (rule/card/date);
//      each merchant has its own minute in the quarter hour (hash of its id), so they are not all evaluated on one tick;
//  (d) fans due scheduled manual pushes (PushMessage status "scheduled") out into one push_send job per recipient;
//  (g) once an hour per stamp card with a stamp life, re-syncs wallet passes whose stamps expired since their last sync
//      (100 holders per card per tick, continued on the next tick);
//  (h) once a day prunes finished jobs / old outbox rows (RETENTION).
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
import { configFromRow, inHappyHours, parseRiyadhLocal, promoPushAt, stampCountOf, stampLife, STAMP_EARN_KINDS } from "./cardModel";
import { BLOCK_RETRY_MS, canStillWait, pickSendCard, sendBlock, SKIPPED_HINT, SKIPPED_PREFIX, skipMessage, waitOrSkip, WAITING_PAUSED } from "./sendGuard";
import { appleConfig, googleConfig } from "./wallet/env";
import { voidGoogleObject } from "./wallet/google";
import { IN_WALLET_WHERE, queueWalletSync } from "./wallet/sync";
import { VOIDED_PASS_KEEP_DAYS } from "./wallet/webservice";
import { publicOrigin } from "./publicUrl";
import { logSend, fillTemplate, deliverPush } from "./outbox";
import { ALL_PRESETS, buildEvents, dueRules, parseConfig, riyadhDateKey, triggerLabel, VISIT_KINDS, type EvalRule } from "./pushRules";
import { audienceRows, cleanRules, recipientVars } from "@/components/messages/audience";
import { parseAudience } from "@/components/messages/ops";
import { hasFeature } from "./limits";
import { TRIAL_DAYS } from "@/config/plans";
import { maskEmail } from "./phone";
import { Prisma } from "@/generated/prisma/client";

/** the same test as lib/email.ts emailConfigured(), without importing it (email.ts pulls next/server, which the pure
 * unit runner cannot load) */
const emailDeliveryOn = () => !!(process.env.RESEND_API_KEY?.trim() || process.env.SENDGRID_API_KEY?.trim());
import { GRACE_DAYS, isLocked, sendsStopped } from "./access";
import { merchantRfm } from "./rfm";
import { NOT_UNDONE, REFERRAL_NOTES } from "./scanner";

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
/** Due scheduled messages handled per tick: SCHEDULED_PAGES pages of SCHEDULED_PAGE, oldest first (waiting ones excluded from the next page). */
const SCHEDULED_PAGE = 20;
const SCHEDULED_PAGES = 5;

type TickResult = {
  at: string;
  reason: string;
  jobs: { done: number; failed: number; retried: number; skipped: number };
  runsResumed: number;
  rulesEvaluated: boolean;
  ruleJobs: number;
  scheduledPushes: number;
  promotionJobs: number;
  triggerJobs: number;
  /** wallet passes re-synced because stamps expired (g) */
  stampRefresh: number;
  /** (h) rows removed by the daily retention pass (only on the tick that ran it) */
  pruned?: { jobs: number; outbox: number };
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
  /** ticks in a row that ended with a step error (health reports «errors» from 3; review 2026-12-21, OPS-2) */
  errorTicks?: number;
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
 * (h) Retention. Jobs and outbox rows were only ever deleted with their customer; a mass push adds one
 * job and one outbox row per recipient, so the tables grew without bound and every purge (LIKE scans under the write
 * lock) slowed with them. Finished jobs are plumbing (kept a month for the dashboard's recent lists); the outbox is the
 * merchant's «سجل الإرسال», kept OUTBOX_KEEP_DAYS (env, default 180). (Automation runs went with their table, round 20.)
 */
export const RETENTION = {
  jobsDays: 30,
  outboxDays: Math.max(30, Number(process.env.OUTBOX_KEEP_DAYS) || 180),
} as const;
const PRUNE_EVERY_MS = 24 * 36e5;
/** Terminal job statuses: done («تم»), failed («فشل»), cancelled («أُلغي»), skipped («لم تُرسل», round 34). */
export const FINISHED_JOB = ["done", "failed", "cancelled", "skipped"];

export async function pruneOldRows(now: Date, merchantId?: string) {
  const before = (days: number) => new Date(+now - days * DAY);
  const mWhere = merchantId ? { merchantId } : {};
  const jobs = await db.scheduledJob.deleteMany({ where: { ...mWhere, status: { in: FINISHED_JOB }, OR: [{ doneAt: { lt: before(RETENTION.jobsDays) } }, { doneAt: null, createdAt: { lt: before(RETENTION.jobsDays) } }] } });
  const outbox = await db.outboxLog.deleteMany({ where: { ...mWhere, createdAt: { lt: before(RETENTION.outboxDays) } } });
  // voided Apple passes of deleted cards (round 17C): kept VOIDED_PASS_KEEP_DAYS for iPhones that ask late (global only)
  if (!merchantId) await db.voidedPass.deleteMany({ where: { voidedAt: { lt: before(VOIDED_PASS_KEEP_DAYS) } } });
  // sign-ups that never confirmed their e-mail, made no card and whose trial is over (14 days): junk rows a sign-up
  // flood leaves behind (review 2026-12-21, SEC2-2). Only where e-mail delivery exists (a test server confirms nobody),
  // never an account that paid or was activated by hand (paidUntil / trial off), global only
  if (!merchantId && emailDeliveryOn()) {
    // only an account that is truly empty and over: its trial (as extended on /admin) ended more than the grace days
    // ago (no end date = locked), no subscription request waiting for a call, no customers imported, no staff, no
    // locations. Each removal leaves an AdminAudit row (review 2026-12-21C, LC-2: an extended trial, an open request or
    // imported customers were deleted, with only a console line)
    const junkWhere = {
      emailVerifiedAt: null, trial: true, paidUntil: null, createdAt: { lt: before(TRIAL_DAYS) },
      OR: [{ trialEndsAt: null }, { trialEndsAt: { lt: before(GRACE_DAYS) } }],
      cards: { none: {} }, subRequests: { none: {} }, customers: { none: {} }, managers: { none: {} }, locations: { none: {} },
    };
    const junkRows = await db.merchant.findMany({ where: junkWhere, select: { id: true, email: true }, take: 200 });
    if (junkRows.length) {
      const junk = await db.merchant.deleteMany({ where: { ...junkWhere, id: { in: junkRows.map((r) => r.id) } } });
      // the rows the delete matched are the ones still empty now: re-read which ids are gone before auditing them
      const left = new Set((await db.merchant.findMany({ where: { id: { in: junkRows.map((r) => r.id) } }, select: { id: true } })).map((r) => r.id));
      const gone = junkRows.filter((r) => !left.has(r.id));
      // straight to the table (lib/admin.ts adminAudit reads next/headers, which the scheduler must not import)
      if (gone.length)
        await db.adminAudit
          .createMany({ data: gone.map((r) => ({ action: "prune", target: r.id, detail: `حساب غير مؤكد وفارغ بعد انتهاء التجربة: ${maskEmail(r.email)}` })) })
          .catch((e) => console.error("[scheduler] prune audit write failed", e));
      console.log(`[scheduler] prune: ${junk.count} unconfirmed empty sign-up(s) past their trial removed: ${gone.map((r) => maskEmail(r.email)).join(", ")}`);
    }
  }
  return { jobs: jobs.count, outbox: outbox.count };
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
  // instrumentation.ts returns before startScheduler() when SCHEDULER_DISABLED=1, so the flag on the state was never
  // set and /api/health said "stopped" for a deliberately disabled scheduler (found in the round 38 drill): read the
  // env here too, so "disabled" is honest wherever the loop was never started.
  const disabled = !!s.disabled || process.env.SCHEDULER_DISABLED === "1";
  return { running: !!s.timer, disabled, startedAt: s.startedAt ?? null, intervalMs: s.intervalMs ?? null, ticks: s.ticks, lastTick: s.lastTick ?? null, errorTicks: s.errorTicks ?? 0 };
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
    return Promise.resolve({ at, reason: opts.reason ?? "manual", jobs: { done: 0, failed: 0, retried: 0, skipped: 0 }, runsResumed: 0, rulesEvaluated: false, ruleJobs: 0, scheduledPushes: 0, promotionJobs: 0, triggerJobs: 0, stampRefresh: 0, stepErrors: [], ms: 0, error: "scheduler disabled on this machine (SCHEDULER_DISABLED=1)" });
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
  const res: TickResult = { at: now.toISOString(), reason: opts.reason ?? "manual", jobs: { done: 0, failed: 0, retried: 0, skipped: 0 }, runsResumed: 0, rulesEvaluated: false, ruleJobs: 0, scheduledPushes: 0, promotionJobs: 0, triggerJobs: 0, stampRefresh: 0, stepErrors: [], ms: 0 };
  await runSteps(opts.steps ?? tickSteps(opts, now, res), res);
  if (res.stepErrors.length) res.error = res.stepErrors.map((x) => `${x.step}: ${x.error}`).join(" | ").slice(0, 600);
  res.ms = Date.now() - t0;
  s.ticks++;
  s.lastTick = res;
  s.errorTicks = res.stepErrors.length ? (s.errorTicks ?? 0) + 1 : 0;
  const busy = res.jobs.done + res.jobs.failed + res.jobs.retried + res.jobs.skipped + res.runsResumed + res.ruleJobs + res.scheduledPushes + res.promotionJobs + res.triggerJobs;
  if (busy || res.error || res.reason !== "interval")
    console.log(`[scheduler] tick(${res.reason}) jobs ${res.jobs.done}✓/${res.jobs.failed}✗/${res.jobs.retried}↻/${res.jobs.skipped}⊘ · runs ${res.runsResumed} · rules ${res.ruleJobs} · scheduled ${res.scheduledPushes} · promos ${res.promotionJobs} · triggers ${res.triggerJobs}${res.stepErrors.length ? ` · ${res.stepErrors.length} step error(s)` : ""} · ${res.ms}ms`);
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
        // A job interrupted MAX_ATTEMPTS times ends «فشل» with a visible reason instead of being claimed for ever
        // (review 2026-12-21, OPS-7: every restart used to burn an attempt silently)
        const orphan = { ...mWhere, status: "running", runAt: { lt: now } };
        const dead = await db.scheduledJob.updateMany({
          where: { ...orphan, attempts: { gte: MAX_ATTEMPTS } },
          data: { status: "failed", doneAt: now, lastError: `انقطع التشغيل ${MAX_ATTEMPTS} مرات (إعادة تشغيل الخادم)` },
        });
        if (dead.count) console.warn(`[scheduler] ${dead.count} job(s) interrupted ${MAX_ATTEMPTS} times, failed`);
        await db.scheduledJob.updateMany({ where: orphan, data: { status: "pending", lastError: "انقطع التشغيل (إعادة تشغيل الخادم)، يُعاد" } });
      },
    },
    // (a) due jobs first: what is due now is never delayed by the enqueue steps below
    { name: "a:jobs", run: () => runDueJobs(mWhere, res) },
    // (e) promotions → jobs
    { name: "e:promotions", run: async () => void (res.promotionJobs = await schedulePromotionPushes(now, opts.merchantId)) },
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

/**
 * How many jobs run at once inside a tick (round 40, AUT-2). Jobs used to run strictly one after another, and a push
 * waits for its wallet sync (up to 15 s) and the Web Push call (10 s): a 1,000-recipient send took about an hour.
 * Three in flight keep the database pool (5 pooled connections) free for web requests; each claim is still atomic.
 */
export const JOB_CONCURRENCY = 3;

/** One claimed-or-skipped job: claim with a lease, run, settle. Never throws (the loop runs several at once). */
async function runOneJob(j: { id: string; kind: string; merchantId: string; payload: string; attempts: number; runAt: Date; createdAt: Date }, res: TickResult) {
  // claim with a lease (runAt = lease end while running); the real due time is put back when it finishes
  const claimed = await db.scheduledJob.updateMany({ where: { id: j.id, status: "pending" }, data: { status: "running", attempts: { increment: 1 }, runAt: new Date(Date.now() + JOB_LEASE_MS) } });
  if (claimed.count !== 1) return;
  const attempts = j.attempts + 1;
  // the completion writes match the row only while it is still ours ("running"): a job deleted meanwhile (a
  // customer erased, a promotion or card deleted) ends quietly instead of throwing P2025 out of the loop (round 34, L37)
  const finish = (data: Parameters<typeof db.scheduledJob.updateMany>[0]["data"]) => db.scheduledJob.updateMany({ where: { id: j.id, status: "running" }, data });
  try {
    await runJob(j.kind, j.merchantId, parse(j.payload), attempts, j.createdAt);
    await finish({ status: "done", doneAt: new Date(), lastError: "", runAt: j.runAt });
    res.jobs.done++;
  } catch (e) {
    if (e instanceof Postpone) {
      // the account is stopped / the card is paused for now: the job waits, and this claim does not count as an attempt
      await finish({ status: "pending", attempts: j.attempts, runAt: new Date(Date.now() + e.ms), lastError: e.message });
      return;
    }
    if (e instanceof Skip) {
      // the send can no longer go out (consent withdrawn, card removed / test / paused too long): a visible «لم تُرسل»
      await finish({ status: "skipped", doneAt: new Date(), lastError: e.message, runAt: j.runAt });
      res.jobs.skipped++;
      return;
    }
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    if (attempts < MAX_ATTEMPTS) {
      await finish({ status: "pending", runAt: new Date(Date.now() + BACKOFF_MS[attempts - 1]), lastError: msg });
      res.jobs.retried++;
    } else {
      await finish({ status: "failed", doneAt: new Date(), lastError: msg, runAt: j.runAt });
      res.jobs.failed++;
    }
  }
}

/** Due jobs per batch, and at most this many of one merchant in a batch (review 2026-12-21C, PERF-6). */
export const JOB_BATCH = 100;
export const JOB_FAIR_PER_MERCHANT = 20;

/**
 * Fair order of a batch of due jobs: each merchant's oldest first, merchants taken in turns (round robin by rank, then
 * by due time), at most `perMerchant` of one merchant, `take` in all. One merchant's 20,000-recipient push used to hold
 * every other merchant's due jobs for over an hour behind it (one global FIFO by runAt; PERF-6). Pure.
 */
export function fairJobOrder<T extends { id: string; merchantId: string; runAt: Date }>(rows: T[], perMerchant = JOB_FAIR_PER_MERCHANT, take = JOB_BATCH): T[] {
  const byMerchant = new Map<string, T[]>();
  for (const r of [...rows].sort((a, b) => +a.runAt - +b.runAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const l = byMerchant.get(r.merchantId);
    if (l) l.push(r);
    else byMerchant.set(r.merchantId, [r]);
  }
  const ranked: { r: T; rank: number }[] = [];
  for (const l of byMerchant.values()) l.slice(0, Math.max(1, perMerchant)).forEach((r, rank) => ranked.push({ r, rank }));
  return ranked
    .sort((a, b) => a.rank - b.rank || +a.r.runAt - +b.r.runAt || (a.r.id < b.r.id ? -1 : a.r.id > b.r.id ? 1 : 0))
    .slice(0, take)
    .map((x) => x.r);
}

/** The ids of the next fair batch of due pending jobs (the same ranking as fairJobOrder, done in the database). */
async function fairDueIds(merchantId: string | undefined, now: Date): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM (
      SELECT id, "runAt", row_number() OVER (PARTITION BY "merchantId" ORDER BY "runAt", id) AS rn
      FROM "ScheduledJob"
      WHERE status = 'pending' AND "runAt" <= ${now} ${merchantId ? Prisma.sql`AND "merchantId" = ${merchantId}` : Prisma.empty}
    ) x
    WHERE rn <= ${JOB_FAIR_PER_MERCHANT}
    ORDER BY rn, "runAt", id
    LIMIT ${JOB_BATCH}`;
  return rows.map((r) => r.id);
}

/** (a) jobs: fair batches of 100 (fairJobOrder), JOB_CONCURRENCY at a time, until the tick's budget (time / count) is
 * used; jobs queued by a job (fan-outs) follow in a later batch. */
async function runDueJobs(mWhere: { merchantId?: string }, res: TickResult) {
  const jobDeadline = Date.now() + JOB_TICK_BUDGET_MS;
  let jobsSeen = 0;
  while (jobsSeen < JOB_TICK_MAX && Date.now() < jobDeadline) {
    const ids = await fairDueIds(mWhere.merchantId, new Date());
    if (!ids.length) break;
    // still pending when loaded (another process may have claimed some meanwhile; the claim re-checks anyway)
    const due = fairJobOrder(await db.scheduledJob.findMany({ where: { id: { in: ids }, status: "pending" } }));
    if (!due.length) break;
    for (let i = 0; i < due.length; i += JOB_CONCURRENCY) {
      if (jobsSeen >= JOB_TICK_MAX || Date.now() >= jobDeadline) break;
      const chunk = due.slice(i, Math.min(i + JOB_CONCURRENCY, i + JOB_TICK_MAX - jobsSeen));
      jobsSeen += chunk.length;
      await Promise.all(chunk.map((j) => runOneJob(j, res)));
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
/** Thrown by runJob: the job is not run now and waits `ms` without using an attempt. */
export class Postpone extends Error {
  constructor(readonly ms: number, message: string) {
    super(message);
  }
}
/** Thrown by runJob: the send is over without going out; the job ends "skipped" («لم تُرسل») with this reason (round 34). */
export class Skip extends Error {}
/** How long a promotion push waits for a stopped account, and how late it may still go out (the promotion window). */
const PROMO_WAIT_MS = 60 * 60e3;
const PROMO_LATE_MS = 2 * DAY;
/** The reason a send of a stopped (locked / suspended) account ends with. */
const STOPPED_SKIP = `${SKIPPED_PREFIX}الحساب متوقف`;

/** `queuedAt`: when the job row was made (the fixed reference the paused-card wait of M12 is measured from). */
async function runJob(kind: string, merchantId: string, p: Record<string, unknown>, attempt: number, queuedAt: Date) {
  // voiding a deleted card's Google object is not a send: it runs whatever the account's state (round 35, M19)
  if (kind === "google_void") return runGoogleVoid(p);
  // trial / subscription over and the grace days passed (lib/access.ts), or suspended on /admin: queued sends are
  // dropped, not retried
  const acct = await db.merchant.findUnique({ where: { id: merchantId }, select: { trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true } });
  if (acct && sendsStopped(acct)) {
    // a promotion push waits, like a scheduled message, while it is still near its time (review 2026-12-19, L9);
    // everything else (rule sends, fan-out parts) is dropped
    const at = Date.parse(String(p.at ?? ""));
    if (kind === "promotion_push" && at > Date.now() - PROMO_LATE_MS) throw new Postpone(PROMO_WAIT_MS, "الحساب متوقف: ينتظر إعادة التفعيل");
    // a visible «لم تُرسل», not a «تم» for a send that never left (verification review 2026-12-21, AUT-1)
    throw new Skip(STOPPED_SKIP);
  }
  switch (kind) {
    case "push_send":
      return runPushSend(merchantId, p, attempt, queuedAt);
    case "promotion_push":
      return runPromotionPush(merchantId, p);
    case "automation_trigger":
      // the automation engine was removed (round 17C): a leftover job ends visibly as «لم تُرسل», not as «تم»
      throw new Skip(`${SKIPPED_PREFIX}أتمتة قديمة أُلغيت`);
    default:
      throw new Error(`نوع مهمة غير معروف: ${kind}`);
  }
}

/** Mark a deleted card's Google Wallet object INACTIVE by id (queued by voidWalletPasses before the row went). A Google
 *  error is thrown so the job is retried with the usual backoff and ends «فشل» after MAX_ATTEMPTS; an object Google does
 *  not know (the save link was opened, the pass never saved) counts as done. */
async function runGoogleVoid(p: Record<string, unknown>) {
  const cfg = googleConfig();
  const objectId = String(p.objectId ?? "");
  if (!cfg || !objectId) return;
  const r = await voidGoogleObject(cfg, objectId);
  if (!r.ok) throw new Error(`Google Wallet ${r.status}: ${r.detail || "تعذّر إلغاء البطاقة في Google Wallet"}`);
}

/**
 * One push to one customer card. Push-service errors are retried; the OutboxLog row is written once, with the final
 * outcome. Every push_send is marketing, so the guards of lib/sendGuard.ts run again here, at send time (round 34, L16):
 * a paused card makes the job wait (up to 48 h after it was queued), everything else ends it as «لم تُرسل», without a
 * log row (a row would tell the merchant about a withdrawn consent, and a removed card's name must not be re-logged).
 */
async function runPushSend(merchantId: string, p: Record<string, unknown>, attempt: number, queuedAt: Date) {
  const customerCardId = String(p.customerCardId ?? "");
  const cc = customerCardId
    ? await db.customerCard.findFirst({ where: { id: customerCardId, card: { merchantId } }, select: { id: true, status: true, pushOptIn: true, customer: { select: { marketing: true } }, card: { select: { status: true } } } })
    : null;
  // deleted / erased since it was queued: nothing to deliver, and no new log row carrying the old name (PDPL)
  if (!cc) return;
  const block = sendBlock(cc, cc.customer, cc.card);
  if (block) {
    if (waitOrSkip(block, queuedAt) === "wait") throw new Postpone(BLOCK_RETRY_MS, WAITING_PAUSED);
    throw new Skip(skipMessage(block));
  }
  const body = String(p.body ?? "");
  // attempt: the wallet pass gets the message once, on the first try (a retry only re-sends the Web Push)
  const r = await deliverPush({ merchantId, customerCardId, body, url: p.url ? String(p.url) : undefined, attempt });
  if (r.status === "failed" && attempt < MAX_ATTEMPTS) throw new Error(r.result?.error || "تعذّر التوصيل إلى خدمة الإشعارات");
  // erased while the push was on its way: no log row with the old name (round 34, L37)
  if (!(await db.customerCard.findFirst({ where: { id: customerCardId }, select: { id: true } }))) return;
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
  const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { id: true, companyName: true, name: true, plan: true, trial: true, trialEndsAt: true, paidUntil: true, settings: true, suspendedAt: true } });
  // suspended on /admin (or locked): no rule is evaluated, so nothing is queued while it lasts
  if (!m || sendsStopped(m)) return { enqueued: 0, due: 0, rules: 0 };
  // plan gates at send time: rules switched on during the trial (or before a downgrade) stop with the feature
  const kinds = [...(hasFeature(m, "auto_push") ? ["preset"] : []), ...(hasFeature(m, "custom_push") ? ["custom"] : [])];
  const ruleRows = await db.autoPushRule.findMany({ where: { merchantId, enabled: true, kind: { in: kinds } } });
  if (!ruleRows.length) return { enqueued: 0, due: 0, rules: 0 };
  const [cards, customers, feedbacks] = await Promise.all([
    db.card.findMany({ where: { merchantId }, select: { id: true, name: true, type: true, status: true, design: true, settings: true, info: true, formFields: true } }),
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
  const cardOf = new Map(cards.map((k) => [k.id, k]));
  const typeOfCc = new Map(ccs.map((c) => [c.id, cardOf.get(c.cardId)?.type ?? ""]));
  // one parsed config per programme (not per customer card)
  const cfgOfCard = new Map(cards.map((k) => [k.id, configFromRow(k)] as const));
  // visit-mode stamp cards write one row for «أضف زيارتين» (amount = visits × stamps per visit × the happy-hours
  // multiplier at that instant): the row stands for that many visits
  const visitsOfRow = (ccId: string, amount: number, at: Date) => {
    const cfg = cfgOfCard.get(ccById.get(ccId)?.cardId ?? "");
    if (!cfg || cfg.type !== "stamp" || cfg.settings.earnMode !== "visit") return 1;
    const per = Math.max(1, cfg.settings.stampsPerVisit) * (inHappyHours(cfg, at) ? Math.max(1, cfg.settings.happyHours.multiplier) : 1);
    return Math.max(1, Math.round(amount / per));
  };
  // merchantId already scopes the rows; an IN list of every card id only made the query heavier
  const txs = (
    await db.transaction.findMany({
      // undone operations never fire rules (review 2026-12-12: an undone stamp still sent the feedback / stamp pushes).
      // Every visit kind is loaded so the RFM walk knows each visit (round 33); referral payout rows are loaded and marked:
      // they count toward the stamp / point thresholds but are neither visits nor a reason for «طلب تقييم»
      where: { merchantId, kind: { in: ["stamp", "redeem", "points", "spend", "cashback", "visit", "adjust"] }, createdAt: { gte: new Date(+now - 60 * DAY) }, ...NOT_UNDONE },
      select: { customerCardId: true, kind: true, amount: true, balance: true, createdAt: true, purchase: true, note: true, device: true },
    })
  )
    .filter((t) => ccById.has(t.customerCardId))
    .map(({ note, device, ...t }) => {
      const type = typeOfCc.get(t.customerCardId) ?? "";
      const referral = REFERRAL_NOTES.includes(note);
      // what cardModel counts as a visit: every earning kind, and a redeem only on gift (a spend) and coupon cards;
      // a stamp redeem of N rewards is one row with amount N, a gift spend consumes no reward
      const visit = !referral && (VISIT_KINDS.has(t.kind) || (t.kind === "redeem" && (type === "gift" || type === "coupon")));
      const redeemed = t.kind !== "redeem" ? undefined : type === "stamp" ? t.amount : type === "gift" ? 0 : 1;
      const visits = t.kind === "stamp" ? visitsOfRow(t.customerCardId, t.amount, t.createdAt) : 1;
      // a multipass renewal (a scanner adjust row) restarts the card's visit counter; a dashboard «تعديل يدوي» does not
      const reset = t.kind === "adjust" && type === "multipass" && device !== "dashboard";
      return { ...t, referral, visit, redeemed, visits, reset };
    });
  const rules: EvalRule[] = ruleRows.map((r) => {
    const def = r.kind === "preset" ? ALL_PRESETS.find((p) => p.trigger === r.trigger) : undefined;
    return { id: r.id, trigger: r.trigger, enabled: r.enabled, message: r.message, cardId: r.cardId, config: parseConfig(r.config, def) };
  });
  // the stamp count per programme, normalised like the scanner's config, for the completing stamp of a lap (pushRules M9)
  const stampTotal = new Map(cards.map((c) => [c.id, stampCountOf(c.design)] as const));
  // rfm: the same bands the dashboard uses (the defaults since 2026-12-20), so «خامل» means what their dashboard says it means
  // `type`: a pending membership's «بانتظار التفعيل» marker is not an expiry (review 2026-12-21C, TIME-2)
  const events = buildEvents({ cards: ccs.map((c) => ({ ...c, stampTotal: stampTotal.get(c.cardId), type: typeOfCc.get(c.id) })), txs, customers, feedbacks, now, rfm: merchantRfm(m.settings), windowStart: new Date(+now - 60 * DAY) });
  const dueAll = dueRules(rules, events, now, { lookbackMs });
  // one send per rule, card and Riyadh calendar day
  // the segment event is per customer (round 33): its key too, so a late-synced offline scan that re-attributes the
  // transition to another card of the same customer the same day is still one send
  const keyOf = (ruleId: string, ev: { type: string; customerId: string; customerCardId: string }, at: Date) =>
    `rule:${ruleId}:${ev.type === "rfm" ? `c:${ev.customerId}` : ev.customerCardId}:${riyadhDateKey(at)}`;
  // what is already queued is filtered out BEFORE the cap: with the cap first, 500 already-queued sends at the top of
  // the list hid every older one for the rest of the lookback window
  const existing = new Set<string>();
  const allKeys = dueAll.map((d) => keyOf(d.rule.id, d.event, d.dueAt));
  for (let i = 0; i < allKeys.length; i += 500)
    for (const j of await db.scheduledJob.findMany({ where: { dedupeKey: { in: allKeys.slice(i, i + 500) } }, select: { dedupeKey: true } })) if (j.dedupeKey) existing.add(j.dedupeKey);
  const due = dueAll.filter((d) => !existing.has(keyOf(d.rule.id, d.event, d.dueAt))).slice(0, 500);
  const base = publicOrigin();
  const custById = new Map(customers.map((c) => [c.id, c]));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const ruleById = new Map(ruleRows.map((r) => [r.id, r]));
  // «تذكير الإحالة» invites friends: only for cards whose referral program is on and a plan that includes it (it used to
  // go to every new customer, promising a reward that did not exist; review 2026-12-12)
  const referralCards = new Set<string>();
  if (hasFeature(m, "referral") && ruleRows.some((r) => r.trigger === "referral_reminder"))
    for (const c of cards) if (c.status === "active" && cfgOfCard.get(c.id)?.info.referral.enabled) referralCards.add(c.id);
  const rows: JobRow[] = [];
  for (const d of due) {
    if (rows.length >= LOG_CAP) break;
    const dedupeKey = keyOf(d.rule.id, d.event, d.dueAt);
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

/**
 * Queue one push_send job per recipient for a mass push (scheduled manual push, promotion push). dedupeKey =
 * `<fanKey>:<customerCardId>`: running the same fan-out again (retry, restart mid-way, a second process) skips everyone
 * already queued, and each recipient's delivery is retried on its own by the job machinery. Each row (one customer) is
 * sent to ONE of their cards: the first still-held card with push on, else the first still-held card
 * (`pickSendCard`), restricted to cardId when given. Before round 34 the customer's first card was taken even when it
 * was removed or belonged to another programme, and that customer was then silently dropped (L16).
 */
export async function enqueuePushFanOut(o: { merchantId: string; fanKey: string; source: string; subject: string; message: string; brand: string; cardName: string; cardId: string | null; rows: Row[]; runAt?: Date }) {
  const base = publicOrigin();
  const codesOf = (r: Row) => r.serial.split(" ").filter(Boolean);
  const keyOf = (ccId: string) => `${o.fanKey}:${ccId}`;
  let queued = 0;
  let recipients = 0;
  for (let i = 0; i < o.rows.length; i += 500) {
    const chunk = o.rows.slice(i, i + 500);
    const codes = chunk.flatMap(codesOf);
    const ccs = codes.length
      ? await db.customerCard.findMany({ where: { code: { in: codes }, card: { merchantId: o.merchantId }, ...(o.cardId ? { cardId: o.cardId } : {}) }, select: { id: true, code: true, status: true, pushOptIn: true, customerId: true } })
      : [];
    const byCode = new Map(ccs.map((c) => [c.code, c]));
    const data: JobRow[] = [];
    const seen = new Set<string>();
    for (const r of chunk) {
      const cc = pickSendCard(codesOf(r).map((c) => byCode.get(c)).filter((c): c is NonNullable<typeof c> => !!c));
      if (!cc || seen.has(cc.customerId)) continue;
      seen.add(cc.customerId);
      recipients++;
      data.push({
        merchantId: o.merchantId, kind: "push_send", runAt: o.runAt ?? new Date(), dedupeKey: keyOf(cc.id),
        payload: JSON.stringify({ customerCardId: cc.id, to: `${r.name} · ${cc.code}`, subject: o.subject, body: fillTemplate(o.message, recipientVars({ ...r, serial: cc.code }, o.brand, o.cardName, base)), source: o.source }),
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
  const cards = await db.card.findMany({ where: { ...(merchantId ? { merchantId } : {}), type: "stamp", status: { not: "paused" } }, include: { merchant: { select: { trial: true, trialEndsAt: true, paidUntil: true } } } });
  let synced = 0;
  const waits: Promise<void>[] = [];
  for (const card of cards) {
    // a locked account's passes are not rebuilt by the scheduler (review 2026-12-21C, LC-5): the stamps are re-read on
    // the next sync after activation or a scan
    if (isLocked(card.merchant, +now)) continue;
    const cfg = configFromRow(card);
    if (!(Number(cfg.settings.stampLifeDays) > 0)) continue;
    const cursor = s.stampRefreshScan[card.id]; // set while a scan of this card is still in progress
    if (cursor === undefined) {
      if (!force && +now - (s.lastStampRefreshAt[card.id] ?? 0) < STAMP_REFRESH_EVERY_MS) continue;
      s.lastStampRefreshAt[card.id] = +now;
    }
    const holders = await db.customerCard.findMany({
      where: { cardId: card.id, status: { not: "removed" }, stamps: { gt: 0 }, ...(cursor ? { id: { gt: cursor } } : {}), ...IN_WALLET_WHERE() },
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
      // bulk: behind every scan's own sync, and droppable when the queue is full (the next hourly pass finds it again; PERF-5)
      const p = queueWalletSync(h.id, { reason: "stamps expired" }, { bulk: true });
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
  let n = 0;
  // pages of 20, oldest first; a message left waiting (paused card, suspended account) keeps its time, so it is excluded
  // from the next page instead of heading every page and starving the other merchants' due messages (round 34)
  const seen: string[] = [];
  for (let page = 0; page < SCHEDULED_PAGES; page++) {
  const list = await db.pushMessage.findMany({
    where: { ...(merchantId ? { merchantId } : {}), id: { notIn: seen }, OR: [{ status: "scheduled", scheduledAt: { lte: now } }, { status: "sending", scheduledAt: { lte: new Date(+now - SENDING_STALE_MS) } }] },
    orderBy: { scheduledAt: "asc" },
    take: SCHEDULED_PAGE,
  });
  if (!list.length) break;
  for (const p of list) {
    seen.push(p.id);
    const claimed = await db.pushMessage.updateMany({ where: { id: p.id, status: p.status }, data: { status: "sending" } });
    if (claimed.count !== 1) continue;
    try {
      const m = await db.merchant.findUniqueOrThrow({ where: { id: p.merchantId }, select: { companyName: true, name: true, trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true } });
      // a locked account (trial / subscription over) or one suspended on /admin: the message stays scheduled and goes
      // out once the account is active again, instead of showing «sent» while its jobs are dropped (review 2026-12-12)
      // ... but only while it is still near its time: past BLOCK_WAIT_MS (48 h, like a paused card) it ends «لم تُرسل»
      // instead of going out weeks late when the account is activated (review 2026-12-21C, LC-3)
      if (sendsStopped(m)) {
        const late = !canStillWait(p.scheduledAt);
        await db.pushMessage.updateMany({ where: { id: p.id, status: "sending" }, data: late ? { status: "skipped", recipients: 0 } : { status: "scheduled" } });
        if (late) console.log(`[scheduler] scheduled push ${p.id} ${STOPPED_SKIP}`);
        continue;
      }
      const brand = m.companyName || m.name;
      // the programme: null when the message named a card that is gone, undefined when it was not tied to one
      const card = p.cardId ? await db.card.findUnique({ where: { id: p.cardId }, select: { id: true, name: true, status: true } }) : undefined;
      let recipients = 0;
      const fan = { merchantId: p.merchantId, fanKey: `push:${p.id}`, source: `push:${p.id}`, subject: "إشعار مجدول", brand };
      // Round 34 (M12, L13): a send blocked by a PAUSED card stays «مجدول» (scheduledAt untouched, re-checked every
      // tick) until 48 h after its time, then ends «لم تُرسل»; a withdrawn consent, a removed card or a test card end it
      // «لم تُرسل» at once, instead of «أُرسل» to nobody (recipients 0). The status is written with updateMany like the
      // claim: a message deleted meanwhile (customer erased) must not throw (L37).
      // a waiting message keeps its planned recipient count; only a skipped one shows 0
      const settle = (status: "scheduled" | "skipped") => db.pushMessage.updateMany({ where: { id: p.id, status: "sending" }, data: status === "skipped" ? { status, recipients: 0 } : { status } });
      const blocked = async (block: NonNullable<ReturnType<typeof sendBlock>>) => {
        await settle(waitOrSkip(block, p.scheduledAt) === "wait" ? "scheduled" : "skipped");
      };
      if (p.audience.startsWith("customer:")) {
        // single-customer push scheduled from the customer profile (its text is sent as written, no placeholders); it goes
        // to the card it was scheduled on, else to the customer's first still-held card with push on (L16)
        const ccs = await db.customerCard.findMany({
          where: { customerId: p.audience.slice(9), card: { merchantId: p.merchantId }, ...(p.cardId ? { cardId: p.cardId } : {}) },
          select: { id: true, code: true, status: true, pushOptIn: true, customer: { select: { name: true, marketing: true } }, card: { select: { status: true } } },
        });
        const cc = pickSendCard(ccs);
        // consent and the card are checked again at send time: the customer may have withdrawn it, the card may be paused
        const block = sendBlock(cc, cc?.customer, card === null ? null : cc?.card);
        if (block || !cc) {
          await blocked(block ?? "removed");
          continue;
        }
        const key = `${fan.fanKey}:${cc.id}`;
        if (!(await db.scheduledJob.findUnique({ where: { dedupeKey: key }, select: { id: true } })))
          await db.scheduledJob
            .create({ data: { merchantId: p.merchantId, kind: "push_send", runAt: new Date(), dedupeKey: key, payload: JSON.stringify({ customerCardId: cc.id, to: `${cc.customer.name} · ${cc.code}`, subject: fan.subject, body: p.message, source: fan.source }) } })
            .catch(() => null); // unique dedupeKey: already queued
        recipients = 1;
      } else {
        const block = card === null ? "card_gone" : card?.status === "paused" ? "card_paused" : card && card.status !== "active" ? "card_test" : null;
        if (block) {
          await blocked(block);
          continue;
        }
        const rows = await audienceRows(p.merchantId, cleanRules(parseAudience(p.audience).rules), "push", card?.id);
        recipients = (await enqueuePushFanOut({ ...fan, message: p.message, cardName: card?.name ?? "", cardId: card?.id ?? null, rows })).recipients;
      }
      await db.pushMessage.updateMany({ where: { id: p.id, status: "sending" }, data: { status: "sent", recipients } });
      n++;
    } catch (e) {
      console.error("[scheduler] scheduled push failed", p.id, e);
      await db.pushMessage.updateMany({ where: { id: p.id, status: "sending" }, data: { status: "scheduled", scheduledAt: new Date(Date.now() + 5 * 60e3) } }).catch(() => null);
    }
  }
  if (list.length < SCHEDULED_PAGE) break;
  }
  return n;
}

/* ------------------------------------------------------------------ (e) promotions */
type PromoPush = { at?: string; text?: string; active?: boolean };
function promoPushes(p: { id: string; config: string; startsAt: Date | null; endsAt: Date | null }) {
  const cfg = parse(p.config) as { pushStart?: PromoPush; pushEnd?: PromoPush };
  const out: { which: "start" | "end"; at: Date; text: string; legacyAt?: Date }[] = [];
  for (const [which, v, fallback] of [["start", cfg.pushStart, p.startsAt], ["end", cfg.pushEnd, p.endsAt]] as const) {
    if (!v?.active || !String(v.text ?? "").trim()) continue;
    // the push time is typed on the Riyadh clock ("2026-12-20T09:00"), not the server's; a row saved without a time
    // (before round 34) goes out at 09:00 of the first day / 17:00 of the last, not at 00:00 / 23:59 (L10)
    const at = parseRiyadhLocal(promoPushAt(which, v.at, fallback));
    if (!at || isNaN(+at)) continue;
    // legacyAt: the instant that row's push had before round 34 (its start / end instant); a job already made for it
    // means the push went out (or is pending) under the old key, and the moved time must not send it again
    const legacyAt = !String(v.at ?? "").trim() && fallback && !isNaN(+fallback) ? fallback : undefined;
    out.push({ which, at, text: String(v.text).trim(), legacyAt });
  }
  return out;
}

/** dedupeKey of a promotion's start / end push job; `promo:<id>:` is the prefix every job of that promotion shares. */
export const promoJobKey = (promotionId: string, which: "start" | "end", at: Date) => `promo:${promotionId}:${which}:${at.toISOString()}`;

/**
 * The still-pending jobs of these promotions (their start / end pushes and the per-recipient parts a push already fanned
 * out): `db.scheduledJob.deleteMany({ where: pendingPromotionJobsOf(merchantId, ids) })` when a promotion or its card is
 * deleted, so nothing runs for a promotion that is gone (round 34, L12 / L15). Pending only: a running job finishes on
 * its own (it reads the promotion itself) and its completion write would otherwise find no row.
 */
export function pendingPromotionJobsOf(merchantId: string, promotionIds: string[]) {
  const ids = promotionIds.filter(Boolean);
  return { merchantId, status: "pending", OR: ids.length ? ids.flatMap((id) => [{ dedupeKey: { startsWith: `promo:${id}:` } }, { dedupeKey: { startsWith: `promo-push:${id}:` } }]) : [{ id: "" }] };
}

/** Create (once) a promotion_push job for every active promotion push from 2 days ago to 60 days ahead. */
export async function schedulePromotionPushes(now: Date, merchantId?: string) {
  const promos = await db.promotion.findMany({ where: { ...(merchantId ? { merchantId } : {}), status: "active" }, select: { id: true, merchantId: true, config: true, startsAt: true, endsAt: true } });
  const rows: JobRow[] = [];
  const legacy = new Map<string, number>(); // legacy-time key → index in rows (a push whose stored time is empty)
  for (const p of promos) {
    for (const x of promoPushes(p)) {
      if (+x.at < +now - 2 * DAY || +x.at > +now + 60 * DAY) continue;
      if (x.legacyAt) legacy.set(promoJobKey(p.id, x.which, x.legacyAt), rows.length);
      rows.push({ merchantId: p.merchantId, kind: "promotion_push", runAt: x.at, dedupeKey: promoJobKey(p.id, x.which, x.at), payload: JSON.stringify({ promotionId: p.id, which: x.which, at: x.at.toISOString() }) });
    }
  }
  // a push saved before round 34 without a time already has (or had) a job under its old 00:00 / 23:59 key: keep it there
  if (legacy.size) {
    const had = await db.scheduledJob.findMany({ where: { dedupeKey: { in: [...legacy.keys()] } }, select: { dedupeKey: true } });
    const drop = new Set(had.map((j) => legacy.get(j.dedupeKey!)));
    if (drop.size) for (let i = rows.length - 1; i >= 0; i--) if (drop.has(i)) rows.splice(i, 1);
  }
  // one existence check per 500 (not one findUnique per push every minute) and one insert statement
  return createJobsDeduped(rows);
}

async function runPromotionPush(merchantId: string, p: Record<string, unknown>) {
  const promo = await db.promotion.findFirst({ where: { id: String(p.promotionId ?? ""), merchantId } });
  // deleted since it was queued (its pending jobs are deleted with it since round 34; this is the running-job race): over
  if (!promo) return;
  const x = promoPushes(promo).find((y) => y.which === p.which && y.at.toISOString() === p.at);
  if (!x) return; // edited since: the new time gets its own job
  const at = new Date(String(p.at ?? ""));
  // a paused promotion or a paused card waits for its re-activation up to 48 h after the push time, then ends «لم تُرسل»;
  // a test card or a deleted card ends it at once, visibly, instead of a silent «تم» (round 34, L13 / M12)
  if (promo.status !== "active") {
    if (canStillWait(at)) throw new Postpone(BLOCK_RETRY_MS, "العرض موقوف: ينتظر إعادة تفعيله");
    throw new Skip("لم تُرسل: العرض موقوف");
  }
  const m = await db.merchant.findUniqueOrThrow({ where: { id: merchantId }, select: { companyName: true, name: true } });
  const card = promo.cardId ? await db.card.findUnique({ where: { id: promo.cardId }, select: { id: true, name: true, status: true } }) : null;
  // a promotion tied to a card that was deleted since must not fall back to the whole customer base
  if (promo.cardId && !card) throw new Skip(skipMessage("card_gone"));
  if (card && card.status !== "active") {
    const block = card.status === "paused" ? "card_paused" : "card_test";
    if (waitOrSkip(block, at) === "wait") throw new Postpone(BLOCK_RETRY_MS, WAITING_PAUSED);
    throw new Skip(skipMessage(block));
  }
  const rows = await audienceRows(merchantId, [], "push", card?.id);
  // per-recipient jobs: a retry of this job (or a crash mid-way) never re-sends to customers already queued
  await enqueuePushFanOut({
    merchantId, fanKey: `promo-push:${promo.id}:${x.which}:${x.at.toISOString()}`, source: `push:promo-${promo.id}`,
    subject: x.which === "start" ? `بداية العرض: ${promo.name}` : `نهاية العرض: ${promo.name}`,
    message: x.text, brand: m.companyName || m.name, cardName: card?.name ?? "", cardId: card?.id ?? null, rows,
  });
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
    // a google_void job names only the object id (the customer card id inside it): it must outlive the row (round 35, M19)
    kind: { not: "google_void" },
    OR: [
      ...customerIds.filter(Boolean).map((id) => ({ payload: { contains: `"customerId":${JSON.stringify(id)}` } })),
      ...customerCardIds.filter(Boolean).map((id) => ({ payload: { contains: `"customerCardId":${JSON.stringify(id)}` } })),
    ],
  };
}

/** The customer card id / customer id a job payload names, as written by JSON.stringify (no spaces): the SQL side of
 *  scheduledJobsOf, matched with one hashed IN per id list instead of one LIKE '%…%' per id. */
const PAYLOAD_CC_ID = `"customerCardId":"([^"]+)"`;
const PAYLOAD_CUSTOMER_ID = `"customerId":"([^"]+)"`;

/**
 * One set-based DELETE of the ScheduledJob rows that name these customers / customer cards (the same rows as
 * scheduledJobsOf, google_void kept). A PrismaPromise, so it can go inside `db.$transaction([...])`. Before, an erasure
 * ran one deleteMany per 100 ids with 100 `LIKE '%…%'` each over the merchant's jobs: minutes for a card of 20,000
 * holders (review 2026-12-21C, PERF-4).
 */
export function deleteJobsNaming(merchantId: string, customerIds: string[], customerCardIds: string[]) {
  const cids = customerIds.filter(Boolean);
  const ccIds = customerCardIds.filter(Boolean);
  return db.$executeRaw`
    DELETE FROM "ScheduledJob"
    WHERE "merchantId" = ${merchantId} AND kind <> 'google_void'
      AND (substring(payload from ${PAYLOAD_CC_ID}) IN (SELECT unnest(${ccIds}::text[]))
        OR substring(payload from ${PAYLOAD_CUSTOMER_ID}) IN (SELECT unnest(${cids}::text[])))`;
}

/** Delete those rows (one statement); returns how many. Safe to call after the customers are gone. */
export async function purgeScheduledJobsFor(merchantId: string, customerIds: string[], customerCardIds: string[]) {
  if (!customerIds.some(Boolean) && !customerCardIds.some(Boolean)) return 0;
  return deleteJobsNaming(merchantId, customerIds, customerCardIds);
}

/* ------------------------------------------------------------------ fast-forward */
/** Make waiting runs / pending jobs / scheduled pushes due now (one by id, or all of a merchant). Then call tick(). */
export async function fastForward(merchantId: string, t: { jobId?: string; pushId?: string; all?: boolean }) {
  const now = new Date(Date.now() - 1000);
  let n = 0;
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
  status: string; // pending | running | waiting | done | failed | cancelled | skipped | scheduled | sending | sent
  dueAt: string | null;
  doneAt: string | null;
  error: string;
  attempts: number;
};

/** A scheduled message also ends «لم تُرسل» when the account stayed stopped 48 h past its time (LC-3). */
const SKIPPED_PUSH_HINT = SKIPPED_HINT;

const KIND_LABEL: Record<string, string> = { push_send: "إشعار قاعدة تلقائية", promotion_push: "إشعار عرض", automation: "أتمتة", scheduled_push: "إشعار مجدول", automation_trigger: "بدء أتمتة", google_void: "إلغاء بطاقة محذوفة في Google Wallet" };

export async function listScheduled(merchantId: string, o: { take?: number } = {}): Promise<ScheduledItem[]> {
  const take = o.take ?? 20;
  const recent = new Date(Date.now() - 7 * DAY);
  const items: ScheduledItem[] = [];
  {

    const [pending, finished, pushes] = await Promise.all([
      db.scheduledJob.findMany({ where: { merchantId, status: { in: ["pending", "running"] } }, orderBy: { runAt: "asc" }, take }),
      db.scheduledJob.findMany({ where: { merchantId, status: { in: FINISHED_JOB }, doneAt: { gte: recent } }, orderBy: { doneAt: "desc" }, take: 10 }),
      db.pushMessage.findMany({ where: { merchantId, OR: [{ status: { in: ["scheduled", "sending"] } }, { status: { in: ["sent", "skipped"] }, scheduledAt: { not: null, gte: recent } }] }, orderBy: { scheduledAt: "asc" }, take }),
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
        status: p.status, dueAt: p.scheduledAt?.toISOString() ?? null, doneAt: p.status === "sent" || p.status === "skipped" ? (p.scheduledAt?.toISOString() ?? null) : null, error: p.status === "skipped" ? SKIPPED_PUSH_HINT : "", attempts: 0,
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
