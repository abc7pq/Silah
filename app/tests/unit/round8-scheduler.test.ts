/**
 * Round 8 — scheduler robustness, without a database:
 *  - overlap guard: two concurrent global tick() calls run ONE tick (the second joins the first); a merchant-scoped
 *    manual tick still gets its own run, after it;
 *  - per-step isolation: a step that throws is recorded in stepErrors and the following steps still run;
 *  - createJobsDeduped: dedupe inside the batch + against the table, one createMany per chunk, per-row fallback when
 *    the unique index wins the race;
 *  - rule-evaluation stagger (rulePhaseMs / ruleSlot) and the wallet queue's transient-failure classifier.
 *
 *   npx tsx --conditions=react-server tests/unit/round8-scheduler.test.ts
 *
 * The tick steps are injected (`tick({ steps })`), so nothing here touches the dev database. Prints PASS/FAIL per
 * check and exits 1 on any failure.
 */
import { createJobsDeduped, rulePhaseMs, ruleSlot, runSteps, tick, RULE_EVAL_EVERY_MS, type JobRow, type JobStore, type TickStep } from "../../src/lib/scheduler";
import { transientFailure } from "../../src/lib/wallet/sync";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ overlap guard */
async function overlapGuard() {
  let runs = 0;
  const steps: TickStep[] = [{ name: "slow", run: async () => void (runs++, await sleep(60)) }];
  const a = tick({ steps, reason: "interval" });
  const b = tick({ steps, reason: "interval" });
  const c = tick({ steps }); // a plain global tick joins as well
  const [ra, rb, rc] = await Promise.all([a, b, c]);
  check("two concurrent global ticks run one tick", runs === 1, `runs=${runs}`);
  check("the joining calls get the same result object", ra === rb && rb === rc);
  check("the joined result carries the first call's reason", ra.reason === "interval", ra.reason);

  const d = await tick({ steps });
  check("a tick after the first finished runs again", runs === 2 && d !== ra, `runs=${runs}`);

  // a merchant-scoped manual tick is not coalesced: it runs after the global one
  runs = 0;
  const order: string[] = [];
  const global = tick({ steps: [{ name: "g", run: async () => void (order.push("g:start"), await sleep(40), order.push("g:end")) }] });
  const manual = tick({ merchantId: "m1", reason: "manual", steps: [{ name: "m", run: async () => void order.push("m") }] });
  const joined = tick({ steps: [{ name: "never", run: async () => void order.push("never") }] });
  await Promise.all([global, manual, joined]);
  check("a merchant-scoped manual tick runs on its own, after the global one", order.join(",") === "g:start,g:end,m", order.join(","));
  check("the third (global) call joined the first instead of running its steps", !order.includes("never"));
  check("the in-flight marker is cleared: a later global tick runs", (await tick({ steps: [{ name: "x", run: async () => void order.push("x") }] })) && order.at(-1) === "x", order.join(","));
}

/* ------------------------------------------------------------------ per-step isolation */
async function stepIsolation() {
  const seen: string[] = [];
  const steps: TickStep[] = [
    { name: "first", run: async () => void seen.push("first") },
    { name: "boom", run: async () => { throw new Error("merchant data broken"); } },
    { name: "third", run: async () => void seen.push("third") },
    { name: "boom2", run: async () => Promise.reject("plain string rejection") },
    { name: "last", run: async () => void seen.push("last") },
  ];
  const res = await tick({ steps, reason: "manual" });
  check("steps after a throwing step still run", seen.join(",") === "first,third,last", seen.join(","));
  check("each failing step is recorded with its name", res.stepErrors.map((e) => e.step).join(",") === "boom,boom2", JSON.stringify(res.stepErrors));
  check("the error message is kept (Error and non-Error)", res.stepErrors[0].error === "merchant data broken" && res.stepErrors[1].error === "plain string rejection", JSON.stringify(res.stepErrors));
  check("res.error summarises the step errors for the dashboard", !!res.error && res.error.includes("boom:") && res.error.includes("boom2:"), res.error);
  const clean = await tick({ steps: [{ name: "ok", run: async () => {} }] });
  check("a clean tick has no stepErrors and no error", clean.stepErrors.length === 0 && clean.error === undefined);

  // runSteps alone, with a non-tick result holder
  const holder = { stepErrors: [] as { step: string; error: string }[] };
  let ran = false;
  await runSteps([{ name: "a", run: async () => { throw new Error("x".repeat(500)); } }, { name: "b", run: async () => void (ran = true) }], holder);
  check("runSteps truncates long messages to 300 chars and continues", ran && holder.stepErrors[0].error.length === 300, String(holder.stepErrors[0]?.error.length));
}

