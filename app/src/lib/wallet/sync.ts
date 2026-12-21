// One call after any change to a customer card: bumps the pass version, pushes Apple Wallet (APNs → device
// re-downloads the pass) and patches the Google Wallet object. Never throws into the caller (syncWallets).
import { db } from "@/lib/db";
import { appleConfig, googleConfig, type GoogleConfig } from "./env";
import { pushAppleTokens, pushAppleUpdates } from "./apns";
import { buildPkpass, ensureWalletToken } from "./apple";
import { addMessage, googleModels, googleTracked, objectIdFor, upsertClass, upsertObject, voidGoogleObject } from "./google";
import { publicOrigin } from "@/lib/publicUrl";
import { passLocationRows } from "./locations";
import { passTokenHash, walletLog as log } from "./webservice";
import { patchCardExtra } from "./cardExtra";
import { walletMessageValue } from "./content";

export type SyncOpts = {
  /** A push message to show on the pass (Apple: changing back field → lock-screen notification; Google: addMessage). */
  message?: string;
  /** Why (logged). */
  reason?: string;
  /** Public origin for links/images (defaults to NEXT_PUBLIC_APP_URL). */
  origin?: string;
};

export type SyncReport = {
  /** transient: at least one push got no answer (status 0), a 5xx or 429 — worth one retry (the queue does it). */
  apple?: { sent: number; failed: number; removed: number; error?: string; transient?: boolean };
  google?: { ok: boolean; status: number; detail: string }[];
  skipped?: string;
};

/** Apple / Google answered in a way that may pass on a retry: no answer at all (network error, timeout → status 0),
 *  a server error or rate limiting. A 4xx (bad pass, unknown object, 410 / BadDeviceToken — whose registration is
 *  already deleted by pushAppleUpdates) will not change by asking again. */
export function transientFailure(r: SyncReport): boolean {
  const t = (s: number) => s === 0 || s >= 500 || s === 429;
  if (r.apple?.transient) return true;
  return !!r.google?.some((g) => !g.ok && t(g.status));
}

/** The Prisma errors that mean "the row vanished while this sync was queued" (customer deleted, test teardown): P2025, or an
 *  include whose required parent is already gone ("Inconsistent query result"). Anything else is a real failure and is rethrown
 *  so the caller logs it instead of mistaking an outage for a deleted card. */
function rowGone(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === "P2025" || /Inconsistent query result/i.test(e instanceof Error ? e.message : String(e));
}
const nullIfGone = (e: unknown) => {
  if (rowGone(e)) return null;
  throw e;
};

