import { fmtHijri } from "./hijri";
import { syncWallets } from "@/lib/wallet/sync";
import { isPublicHttpsUrl } from "./publicHttps";
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { WRITE_TRIES, writeCardGuarded } from "./scanner";
import { publicOrigin } from "./publicUrl";
import { logSend, fillTemplate, missingPlaceholders } from "./outbox";
import { segmentRows, matchRule, type Rule, type Op } from "./segments";
import { configFromRow } from "./cardModel";
import { fmtRiyadh } from "./pushRules";
import { hasFeature, lockedMessage } from "./limits";
import {
  type Graph, type Step, defOf, parseGraph, validateGraph, waitLabel, condText, PLACEHOLDER_KEYS,
  defaultDeliveryGraph, birthdayGiftGraph, winBackGraph,
} from "@/components/automations/model";

export { defaultDeliveryGraph, birthdayGiftGraph, winBackGraph, validateGraph, parseGraph };
export type { Graph, Step };

export type RunStep = {
  nodeId: string; type: string; title: string; status: "ok" | "skip" | "fail" | "info"; message: string; at: string;
  /** parallel path label ("1", "2", "1.2"…) once the run has split into several paths. */
  branch?: string;
};

/** Persist a graph: recomputes status + triggers count from validateGraph. */
export async function saveGraph(id: string, graph: Graph, extra: { name?: string; enabled?: boolean } = {}) {
  const v = validateGraph(graph);
  return db.automation.update({
    where: { id },
    data: { graph: JSON.stringify(graph), status: v.status, triggers: v.triggers, ...(extra.name !== undefined ? { name: extra.name } : {}), ...(extra.enabled !== undefined ? { enabled: extra.enabled } : {}) },
  });
}

const appOrigin = (o?: string) => o || publicOrigin();

function accrueTarget(cardType: string, t: unknown): "stamps" | "points" | "balance" {
  if (t === "stamps" || t === "points" || t === "balance") return t;
  if (cardType === "stamp" || cardType === "multipass") return "stamps";
  if (cardType === "cashback" || cardType === "gift") return "balance";
  return "points";
}
/** Arabic counted noun (nominative): 1 → one, 2 → two, 3–10 → «n few», 11+ → «n many». */
const arN = (n: number, [one, two, few, many]: readonly [string, string, string, string]) =>
  n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;
const TARGET_FORMS = { stamps: ["ختم واحد", "ختمان", "أختام", "ختمًا"], points: ["نقطة واحدة", "نقطتان", "نقاط", "نقطة"] } as const;
const targetAmount = (n: number, key: "stamps" | "points" | "balance") => (key === "balance" ? `${n} ر.س` : arN(n, TARGET_FORMS[key]));

/** Wait step duration in ms (minutes / hours / days). */
export function waitMs(amount: unknown, unit: unknown) {
  const n = Math.max(0, Number(amount) || 0);
  return n * (unit === "minutes" ? 60e3 : unit === "hours" ? 36e5 : 864e5);
}

/**
 * One active path of a run. A run is a set of tokens: each Wait parks only its own token (resumeAt), the other tokens
 * keep executing. Yes/No conditions move the token down one side; a node with several outgoing links splits the token.
 */
export type Token = {
  id: string;
  /** node to execute next */
  node: string;
  /** "" while the run has one path; "1", "2", "1.2"… after a split (shown in the log as «المسار 1»). */
  label: string;
  /** ISO time the token wakes up; absent = ready now. */
  resumeAt?: string;
  waitNodeId?: string;
};

/** Saved in AutomationRun.context so the scheduler can resume a waiting run. */
export type RunContext = {
  ccId: string | null;
  cardId?: string;
  origin?: string;
  triggerType?: string;
  triggerId?: string;
  source?: string;
  /** active tokens (parallel paths). Old runs (before tokens) only have `cursor` + `queue` and are migrated on read. */
  tokens?: Token[];
  /** token id counter */
  seq?: number;
  /** legacy (single cursor): other pending node ids to continue after `cursor`. */
  queue?: string[];
  /** steps executed so far (loop guard across resumes). */
  guard?: number;
  /** wait node of the earliest parked token (listing / scheduled panel). */
  waitNodeId?: string;
};

type Cust = { id: string; name: string; email: string; phone: string; marketing: boolean };
type CC = NonNullable<Awaited<ReturnType<typeof loadCC>>>;
const loadCC = (id: string) => db.customerCard.findUnique({ where: { id }, include: { card: true } });