/* ------------------------------------------------------------------ chunked job creation */
type Call = { op: "findMany" | "createMany" | "create"; n: number };
function mockStore(o: { existing?: string[]; createManyFails?: boolean; createFailsFor?: string[] } = {}) {
  const calls: Call[] = [];
  const table = new Set(o.existing ?? []);
  const store: JobStore = {
    async findMany(args) {
      calls.push({ op: "findMany", n: args.where.dedupeKey.in.length });
      return args.where.dedupeKey.in.filter((k) => table.has(k)).map((dedupeKey) => ({ dedupeKey }));
    },
    async createMany(args) {
      calls.push({ op: "createMany", n: args.data.length });
      if (o.createManyFails || args.data.some((d) => table.has(d.dedupeKey))) throw new Error("Unique constraint failed on the fields: (`dedupeKey`)");
      for (const d of args.data) table.add(d.dedupeKey);
      return { count: args.data.length };
    },
    async create(args) {
      calls.push({ op: "create", n: 1 });
      if (table.has(args.data.dedupeKey) || o.createFailsFor?.includes(args.data.dedupeKey)) throw new Error("Unique constraint failed on the fields: (`dedupeKey`)");
      table.add(args.data.dedupeKey);
      return {};
    },
  };
  return { store, calls, table };
}
const row = (k: string): JobRow => ({ merchantId: "m", kind: "push_send", runAt: new Date(0), dedupeKey: k, payload: "{}" });
const count = (calls: Call[], op: Call["op"]) => calls.filter((c) => c.op === op).length;

async function chunkedCreation() {
  // plain batch: one check + one insert, duplicates inside the batch collapse
  {
    const m = mockStore();
    const n = await createJobsDeduped([row("a"), row("b"), row("a"), row("c")], { store: m.store });
    check("createJobsDeduped inserts each key once", n === 3 && m.table.size === 3, `n=${n}`);
    check("one findMany + one createMany for a small batch, no per-row create", count(m.calls, "findMany") === 1 && count(m.calls, "createMany") === 1 && count(m.calls, "create") === 0, JSON.stringify(m.calls));
  }
  // keys already in the table are skipped before the insert
  {
    const m = mockStore({ existing: ["b", "d"] });
    const n = await createJobsDeduped(["a", "b", "c", "d"].map(row), { store: m.store });
    check("keys already queued are skipped", n === 2 && m.calls.find((c) => c.op === "createMany")?.n === 2, `n=${n} ${JSON.stringify(m.calls)}`);
  }
  // nothing to do when everything exists: no createMany at all
  {
    const m = mockStore({ existing: ["a", "b"] });
    const n = await createJobsDeduped(["a", "b"].map(row), { store: m.store });
    check("all existing: no insert statement", n === 0 && count(m.calls, "createMany") === 0, JSON.stringify(m.calls));
  }
  // chunks: 1200 rows → 3 checks, 3 inserts
  {
    const m = mockStore();
    const rows = Array.from({ length: 1200 }, (_, i) => row(`k${i}`));
    const n = await createJobsDeduped(rows, { store: m.store });
    check("1200 rows go in 3 chunks of ≤500", n === 1200 && count(m.calls, "findMany") === 3 && count(m.calls, "createMany") === 3 && m.calls.filter((c) => c.op === "createMany").map((c) => c.n).join(",") === "500,500,200", JSON.stringify(m.calls.map((c) => c.n)));
    const m2 = mockStore();
    await createJobsDeduped(rows.slice(0, 10), { store: m2.store, chunk: 4 });
    check("custom chunk size is honoured", m2.calls.filter((c) => c.op === "createMany").map((c) => c.n).join(",") === "4,4,2", JSON.stringify(m2.calls));
  }
  // race: a concurrent writer inserted "b" between the check and the createMany → fallback row by row, "b" skipped
  {
    const m = mockStore();
    const raced = m.store;
    const store: JobStore = {
      findMany: (a) => raced.findMany(a),
      createMany: async (a) => {
        m.table.add("b"); // someone else wins the unique index first
        return raced.createMany(a);
      },
      create: (a) => raced.create(a),
    };
    const n = await createJobsDeduped(["a", "b", "c"].map(row), { store });
    check("createMany failure falls back to per-row create and skips the raced key", n === 2 && count(m.calls, "create") === 3 && m.table.has("a") && m.table.has("c"), `n=${n} ${JSON.stringify(m.calls)}`);
  }
  // precheck off: no findMany, createMany straight away (the caller already filtered)
  {
    const m = mockStore();
    const n = await createJobsDeduped(["a", "b"].map(row), { store: m.store, precheck: false });
    check("precheck:false skips the existence query", n === 2 && count(m.calls, "findMany") === 0 && count(m.calls, "createMany") === 1, JSON.stringify(m.calls));
  }
  // empty input: no calls
  {
    const m = mockStore();
    const n = await createJobsDeduped([], { store: m.store });
    check("empty batch makes no query", n === 0 && m.calls.length === 0);
  }
}