/** Sync now and report (awaited by routes that want the outcome, e.g. the dashboard test button). */
export async function walletSync(customerCardId: string, opts: SyncOpts = {}): Promise<SyncReport> {
  const apple = appleConfig();
  const google = googleConfig();
  // the row (or its card / merchant) can be deleted while this sync is still queued: nothing left to sync (see rowGone)
  const cc = await db.customerCard.findUnique({ where: { id: customerCardId }, include: { card: { include: { merchant: true } }, customer: true, _count: { select: { appleDevices: true } } } }).catch(nullIfGone);
  if (!cc) return { skipped: "البطاقة غير موجودة" };
  // Apple's Last-Modified has 1-second resolution: two syncs in the same second (scan + referral) would make the
  // second one look unchanged (304), so each bump moves the version forward by at least one second.
  const now = new Date(Math.max(Date.now(), (cc.walletUpdatedAt?.getTime() ?? 0) + 1000));
  if (opts.message) {
    // the message lives in `extra`, which the scanner writes too: guarded write (version check + retry)
    const text = opts.message.slice(0, 300);
    const r = await patchCardExtra(cc.id, (extra) => {
      // a repeat of the stored text toggles an invisible mark, or Apple shows no notification (WALLETPROTO-2)
      extra.walletMessage = walletMessageValue(text, extra.walletMessage);
      return { walletUpdatedAt: now };
    }).catch(nullIfGone);
    if (!r) return { skipped: "حُذفت البطاقة أثناء المزامنة" }; // same race, one step later
    cc.extra = r.extra;
  } else {
    // nothing else of the row is touched: no read-modify-write, so no version bump is needed
    const bumped = await db.customerCard.update({ where: { id: cc.id }, data: { walletUpdatedAt: now } }).catch(nullIfGone);
    if (!bumped) return { skipped: "حُذفت البطاقة أثناء المزامنة" };
  }
  cc.walletUpdatedAt = now;
  if (!apple && !google) return { skipped: "محفظتا Apple وGoogle غير مفعّلتين" };

  const report: SyncReport = {};
  const appleWork = async () => {
    if (!apple || cc._count.appleDevices === 0) return;
    const r = await pushAppleUpdates(cc.id);
    const transient = !!r.error || r.statuses.some((s) => s.status === 0 || s.status >= 500 || s.status === 429);
    report.apple = { sent: r.sent, failed: r.failed, removed: r.removed, error: r.error, ...(transient ? { transient } : {}) };
    await log(cc.id, "apple", "push", !r.error && r.failed === 0, r.sent ? 200 : 0, `${opts.reason ?? ""} sent=${r.sent} failed=${r.failed} removed=${r.removed} ${r.error ?? ""} ${r.statuses.map((s) => `${s.status}${s.reason ? ":" + s.reason : ""}`).join(",")}`.trim());
  };
  const googleWork = async () => {
    if (!google || !googleTracked(cc)) return;
    const origin = opts.origin ?? publicOrigin();
    const locations = await passLocationRows(cc.card.merchantId);
    const results: SyncReport["google"] = [];
    try {
      const m = await googleModels(cc, origin, locations);
      const c = await upsertClass(m.cfg, m.cls);
      results.push({ ok: c.ok, status: c.status, detail: `class ${c.action} ${c.detail}`.trim() });
      await log(cc.id, "google", c.action, c.ok, c.status, `${opts.reason ?? ""} class ${c.detail}`.trim());
      const o = await upsertObject(m.cfg, m.obj);
      results.push({ ok: o.ok, status: o.status, detail: `object ${o.action} ${o.detail}`.trim() });
      await log(cc.id, "google", o.action, o.ok, o.status, `${opts.reason ?? ""} object ${o.detail}`.trim());
      if (opts.message && o.ok) {
        const msg = await addMessage(m.cfg, objectIdFor(m.cfg, cc.id), m.content.brand, opts.message);
        results.push({ ok: msg.ok, status: msg.status, detail: `message ${msg.detail}`.trim() });
        await log(cc.id, "google", "message", msg.ok, msg.status, msg.detail);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      results.push({ ok: false, status: 0, detail: msg });
      await log(cc.id, "google", "patch", false, 0, msg);
    }
    report.google = results;
  };
  // Apple and Google do not depend on each other: a slow Google API must not delay the iPhone push (or the reverse)
  await Promise.all([appleWork(), googleWork()]);
  return report;
}

/* ---------------- background queue ----------------
 * Every customer-card write calls syncWallets() and never waits for it. A scheduler tick can write a thousand cards in a
 * few seconds (a mass push), so the syncs are queued and run a few at a time instead of starting hundreds of parallel
 * APNs / Google calls. One card has at most one sync in flight (a second one would race it on walletUpdatedAt and push
 * the same pass twice); a sync reads the card when it runs, so a plain sync of a card that is already waiting adds
 * nothing and is dropped, while one carrying a message is always kept.
 * Round 8: every path that syncs more than one card (card-wide fan-out, pass voiding, the scheduler's stamp-expiry
 * refresh) goes through this queue too, so the one-in-flight-per-card rule holds everywhere; a sync that failed for
 * a transient reason (no answer, 5xx, 429) is queued once more SYNC_RETRY_MS later; the plain-sync dedupe is a map
 * lookup instead of a scan of the whole queue (a fan-out of thousands made it quadratic). */
export const SYNC_CONCURRENCY = 5;
export const SYNC_QUEUE_MAX = 5000;
/** A sync that failed for a transient reason is tried once more after this long (one retry, never a chain). */
export const SYNC_RETRY_MS = 30_000;
/** `bulk`: part of a background sweep (card-wide fan-out, stamp-expiry refresh): a single card's own sync is queued
 *  ahead of every bulk job (PERF-5) */
type Job = { id: string; opts: SyncOpts; retry: boolean; waiters: (() => void)[]; bulk?: boolean };
type Queue = {
  jobs: Job[];
  active: Set<string>;
  /** the waiting plain (no message) job per card id — the dedupe target of another plain sync of that card */
  pending: Map<string, Job>;
  waiters: (() => void)[];
  /** syncs dropped because the queue was full since it last drained (logged, then reset) */
  dropped: number;
};
const gq = globalThis as unknown as { __silahWalletQueue?: Partial<Queue> & { jobs?: Partial<Job>[] } };
// The queue lives on globalThis so HMR copies and route bundles share it — which also means a copy created by an
// OLDER version of this module survives a save that changes its shape (seen on 2026-12-06: `q.active` undefined →
// every first sync threw inside the route handler, 500 after the balance had committed). Rebuild a stale object
// instead of trusting it, keeping any jobs it still holds.
const queue = (): Queue => {
  const q = gq.__silahWalletQueue;
  if (q && Array.isArray(q.jobs) && q.active instanceof Set && q.pending instanceof Map && Array.isArray(q.waiters) && typeof q.dropped === "number") return q as Queue;
  const jobs: Job[] = (Array.isArray(q?.jobs) ? q.jobs : []).filter((j) => typeof j.id === "string").map((j) => ({ id: j.id as string, opts: j.opts ?? {}, retry: !!j.retry, waiters: Array.isArray(j.waiters) ? j.waiters : [], ...(j.bulk ? { bulk: true } : {}) }));
  const pending = new Map<string, Job>();
  for (const j of jobs) if (!j.opts.message && !pending.has(j.id)) pending.set(j.id, j);
  return (gq.__silahWalletQueue = { jobs, active: q?.active instanceof Set ? q.active : new Set(), pending, waiters: Array.isArray(q?.waiters) ? q.waiters : [], dropped: 0 });
};

function pump() {
  const q = queue();
  while (q.active.size < SYNC_CONCURRENCY) {
    const i = q.jobs.findIndex((j) => !q.active.has(j.id));
    if (i < 0) break;
    const [j] = q.jobs.splice(i, 1);
    if (q.pending.get(j.id) === j) q.pending.delete(j.id);
    q.active.add(j.id);
    walletSync(j.id, j.opts)
      .then((r) => {
        if (transientFailure(r)) scheduleRetry(j, `apple=${JSON.stringify(r.apple ?? null)} google=${JSON.stringify(r.google ?? null)}`);
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[wallet:sync]", msg);
        scheduleRetry(j, msg); // a DB hiccup (busy, pool exhausted) is transient too
      })
      .finally(() => {
        q.active.delete(j.id);
        for (const w of j.waiters.splice(0)) w();
        pump();
      });
  }
  if (!q.active.size && !q.jobs.length) {
    for (const w of q.waiters.splice(0)) w();
    if (q.dropped) {
      console.warn(`[wallet:sync] queue drained; ${q.dropped} sync(s) were dropped while it was full (those passes refresh on their next change)`);
      q.dropped = 0;
    }
  }
}

/** One retry, SYNC_RETRY_MS later, through the queue (so it still cannot overlap another sync of the same card). */
function scheduleRetry(j: Job, why: string) {
  const what = `${j.id}${j.opts.reason ? ` (${j.opts.reason})` : ""}`;
  if (j.retry) {
    console.warn(`[wallet:sync] ${what} failed again after retry, giving up: ${why.slice(0, 300)}`);
    return;
  }
  console.warn(`[wallet:sync] ${what} transient failure, retrying in ${SYNC_RETRY_MS / 1000}s: ${why.slice(0, 300)}`);
  const t = setTimeout(() => enqueue(j.id, j.opts, { retry: true }), SYNC_RETRY_MS);
  t.unref?.();
}

/**
 * Queue one sync; resolves when that sync (or the waiting plain sync it joined) has finished. `front`: ahead of the
 * backlog (pass voiding before a delete). `bulk`: one of many from a background sweep (card-wide fan-out, stamp-expiry
 * refresh), queued behind every single card's own sync; `mayDrop`: the stamp-expiry refresh, which re-finds its cards on
 * its next pass. Full queue (SYNC_QUEUE_MAX): a mayDrop sync is dropped and counted, a fan-out's waits at the back (the
 * fan-out pages below FANOUT_LOW_WATER, so it rarely gets there); a single card's
 * own sync (a scan, a redeem, an edit of that card) goes to the FRONT instead and is never dropped (review 2026-12-21C,
 * PERF-5: a scan on a large card's fan-out backlog was dropped and the pass never showed the stamp).
 */
function enqueue(customerCardId: string, opts: SyncOpts, o: { retry?: boolean; front?: boolean; bulk?: boolean; mayDrop?: boolean } = {}): Promise<void> {
  const q = queue();
  if (!opts.message) {
    // a plain sync of this card is already waiting: it reads the row when it runs, so this one adds nothing — join it
    const waiting = q.pending.get(customerCardId);
    if (waiting) {
      if (o.front) {
        // the urgent caller inherits the waiting job: move it ahead of the backlog
        const i = q.jobs.indexOf(waiting);
        if (i > 0) q.jobs.unshift(...q.jobs.splice(i, 1));
      } else if (waiting.bulk && !o.bulk) {
        // a scan joins a sweep's waiting job: it becomes the card's own sync, ahead of the sweep (PERF-5)
        const i = q.jobs.indexOf(waiting);
        if (i >= 0) q.jobs.splice(i, 1);
        waiting.bulk = false;
        const at = q.jobs.findIndex((j) => j.bulk);
        if (at < 0) q.jobs.push(waiting);
        else q.jobs.splice(at, 0, waiting);
      }
      return new Promise((r) => waiting.waiters.push(r));
    }
  }
  // a lock-screen message is never dropped (review 2026-12-12: a big audience lost messages past the cap), nor a single
  // card's own sync (PERF-5: it jumps the backlog instead); only a bulk sweep's sync is, and the sweep finds it again
  const full = q.jobs.length >= SYNC_QUEUE_MAX && !opts.message;
  if (full && o.bulk && o.mayDrop) {
    q.dropped++;
    if (q.dropped === 1 || q.dropped % 500 === 0)
      console.warn(`[wallet:sync] queue full (${SYNC_QUEUE_MAX} waiting): ${q.dropped} sync(s) dropped so far, latest ${customerCardId}${opts.reason ? ` (${opts.reason})` : ""}`);
    return Promise.resolve();
  }
  const job: Job = { id: customerCardId, opts, retry: !!o.retry, waiters: [], ...(o.bulk ? { bulk: true } : {}) };
  if (o.front || (full && !o.bulk)) q.jobs.unshift(job);
  else if (o.bulk) q.jobs.push(job);
  else {
    // a single card's own sync (a scan's stamp) does not wait behind a sweep of thousands: before the first bulk job
    const i = q.jobs.findIndex((j) => j.bulk);
    if (i < 0) q.jobs.push(job);
    else q.jobs.splice(i, 0, job);
  }
  if (!opts.message) q.pending.set(customerCardId, job);
  pump();
  return new Promise((r) => job.waiters.push(r));
}

/** Fire-and-forget: the caller's response never waits for Apple/Google. */
export function syncWallets(customerCardId: string, opts: SyncOpts = {}) {
  void enqueue(customerCardId, opts);
}

/** Same queue, but the promise resolves once that card's sync has run (a manual scheduler tick reports a finished state). */
export function queueWalletSync(customerCardId: string, opts: SyncOpts = {}, o: { bulk?: boolean } = {}): Promise<void> {
  return enqueue(customerCardId, opts, { bulk: !!o.bulk, mayDrop: !!o.bulk });
}

/** Tests / shutdown: resolves once every queued sync has finished. */
export function drainWalletSyncs(): Promise<void> {
  const q = queue();
  if (!q.active.size && !q.jobs.length) return Promise.resolve();
  return new Promise((r) => q.waiters.push(r));
}

/** Tests: queue depth and in-flight count. */
export const walletQueueStats = () => ({ queued: queue().jobs.length, running: queue().active.size });

/**
 * Fan-out after a change that affects every pass of a card (design, info, locations, activation reset): re-sync each
 * customer card that is actually in a wallet (an Apple device registered or a Google save), a few at a time, in the
 * background. Cards nobody added to a wallet only get their version bumped on the next individual sync.
 */
/** Prisma pre-filter for «this customer card may be in a wallet»: a registered iPhone, or any Google evidence (the word,
 *  a save intent, a confirmed save). The in-memory `googleTracked()` / `_count.appleDevices` checks decide after it. */
export const IN_WALLET_WHERE = () => ({ OR: [{ appleDevices: { some: {} } }, { installedVia: "google" }, { extra: { contains: "googleSavedAt" } }, { extra: { contains: "googleConfirmedAt" } }] });

/** Holders read per page by syncCardHolders, and the queue depth under which it reads the next page (PERF-5). */
export const FANOUT_PAGE = 500;
export const FANOUT_LOW_WATER = 500;
const FANOUT_POLL_MS = 500;

/** Resolves once fewer than `n` syncs are waiting (polled: the fan-out is a background task, never awaited by a request). */
async function queueBelow(n: number) {
  while (queue().jobs.length >= n) await new Promise((r) => setTimeout(r, FANOUT_POLL_MS).unref?.());
}

export function syncCardHolders(where: { cardId: string } | { merchantId: string }, opts: SyncOpts = {}) {
  void (async () => {
    // pages by id, each read only once the queue is below the low-water mark: every holder is reached, however large the
    // card (review 2026-12-21C, PERF-5: the whole list went in at once and everything past SYNC_QUEUE_MAX was dropped, so
    // most passes of a 12,000-holder card kept the old design), and a scan on the card still jumps the backlog (bulk)
    let after: string | undefined;
    for (;;) {
      await queueBelow(FANOUT_LOW_WATER);
      const rows = await db.customerCard.findMany({
        where: { ...("cardId" in where ? { cardId: where.cardId } : { card: { merchantId: where.merchantId } }), status: { not: "removed" }, ...IN_WALLET_WHERE(), ...(after ? { id: { gt: after } } : {}) },
        select: { id: true },
        orderBy: { id: "asc" },
        take: FANOUT_PAGE,
      });
      // through the shared queue (not a private 4-wide loop): a holder whose scan is syncing right now is not pushed twice
      for (const r of rows) void enqueue(r.id, opts, { bulk: true });
      if (rows.length < FANOUT_PAGE) break;
      after = rows[rows.length - 1].id;
    }
  })().catch((e) => console.error("[wallet:sync-card]", e instanceof Error ? e.message : e));
}

/**
 * Before a customer's data (or a whole card) is deleted: mark each of the passes that is in a wallet as removed and push that once, so
 * Google Wallet shows it voided right away (the object is patched synchronously) and iPhones are told to refresh.
 * Limit: an iPhone fetches the new pass after the push, and by then the row is gone (the web service answers 401), so
 * Apple keeps the last content until the customer removes it. Bounded to `budgetMs` so a delete never hangs on Wallet.
 */
export async function voidWalletPasses(target: string[] | { cardId: string }, budgetMs = 8000, o: { googleJobs?: boolean } = {}) {
  const scope = Array.isArray(target) ? { customerId: { in: target } } : { cardId: target.cardId };
  if ((Array.isArray(target) && !target.length) || (!appleConfig() && !googleConfig())) return 0;
  const rows = await db.customerCard.findMany({
    where: { ...scope, ...IN_WALLET_WHERE() },
    select: { id: true, installedVia: true, extra: true, card: { select: { merchantId: true } } },
  });
  if (!rows.length) return 0;
  // Google has no «voided pass kept 30 days»: once the row is deleted only the object id is left, so the INACTIVE state
  // must reach Google by id. Card and customer deletes queue one google_void job per tracked object (retried by the
  // scheduler, never dropped for a stopped account); a merchant delete cascades the jobs away, so it voids at once
  // (round 35, M19). The sync below still runs: it is what gets there within the budget in the common case.
  const gcfg = googleConfig();
  const googleRows = gcfg ? rows.filter((r) => googleTracked(r)) : [];
  // a merchant delete: voided now, by id, inside the same budget as the rest (raced below); what the budget did not
  // reach is logged, and the caller's audit line counts the rows, not the voids
  const googleNow = googleRows.length && o.googleJobs === false ? voidGoogleObjectsNow(gcfg!, googleRows.map((r) => r.id)) : Promise.resolve(0);
  if (googleRows.length && o.googleJobs !== false) {
    await db.scheduledJob
      .createMany({
        data: googleRows.map((r) => ({ merchantId: r.card.merchantId, kind: "google_void", runAt: new Date(), dedupeKey: `gvoid:${r.id}`, payload: JSON.stringify({ objectId: objectIdFor(gcfg!, r.id) }) })),
        skipDuplicates: true,
      })
      .catch((e) => console.error("[wallet:void] google_void jobs", e instanceof Error ? e.message : e));
  }
  await db.customerCard.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { status: "removed", pushOptIn: false } });
  // Apple: an iPhone fetches the voided pass after our push, and by then the row is deleted. Keep the voided .pkpass (no
  // customer name in it) with the token hash and the devices for VOIDED_PASS_KEEP_DAYS, and push the devices directly
  // (round 17C): the web service answers from VoidedPass, so the pass shows as void instead of keeping old content.
  if (appleConfig()) await keepVoidedApplePasses(rows.map((r) => r.id)).catch((e) => console.error("[wallet:void]", e instanceof Error ? e.message : e));
  // queued at the front (the row is about to disappear; a backlog of routine syncs must not push it past the budget)
  const reason = Array.isArray(target) ? "customer data deleted" : "card deleted";
  const work = Promise.all([googleNow, ...rows.map((r) => enqueue(r.id, { reason }, { front: true }))]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([work.then(() => true), new Promise<boolean>((r) => (timer = setTimeout(() => r(false), budgetMs)))]);
  clearTimeout(timer);
  if (!done) console.error("[wallet:void] budget of", budgetMs, "ms reached:", reason, rows.length, "rows", googleRows.length && o.googleJobs === false ? "(Google voids may be incomplete)" : "");
  return rows.length;
}