type Env = {
  a: { id: string; merchantId: string; name: string };
  graph: Graph;
  customer: Cust;
  cc: CC | null;
  vars: Record<string, string>;
  /** fast-forward waits (editor test run). */
  skipWaits: boolean;
  ctx: RunContext;
};

const SEND_TYPES = ["email", "sms", "push", "http", "meta"];
/** total node executions per run (across resumes) — stops loops. */
export const MAX_STEPS = 200;
/** parallel paths alive at once — stops runaway splits. */
export const MAX_TOKENS = 20;

export const branchName = (label: string) => (label ? `المسار ${label}` : "");

/**
 * Start an automation for one customer.
 * - Real runs (test: false): Wait steps really pause their path — the run is stored as status "waiting" with
 *   resumeAt = earliest parked path, and the background scheduler (src/lib/scheduler.ts) resumes it when that time passes.
 *   Other paths (parallel branches) keep running meanwhile.
 * - Test runs (editor «تشغيل»): waits are fast-forwarded unless opts.realWaits is set.
 * - Conditions are evaluated against real customer data (segment engine).
 * - Sends go through logSend(): push is really delivered via Web Push to opted-in devices; email/SMS/HTTP/Meta are log-only.
 * - Accrue / Redeem / Change expiration really update the customer card and write a Transaction (device "api";
 *   test = true when the card is not active).
 */
export async function runAutomation(
  automationId: string,
  customerId?: string | null,
  opts: { test?: boolean; realWaits?: boolean; origin?: string; triggerType?: string; merchantId?: string; source?: string; cardId?: string } = {},
) {
  const test = opts.test ?? true;
  const a = await db.automation.findUnique({ where: { id: automationId } });
  if (!a || (opts.merchantId && a.merchantId !== opts.merchantId)) throw new Error("الأتمتة غير موجودة");
  const merchant = await db.merchant.findUniqueOrThrow({ where: { id: a.merchantId } });
  // automations are a Business feature: after a downgrade (or the end of the trial) the ones switched on earlier stop
  if (!hasFeature(merchant, "custom_push")) throw new Error(lockedMessage("custom_push"));
  const graph = parseGraph(a.graph);
  const steps: RunStep[] = [];
  const log = mkLog(steps);

  const failEarly = async (custId: string | null) => {
    const run = await db.automationRun.create({ data: { merchantId: a.merchantId, automationId: a.id, customerId: custId, status: "failed", log: JSON.stringify(steps) } });
    return { run, steps, status: "failed", sent: 0 };
  };

  // customer
  const customer = customerId
    ? await db.customer.findFirst({ where: { id: customerId, merchantId: a.merchantId } })
    : (await db.customer.findFirst({ where: { merchantId: a.merchantId, NOT: { email: "" } }, orderBy: { createdAt: "desc" } })) ??
      (await db.customer.findFirst({ where: { merchantId: a.merchantId }, orderBy: { createdAt: "desc" } }));
  if (!customer) {
    log(null, "fail", customerId ? "العميل غير موجود" : "لا يوجد عملاء بعد لتجربة الأتمتة عليهم");
    return failEarly(null);
  }

  // trigger
  const triggers = graph.nodes.filter((n) => n.kind === "trigger");
  const trigger =
    (opts.triggerType && triggers.find((t) => t.type === opts.triggerType && t.enabled)) || triggers.find((t) => t.enabled) || triggers[0];
  if (!trigger) {
    log(null, "fail", "لا يوجد محفز في هذه الأتمتة");
    return failEarly(customer.id);
  }

  // customer card (respect the trigger's card filter)
  const cardFilter = (typeof trigger.config.cardId === "string" && trigger.config.cardId ? trigger.config.cardId : undefined) ?? opts.cardId;
  let cc = await db.customerCard.findFirst({ where: { customerId: customer.id, ...(cardFilter ? { cardId: cardFilter } : {}) }, include: { card: true }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] });
  if (!cc && cardFilter) cc = await db.customerCard.findFirst({ where: { customerId: customer.id }, include: { card: true }, orderBy: { createdAt: "desc" } });

  const first = nextOf(graph, trigger.id);
  const tokens: Token[] = first.map((node, i) => ({ id: `k${i}`, node, label: first.length > 1 ? String(i + 1) : "" }));
  const ctx: RunContext = { ccId: cc?.id ?? null, cardId: cc?.cardId ?? cardFilter, origin: opts.origin, triggerType: trigger.type, triggerId: trigger.id, source: opts.source, tokens, seq: tokens.length, guard: 0 };
  const vars = await buildVars(merchant, customer, cc, cardFilter, a.merchantId, opts.origin);
  const skipWaits = test && !opts.realWaits;

  log(trigger, "info", `${test ? "تشغيل تجريبي" : "تشغيل"} للعميل ${customer.name}${cc ? ` · البطاقة ${cc.code}` : ""}${opts.source ? ` · المصدر: ${opts.source}` : ""}`, `المحفز: ${defOf(trigger)?.label ?? trigger.type}`);
  if (!trigger.enabled) log(trigger, "info", "المحفز معطّل — شُغّل في وضع الاختبار فقط");
  if (tokens.length > 1) log(trigger, "info", `انقسم المسار إلى ${tokens.length === 2 ? "مسارين متوازيين" : `${tokens.length} ${tokens.length <= 10 ? "مسارات متوازية" : "مسارًا متوازيًا"}`} يعمل كلٌّ منها باستقلال`);

  const run = await db.automationRun.create({
    data: { merchantId: a.merchantId, automationId: a.id, customerId: customer.id, status: "running", log: JSON.stringify(steps), context: JSON.stringify(ctx) },
  });
  return execute({ a, graph, customer, cc, vars, skipWaits, ctx }, run.id, steps);
}