/* ------------------------------------------------------------------ rule stagger */
function ruleStagger() {
  const ids = Array.from({ length: 200 }, (_, i) => `cm${i.toString(36)}merchant${i}`);
  const phases = ids.map((id) => rulePhaseMs(id) / 60e3);
  check("rulePhaseMs is a whole minute in 0–14", phases.every((p) => Number.isInteger(p) && p >= 0 && p < 15), JSON.stringify(phases.slice(0, 10)));
  check("rulePhaseMs is stable", rulePhaseMs("abc") === rulePhaseMs("abc"));
  check("merchants spread over several minutes", new Set(phases).size >= 10, `${new Set(phases).size} distinct`);
  const mid = ids.find((id) => rulePhaseMs(id) === 7 * 60e3) ?? "x";
  const q = Math.floor(Date.UTC(2026, 11, 6, 12, 0) / RULE_EVAL_EVERY_MS) * RULE_EVAL_EVERY_MS; // a quarter-hour boundary
  if (rulePhaseMs(mid) === 7 * 60e3) {
    check("same slot: no new evaluation 10 min after the last one when the merchant's minute was not crossed", ruleSlot(mid, q + 7.5 * 60e3) === ruleSlot(mid, q + 14 * 60e3));
    check("the slot changes at the merchant's own minute (hh:07), not at the quarter hour", ruleSlot(mid, q + 6 * 60e3) !== ruleSlot(mid, q + 7 * 60e3) && ruleSlot(mid, q - 60e3) === ruleSlot(mid, q + 60e3));
  } else check("found a merchant with phase 7", false);
  check("never evaluated (last = 0) is always due", ruleSlot("m", 0) !== ruleSlot("m", Date.now()));
  check("exactly 15 min later is a new slot", ruleSlot("m", q) !== ruleSlot("m", q + RULE_EVAL_EVERY_MS));
}

/* ------------------------------------------------------------------ wallet queue: transient classifier */
function transient() {
  check("google 503 is transient", transientFailure({ google: [{ ok: false, status: 503, detail: "" }] }));
  check("google 429 is transient", transientFailure({ google: [{ ok: true, status: 200, detail: "" }, { ok: false, status: 429, detail: "" }] }));
  check("network error (status 0) is transient", transientFailure({ google: [{ ok: false, status: 0, detail: "fetch failed" }] }));
  check("google 404 / 400 are not", !transientFailure({ google: [{ ok: false, status: 404, detail: "" }, { ok: false, status: 400, detail: "" }] }));
  check("apple transient flag is honoured", transientFailure({ apple: { sent: 0, failed: 1, removed: 0, transient: true } }));
  check("apple 410 / BadDeviceToken (registration removed) is not", !transientFailure({ apple: { sent: 0, failed: 1, removed: 1 } }));
  check("a clean report is not", !transientFailure({ apple: { sent: 1, failed: 0, removed: 0 }, google: [{ ok: true, status: 200, detail: "" }] }));
  check("a skipped sync is not", !transientFailure({ skipped: "البطاقة غير موجودة" }));
}

(async () => {
  await overlapGuard();
  await stepIsolation();
  await chunkedCreation();
  ruleStagger();
  transient();
  console.log(`\n${failed ? "FAIL" : "PASS"} — ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