/** Void these customer cards' Google objects now, a few at a time, by id (a merchant delete: its jobs would be
 *  cascaded away with the merchant). Failures are logged; the delete goes on. Returns how many were NOT voided. */
export async function voidGoogleObjectsNow(cfg: GoogleConfig, customerCardIds: string[]) {
  let failed = 0;
  for (let i = 0; i < customerCardIds.length; i += 5) {
    await Promise.all(
      customerCardIds.slice(i, i + 5).map(async (id) => {
        const r = await voidGoogleObject(cfg, objectIdFor(cfg, id)).catch((e) => ({ ok: false, status: 0, action: "patch" as const, detail: e instanceof Error ? e.message : String(e) }));
        if (!r.ok) {
          failed++;
          console.error("[wallet:void] google object", id.slice(0, 8), r.status, r.detail);
        }
      }),
    );
  }
  if (failed) console.error("[wallet:void] google objects not voided:", failed, "of", customerCardIds.length);
  return failed;
}

/** Build and keep the voided Apple pass of each of these customer cards that has registered iPhones, then push them. */
async function keepVoidedApplePasses(ids: string[]) {
  const cfg = appleConfig();
  if (!cfg) return;
  const ccs = await db.customerCard.findMany({
    where: { id: { in: ids }, appleDevices: { some: {} } },
    include: { card: { include: { merchant: true } }, customer: true, appleDevices: true },
  });
  for (const cc of ccs) {
    try {
      const token = await ensureWalletToken(cc);
      // status "removed" → the content builder marks the pass voided; the holder name and branch locations are left out
      const now = new Date(Math.max(Date.now(), cc.walletUpdatedAt.getTime() + 1000));
      const { buffer } = await buildPkpass({ ...cc, status: "removed", walletToken: token, walletUpdatedAt: now, customer: { ...cc.customer, name: "" } }, [], publicOrigin());
      const devices = cc.appleDevices.filter((d) => d.passTypeId === cfg.passTypeId).map((d) => ({ d: d.deviceLibraryId, t: d.pushToken }));
      const data = { passTypeId: cfg.passTypeId, tokenHash: passTokenHash(token), devices: JSON.stringify(devices), pkpass: new Uint8Array(buffer), voidedAt: now };
      await db.voidedPass.upsert({ where: { serial: cc.code }, create: { serial: cc.code, ...data }, update: data });
      await pushAppleTokens(devices.map((x) => x.t), cc.id);
    } catch (e) {
      console.error("[wallet:void]", cc.code.slice(0, 6), e instanceof Error ? e.message : e);
    }
  }
}