/** Parse a run's context; old single-cursor runs are migrated to tokens (all ready). */
export function readContext(run: { cursor: string; context: string }): RunContext & { tokens: Token[]; legacy?: boolean } {
  let ctx: RunContext = { ccId: null };
  try {
    const p = JSON.parse(run.context || "{}");
    if (p && typeof p === "object") ctx = { ...ctx, ...p };
  } catch {}
  let tokens = Array.isArray(ctx.tokens)
    ? ctx.tokens.filter((t): t is Token => !!t && typeof t.node === "string" && !!t.node).map((t, i) => ({ ...t, id: String(t.id || `k${i}`), label: String(t.label ?? "") }))
    : null;
  if (!tokens) {
    const legacy = [run.cursor, ...(Array.isArray(ctx.queue) ? ctx.queue : [])].filter((x): x is string => typeof x === "string" && !!x);
    tokens = legacy.map((node, i) => ({ id: `k${i}`, node, label: legacy.length > 1 ? String(i + 1) : "" }));
    ctx.seq = tokens.length;
    ctx.queue = [];
    return { ...ctx, tokens, legacy: true };
  }
  return { ...ctx, tokens };
}

/**
 * Continue a waiting run: wakes every parked token whose time has come (the others stay parked).
 * The caller (scheduler) must have claimed it (status "waiting" → "running") — see resumeDueRun().
 */
export async function resumeAutomationRun(runId: string) {
  const run = await db.automationRun.findUnique({ where: { id: runId } });
  if (!run) throw new Error("التشغيل غير موجود");
  let steps: RunStep[] = [];
  try {
    const p = JSON.parse(run.log || "[]");
    if (Array.isArray(p)) steps = p;
  } catch {}
  const { legacy, ...ctx } = readContext(run);
  const log = mkLog(steps);
  const close = async (status: "cancelled" | "failed", msg: string) => {
    log(null, status === "failed" ? "fail" : "info", msg, "النهاية");
    const r = await db.automationRun.update({ where: { id: run.id }, data: { status, cursor: "", resumeAt: null, log: JSON.stringify(steps), context: JSON.stringify({ ...ctx, tokens: [] }) } });
    return { run: r, steps, status, sent: countSent(steps) };
  };
  const a = await db.automation.findUnique({ where: { id: run.automationId } });
  if (!a) return close("cancelled", "حُذفت الأتمتة — أُلغي استكمال التشغيل");
  if (!a.enabled) return close("cancelled", "الأتمتة موقوفة — أُلغي استكمال التشغيل");
  const customer = run.customerId ? await db.customer.findFirst({ where: { id: run.customerId, merchantId: a.merchantId } }) : null;
  if (!customer) return close("failed", "العميل لم يعد موجودًا");
  const merchant = await db.merchant.findUniqueOrThrow({ where: { id: a.merchantId } });
  if (!hasFeature(merchant, "custom_push")) return close("cancelled", lockedMessage("custom_push"));
  const graph = parseGraph(a.graph);
  const cc = ctx.ccId ? await loadCC(ctx.ccId) : null;
  const vars = await buildVars(merchant, customer, cc, ctx.cardId, a.merchantId, ctx.origin);
  const now = Date.now() + 1000;
  let woke = 0;
  for (const t of ctx.tokens) {
    if (t.resumeAt && +new Date(t.resumeAt) > now) continue;
    if (t.resumeAt || legacy) {
      log(byIdOf(graph, t.waitNodeId), "info", "انتهت مدة الانتظار — استُؤنف هذا المسار", "استئناف", t.label);
      woke++;
    }
    delete t.resumeAt;
    delete t.waitNodeId;
  }
  if (!woke && !ctx.tokens.some((t) => !t.resumeAt)) log(null, "info", "لا يوجد مسار حان موعده بعد — أُعيد للانتظار", "استئناف");
  return execute({ a, graph, customer, cc, vars, skipWaits: false, ctx }, run.id, steps);
}

/** Claim a waiting run (atomic) and resume it. Returns null when another worker already claimed it. */
export async function resumeDueRun(runId: string) {
  const claimed = await db.automationRun.updateMany({ where: { id: runId, status: "waiting" }, data: { status: "running" } });
  if (claimed.count !== 1) return null;
  try {
    return await resumeAutomationRun(runId);
  } catch (e) {
    await db.automationRun.update({ where: { id: runId }, data: { status: "failed" } }).catch(() => null);
    throw e;
  }
}

/**
 * Fast-forward: advance the clock of waiting runs to their next wake-up — the earliest parked path(s) become due now,
 * later paths keep their own time. Returns the number of runs advanced. Call the scheduler tick afterwards.
 */
export async function fastForwardRuns(where: { merchantId: string; runId?: string; automationId?: string }) {
  const runs = await db.automationRun.findMany({
    where: { merchantId: where.merchantId, status: "waiting", ...(where.runId ? { id: where.runId } : {}), ...(where.automationId ? { automationId: where.automationId } : {}) },
    take: 500,
  });
  const now = new Date(Date.now() - 1000);
  let n = 0;
  for (const r of runs) {
    const { legacy, ...ctx } = readContext(r);
    const parked = ctx.tokens.filter((t) => t.resumeAt);
    if (parked.length) {
      const min = Math.min(...parked.map((t) => +new Date(t.resumeAt!)));
      for (const t of parked) if (+new Date(t.resumeAt!) <= min + 1000) t.resumeAt = now.toISOString();
    }
    const u = await db.automationRun.updateMany({ where: { id: r.id, status: "waiting" }, data: { resumeAt: now, ...(legacy ? {} : { context: JSON.stringify(ctx) }) } });
    n += u.count;
  }
  return n;
}

function mkLog(steps: RunStep[]) {
  return (s: Step | null | undefined, status: RunStep["status"], message: string, title?: string, branch?: string) =>
    steps.push({
      nodeId: s?.id ?? "", type: s?.type ?? "run", title: title ?? (s ? defOf(s)?.label ?? s.type : "التشغيل"), status, message, at: new Date().toISOString(),
      ...(branch ? { branch } : {}),
    });
}
const countSent = (steps: RunStep[]) => steps.filter((s) => s.status === "ok" && SEND_TYPES.includes(s.type)).length;
const byIdOf = (g: Graph, id?: string) => (id ? g.nodes.find((n) => n.id === id) : undefined);

function nextOf(graph: Graph, id: string, branch?: "yes" | "no") {
  return graph.edges.filter((e) => e.source === id && (branch === undefined || (e.branch ?? "yes") === branch || (!e.branch && branch === "yes"))).map((e) => e.target);
}

async function buildVars(merchant: { companyName: string; name: string }, customer: Cust, cc: CC | null, cardFilter: string | undefined, merchantId: string, origin?: string) {
  // the trigger's card filter is a stored id: only this merchant's card (never another tenant's name / join link)
  const anyCard = cc?.card ?? (cardFilter ? await db.card.findFirst({ where: { id: cardFilter, merchantId } }) : await db.card.findFirst({ where: { merchantId }, orderBy: { createdAt: "asc" } }));
  const base = appOrigin(origin);
  return {
    customerFirstName: customer.name.trim().split(/\s+/)[0] || customer.name,
    brandName: merchant.companyName || merchant.name,
    templateName: anyCard?.name ?? "",
    issueCardLink: cc ? `${base}/app/${cc.code}` : anyCard ? `${base}/join/${anyCard.slug}` : base,
    todayHijri: fmtHijri(new Date()),
  } as Record<string, string>;
}

/**
 * Run every ready token (depth-first, one path at a time) until it ends or reaches a real Wait step (then only that
 * token is parked). When no token is ready: some parked → run "waiting" (resumeAt = earliest), none → "done"/"failed".
 */
async function execute(env: Env, runId: string, steps: RunStep[]) {
  const { a, graph, customer, vars, ctx } = env;
  let cc = env.cc;
  const tokens: Token[] = ctx.tokens ?? [];
  const log = mkLog(steps);
  const fill = (s: unknown) => fillTemplate(String(s ?? ""), vars);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const next = (id: string, branch?: "yes" | "no") => nextOf(graph, id, branch);
  const source = `automation:${a.id}`;
  let guard = ctx.guard ?? 0;
  let seq = ctx.seq ?? tokens.length;
  let looped = false;

  const loadRow = async () => {
    // this customer only (was: the whole customer table of the merchant for every condition step)
    const rows = await segmentRows(a.merchantId, cc?.cardId, { customerId: customer.id });
    return rows.find((r) => r.id === customer.id) ?? (await segmentRows(a.merchantId, undefined, { customerId: customer.id })).find((r) => r.id === customer.id);
  };
  /** The Transaction row of a balance step (written in the same guarded transaction as the balance, see `guarded`). */
  const txRow = (data: { kind: string; amount: number; note: string; balance: number }): Prisma.TransactionUncheckedCreateInput => ({
    merchantId: a.merchantId, customerCardId: cc!.id, device: "api", test: cc!.card.status !== "active", ...data,
  });

  /** Execute one node for a token; returns the nodes to continue with and (Wait) when to continue. */
  const runNode = async (s: Step, L: (status: RunStep["status"], message: string) => void): Promise<{ next: string[]; waitUntil?: Date }> => {
    const c = s.config;
    if (!s.enabled) {
      L("skip", "خطوة معطّلة — تم تجاوزها");
      return { next: s.type === "condition" ? next(s.id, "yes") : next(s.id) };
    }
    try {
      switch (s.type) {
        case "wait": {
          const ms = waitMs(c.amount, c.unit);
          const after = next(s.id);
          if (env.skipWaits || ms <= 0) {
            L("info", `انتظار ${waitLabel(c.amount, c.unit)} — ${ms <= 0 ? "مدة صفرية" : "تم تخطيه في وضع الاختبار"}`);
            return { next: after };
          }
          if (!after.length) {
            L("info", `انتظار ${waitLabel(c.amount, c.unit)} في نهاية المسار — لا خطوات بعده`);
            return { next: [] };
          }
          const until = new Date(Date.now() + ms);
          L("info", `انتظار ${waitLabel(c.amount, c.unit)} — يُستأنف هذا المسار تلقائيًا ${fmtRiyadh(until)} (بتوقيت الرياض)`);
          return { next: after, waitUntil: until };
        }
        case "condition": {
          const segRow = await loadRow(); // fresh: earlier steps (or the customer, while waiting) may have changed data
          const rule: Rule = { field: String(c.field ?? ""), op: String(c.op ?? "eq") as Op, value: c.value === undefined ? undefined : String(c.value) };
          const yes = segRow ? matchRule(segRow, rule) : false;
          const out = next(s.id, yes ? "yes" : "no");
          L("info", `«${condText(c)}» ${yes ? "متحقق ← مسار «نعم»" : "غير متحقق ← مسار «لا»"}${out.length ? "" : " (لا خطوات في هذا المسار)"}`);
          return { next: out };
        }
        case "email":
        case "sms":
        case "push": {
          if (s.type === "push" && cc) cc = (await loadCC(cc.id)) ?? cc;
          const to = s.type === "email" ? customer.email : s.type === "sms" ? customer.phone : cc?.code ?? "";
          const subject = fill(s.type === "email" ? c.subject : c.title);
          const body = fill(c.body);
          const unknown = missingPlaceholders(`${c.subject ?? ""} ${c.title ?? ""} ${c.body ?? ""}`, PLACEHOLDER_KEYS);
          if (!customer.marketing) {
            // automations are marketing flows: nothing goes out without the customer's consent (PDPL; QA 2026-12-08 R1)
            L("skip", "العميل لم يوافق على الرسائل التسويقية — لم تُرسل");
          } else if (!to) {
            L("skip", s.type === "email" ? "لا يوجد بريد إلكتروني للعميل — لم تُرسل" : s.type === "sms" ? "لا يوجد رقم جوال للعميل — لم تُرسل" : "لا توجد بطاقة للعميل — لم يُرسل الإشعار");
          } else if (!body.trim()) {
            L("fail", "نص الرسالة فارغ");
          } else {
            const row = await logSend({ merchantId: a.merchantId, channel: s.type, to, subject, body, source, customerCardId: s.type === "push" ? cc?.id : undefined });
            const tail = `${subject ? ` — «${subject}»` : ""}${unknown.length ? ` (متغيرات غير معروفة: ${unknown.join("، ")})` : ""}`;
            if (s.type !== "push") L("ok", `سُجّلت الرسالة إلى ${to}${tail}`);
            else if (row.status === "sent") L("ok", `أُرسل الإشعار إلى جهاز العميل (${to})${tail}`);
            else if (row.status === "no_subscription") L("skip", `العميل لم يفعّل الإشعارات على جهازه — سُجّل في سجل الإرسال دون توصيل${tail}`);
            else L("fail", `تعذّر توصيل الإشعار (${to}) — راجع سجل الإرسال`);
          }
          return { next: next(s.id) };
        }
        case "http": {
          const url = fill(c.url);
          if (!isPublicHttpsUrl(url)) L("fail", "رابط غير صالح: يجب أن يبدأ بـ https وأن يكون عنوانًا عامًا");
          else {
            await logSend({ merchantId: a.merchantId, channel: "http", to: url, subject: String(c.method ?? "POST"), body: c.method === "GET" ? "" : fill(c.body) || JSON.stringify({ customerId: customer.id, phone: customer.phone, serial: cc?.code ?? null }), source });
            L("ok", `سُجّل طلب ${c.method ?? "POST"} إلى ${url} (لم يُرسل فعليًا)`);
          }
          return { next: next(s.id) };
        }
        case "meta": {
          const payload = { event_name: c.event, event_time: Math.floor(Date.now() / 1000), value: Number(c.value) || undefined, currency: "SAR", customer_id: customer.id };
          await logSend({ merchantId: a.merchantId, channel: "meta", to: String(c.pixelId ?? ""), subject: String(c.event ?? ""), body: JSON.stringify(payload), source });
          L("ok", `سُجّل حدث ${c.event} للبكسل ${c.pixelId}`);
          return { next: next(s.id) };
        }
        case "accrue":
        case "redeem":
        case "expiry": {
          if (!cc) { L("skip", "لا توجد بطاقة لهذا العميل"); return { next: next(s.id) }; }
          const note = `أتمتة: ${a.name}${c.comment ? ` — ${c.comment}` : ""}`;
          // One attempt: read → compute → the scanner's guarded write (balance change and its Transaction row in ONE
          // transaction, refused — not overwritten — when a concurrent scan or adjust bumped `version`). "conflict" =
          // the card changed under us: re-read and compute again, like the scanner's withCardRetry.
          const attempt = async (fresh: NonNullable<typeof cc>): Promise<"done" | "conflict"> => {
          const guarded = (d: Record<string, unknown>, row: { kind: string; amount: number; note: string; balance: number }) =>
            writeCardGuarded(fresh, d as Prisma.CustomerCardUpdateManyMutationInput, [txRow(row)]);
          const testTag = fresh.card.status !== "active" ? " (وضع الاختبار — البطاقة غير مفعّلة، لا تُحتسب في الإحصاءات)" : "";
          if (s.type === "accrue") {
            const target = accrueTarget(fresh.card.type, c.target);
            // bounded and whole for stamps: an amount like "1e400" (Infinity) would otherwise never finish the loop below
            const n = Math.min(1_000_000, Math.max(0, Number(c.amount) || 0));
            const data: Record<string, number> = {};
            let after = 0;
            let extra = "";
            if (target === "stamps") {
              const total = Math.max(1, Math.floor(configFromRow(fresh.card).design.stampCount) || 10);
              const sum = fresh.stamps + Math.floor(n);
              const earned = Math.floor(sum / total);
              const stamps = sum - earned * total;
              // autoRedeem cards count a completed card as redeemed at once, like the scanner and bonusUpdate()
              const auto = !!configFromRow(fresh.card).info.autoRedeem;
              Object.assign(data, { stamps, rewardsAvailable: fresh.rewardsAvailable + (auto ? 0 : earned), rewardsRedeemed: fresh.rewardsRedeemed + (auto ? earned : 0) });
              after = stamps;
              if (earned) extra = ` واكتملت ${arN(earned, ["مكافأة واحدة", "مكافأتان", "مكافآت", "مكافأة"])}`;
            } else {
              after = Math.round(((target === "points" ? fresh.points : fresh.balance) + n) * 100) / 100;
              data[target] = after;
            }
            const ok = await guarded(data, { kind: target === "stamps" ? "stamp" : target === "points" ? "points" : "topup", amount: n, note, balance: after });
            if (!ok) return "conflict";
            syncWallets(fresh.id, { reason: "automation" });
            L("ok", `أُضيف ${targetAmount(n, target)} — الرصيد الآن ${after}${extra}${testTag}`);
          } else if (s.type === "redeem") {
            const what = String(c.what ?? "reward");
            if (what === "reward") {
              if (fresh.rewardsAvailable < 1) L("skip", "لا توجد مكافآت متاحة للصرف");
              else {
                const ok = await guarded({ rewardsAvailable: fresh.rewardsAvailable - 1, rewardsRedeemed: fresh.rewardsRedeemed + 1, lastRedeemAt: new Date() }, { kind: "redeem", amount: 1, note, balance: fresh.rewardsAvailable - 1 });
                if (!ok) return "conflict";
                syncWallets(fresh.id, { reason: "automation" });
                L("ok", `صُرفت مكافأة — المتبقي ${fresh.rewardsAvailable - 1}${testTag}`);
              }
            } else {
              const key = what === "stamps" ? "stamps" : what === "points" ? "points" : "balance";
              const n = Math.max(0, Number(c.amount) || 0);
              const cur = Number(fresh[key]);
              if (cur < n) L("skip", `الرصيد غير كاف (${cur})`);
              else {
                const after = Math.round((cur - n) * 100) / 100;
                const ok = await guarded({ [key]: after, lastRedeemAt: new Date() }, { kind: "redeem", amount: n, note, balance: after });
                if (!ok) return "conflict";
                syncWallets(fresh.id, { reason: "automation" });
                L("ok", `خُصم ${targetAmount(n, key)} — الرصيد الآن ${after}${testTag}`);
              }
            }
          } else {
            let expiresAt: Date | null = null;
            if (c.mode === "extend") {
              const from = fresh.expiresAt && fresh.expiresAt > new Date() ? fresh.expiresAt : new Date();
              expiresAt = new Date(from.getTime() + (Number(c.days) || 0) * 864e5);
            } else if (c.mode === "set") {
              const d = new Date(String(c.date ?? ""));
              if (isNaN(+d)) { L("fail", "تاريخ غير صالح"); return "done"; }
              expiresAt = d;
            }
            const ok = await guarded({ expiresAt }, { kind: "adjust", amount: 0, note: `${note} — ${expiresAt ? "انتهاء جديد " + expiresAt.toISOString().slice(0, 10) : "إلغاء تاريخ الانتهاء"}`, balance: fresh.stamps || fresh.points || fresh.balance });
            if (!ok) return "conflict";
            syncWallets(fresh.id, { reason: "automation" });
            L("ok", (expiresAt ? `تاريخ الانتهاء الجديد ${expiresAt.toISOString().slice(0, 10)}` : "أصبحت البطاقة بدون تاريخ انتهاء") + testTag);
          }
          return "done";
          };
          for (let i = 0; i < WRITE_TRIES; i++) {
            if (i) await new Promise((r) => setTimeout(r, 5 + Math.random() * 15 * i));
            cc = (await loadCC(cc.id)) ?? cc;
            if ((await attempt(cc)) === "done") return { next: next(s.id) };
          }
          // never written: end this path, so a following step (e.g. a push «أضفنا لبطاقتك هدية») does not announce a
          // balance change that did not happen
          L("fail", "تغيّرت البطاقة بعمليات أخرى في اللحظة نفسها عدة مرات، لم يُعدّل الرصيد — توقّف هذا المسار");
          return { next: [] };
        }
        default:
          L("skip", "نوع خطوة غير مدعوم");
          return { next: next(s.id) };
      }
    } catch (e) {
      L("fail", e instanceof Error ? e.message : "خطأ غير متوقع");
      return { next: [] };
    }
  };

  for (;;) {
    const tok = tokens.find((t) => !t.resumeAt);
    if (!tok) break;
    if (guard >= MAX_STEPS) { looped = true; break; }
    guard++;
    const s = byId.get(tok.node);
    let res: { next: string[]; waitUntil?: Date };
    if (!s) {
      log(null, "skip", "خطوة حُذفت من المسار بعد بدء التشغيل — تم تجاوزها", undefined, tok.label);
      res = { next: [] };
    } else {
      res = await runNode(s, (status, message) => log(s, status, message, undefined, tok.label));
    }
    if (!res.next.length) {
      tokens.splice(tokens.indexOf(tok), 1);
      if (tok.label && tokens.length) log(null, "info", "اكتمل هذا المسار", "نهاية المسار", tok.label);
      continue;
    }
    // continue (and maybe split): the token takes the first target, new tokens take the others
    const room = Math.max(0, MAX_TOKENS - tokens.length);
    const targets = res.next.slice(0, 1 + room);
    if (targets.length < res.next.length) log(s, "fail", `تجاوز المسار الحد الأقصى للمسارات المتوازية (${MAX_TOKENS}) — أُهملت ${res.next.length - targets.length}`, undefined, tok.label);
    const split = targets.length > 1;
    const parent = tok.label;
    const born: Token[] = [];
    targets.forEach((node, i) => {
      const label = split ? (parent ? `${parent}.${i + 1}` : String(i + 1)) : parent;
      if (i === 0) { tok.node = node; tok.label = label; born.push(tok); }
      else born.push({ id: `k${seq++}`, node, label });
    });
    if (split) {
      tokens.push(...born.slice(1));
      log(s, "info", `انقسم المسار إلى ${targets.length === 2 ? "مسارين متوازيين" : `${targets.length} ${targets.length <= 10 ? "مسارات متوازية" : "مسارًا متوازيًا"}`}: ${born.map((t) => branchName(t.label)).join("، ")}`, "تفرّع", parent);
    }
    if (res.waitUntil) for (const t of born) { t.resumeAt = res.waitUntil.toISOString(); t.waitNodeId = s?.id; }
  }

  if (looped) {
    log(null, "fail", `توقف التشغيل: تجاوز ${MAX_STEPS} خطوة — المسار يحتوي على حلقة متكررة`, "النهاية");
    tokens.length = 0;
  }
  const parked = tokens.filter((t) => t.resumeAt).sort((x, y) => +new Date(x.resumeAt!) - +new Date(y.resumeAt!));
  if (parked.length) {
    const first = parked[0];
    const resumeAt = new Date(first.resumeAt!);
    const nctx: RunContext = { ...ctx, ccId: cc?.id ?? ctx.ccId, tokens, seq, guard, queue: [], waitNodeId: first.waitNodeId };
    const run = await db.automationRun.update({
      where: { id: runId },
      data: { status: "waiting", cursor: first.node, resumeAt, context: JSON.stringify(nctx), log: JSON.stringify(steps) },
    });
    return { run, steps, status: "waiting", sent: countSent(steps), resumeAt, waitingPaths: parked.length };
  }
  log(null, "info", "انتهى التشغيل", "النهاية");
  const status = steps.some((s) => s.status === "fail") ? "failed" : "done";
  const run = await db.automationRun.update({
    where: { id: runId },
    data: { status, cursor: "", resumeAt: null, log: JSON.stringify(steps), context: JSON.stringify({ ...ctx, tokens: [], seq, queue: [], guard }) },
  });
  return { run, steps, status, sent: countSent(steps) };
}

/**
 * Start matching automations for a product event (issue, install, scan, feedback, remove…) — called via emit() in src/lib/events.ts.
 */
export async function fireTrigger(merchantId: string, type: string, ctx: { customerId: string; cardId?: string; origin?: string }) {
  const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
  if (!m || !hasFeature(m, "custom_push")) return [];
  const list = await db.automation.findMany({ where: { merchantId, enabled: true, status: "active" } });
  const out = [];
  for (const a of list) {
    const g = parseGraph(a.graph);
    const t = g.nodes.find((n) => n.kind === "trigger" && n.enabled && n.type === type && (!n.config.cardId || !ctx.cardId || n.config.cardId === ctx.cardId));
    if (t) out.push(await runAutomation(a.id, ctx.customerId, { test: false, origin: ctx.origin, triggerType: type, source: type, cardId: ctx.cardId }));
  }
  return out;
}
