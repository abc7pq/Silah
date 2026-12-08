/**
 * Automation engine + scheduler time-zone checks — runs without a browser, against the development database (DATABASE_URL).
 *
 *   npx tsx --conditions=react-server tests/automations/branches.test.ts
 *
 * (--conditions=react-server lets Node import the server-only modules.) Creates its own merchant (…@silah.test),
 * card, customers and automations, and deletes all of them at the end. The pure time-zone checks are re-run in child
 * processes with TZ=UTC and TZ=Pacific/Kiritimati (UTC+14) to prove the results never depend on the server time zone.
 * Prints PASS/FAIL per check and exits 1 on any failure.
 */
import { spawnSync } from "node:child_process";
import { db } from "../../src/lib/db";
import { fastForwardRuns, readContext, resumeDueRun, runAutomation, MAX_STEPS, MAX_TOKENS, type RunStep } from "../../src/lib/automations";
import { enqueueAutomationTriggers, scheduledOn } from "../../src/lib/scheduler";
import {
  dueRules, isBirthdayToday, nextBirthday, riyadhDateKey, ruleDueAt, buildEvents, ALL_PRESETS, parseConfig, type EvalRule,
} from "../../src/lib/pushRules";
import type { Graph, Step, Link } from "../../src/components/automations/model";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

/* ------------------------------------------------------------------ pure time-zone checks */
function tzChecks(tag: string) {
  const iso = (d: Date | null) => d?.toISOString() ?? "null";
  // 29/02 birthday: 28/02 in non-leap years, 29/02 in leap years, 09:00 Riyadh (06:00 UTC)
  check(`[${tag}] nextBirthday 29/02 in 2027 → 28/02 09:00 Riyadh`, iso(nextBirthday("29/02", new Date("2027-01-10T12:00:00Z"))) === "2027-02-28T06:00:00.000Z", iso(nextBirthday("29/02", new Date("2027-01-10T12:00:00Z"))));
  check(`[${tag}] nextBirthday 29/02 in 2028 (leap) → 29/02`, iso(nextBirthday("29/02", new Date("2028-01-10T12:00:00Z"))) === "2028-02-29T06:00:00.000Z");
  // Riyadh day boundary: 21:30 UTC on 27/02 is already 28/02 00:30 in Riyadh
  check(`[${tag}] isBirthdayToday 29/02 at 00:30 Riyadh on 28/02/2027`, isBirthdayToday("29/02", new Date("2027-02-27T21:30:00Z")));
  check(`[${tag}] isBirthdayToday 29/02 false at 01:00 Riyadh on 01/03/2027`, !isBirthdayToday("29/02", new Date("2027-02-28T22:00:00Z")));
  check(`[${tag}] isBirthdayToday 29/02 false on 28/02/2028 (leap year)`, !isBirthdayToday("29/02", new Date("2028-02-28T08:00:00Z")));
  check(`[${tag}] isBirthdayToday 05/12 at 00:30 Riyadh (still 04/12 in UTC)`, isBirthdayToday("05/12", new Date("2026-12-04T21:30:00Z")));
  check(`[${tag}] daily dedupe key uses the Riyadh date`, riyadhDateKey(new Date("2026-12-04T21:30:00Z")) === "2026-12-05");
  // next visit: 28 Riyadh days after a visit at 01:30 Riyadh (22:30 UTC the day before) → 10:00 Riyadh on day 28
  const nv = ruleDueAt(new Date("2026-11-01T22:30:00Z"), { unit: "days", amount: 28 }, "after");
  check(`[${tag}] next-visit (28 days) due on Riyadh day 30/11 10:00`, nv.toISOString() === "2026-11-30T07:00:00.000Z", nv.toISOString());
  check(`[${tag}] hour delays stay exact`, ruleDueAt(new Date("2026-11-01T22:30:00Z"), { unit: "hours", amount: 2 }).toISOString() === "2026-11-02T00:30:00.000Z");
  // birthday preset (2 days before) for a 29/02 customer in a non-leap year → 26/02 10:00 Riyadh
  const def = ALL_PRESETS.find((p) => p.trigger === "birthday")!;
  const rule: EvalRule = { id: "r1", trigger: "birthday", enabled: true, message: "x", config: parseConfig("{}", def) };
  const now = new Date("2027-02-26T07:30:00Z"); // 10:30 Riyadh
  const events = buildEvents({
    cards: [{ id: "cc1", cardId: "c1", customerId: "u1", createdAt: new Date("2026-01-01"), stamps: 0, points: 0, rewardsAvailable: 0, rewardsRedeemed: 0, visits: 0, expiresAt: null, lastVisitAt: null, installedAt: null, lastRewardAt: null, lastRedeemAt: null, referredById: null, status: "active" }],
    txs: [], customers: [{ id: "u1", birthday: "29/02", createdAt: new Date("2026-01-01") }], feedbacks: [], now,
  });
  const due = dueRules([rule], events, now, { lookbackMs: 2 * 864e5 });
  check(`[${tag}] birthday rule (2 days before) for 29/02 due 26/02/2027 10:00 Riyadh`, due.length === 1 && due[0].dueAt.toISOString() === "2027-02-26T07:00:00.000Z", JSON.stringify(due.map((d) => d.dueAt)));
  check(`[${tag}] monthly schedule day 31 runs on 28/02/2027`, scheduledOn({ frequency: "monthly", dayOfMonth: 31 }, { y: 2027, m: 1, d: 28, wd: 0 }) && !scheduledOn({ frequency: "monthly", dayOfMonth: 31 }, { y: 2027, m: 1, d: 27, wd: 6 }));
}

if (process.argv.includes("--tz-only")) {
  tzChecks(process.env.TZ ?? "?");
  process.exit(failed ? 1 : 0);
}

/* ------------------------------------------------------------------ graph helpers */
let k = 0;
const node = (kind: "trigger" | "action", type: string, config: Step["config"] = {}): Step => ({ id: `${kind[0]}${++k}`, kind, type, enabled: true, config, position: { x: 0, y: 0 } });
const edge = (source: Step, target: Step, branch?: "yes" | "no"): Link => ({ id: `e${++k}`, source: source.id, target: target.id, ...(branch ? { branch } : {}) });
const push = (body: string) => node("action", "push", { body });
const wait = (amount: number, unit: "minutes" | "hours" | "days") => node("action", "wait", { amount, unit });
const cond = (truthy: boolean) => node("action", "condition", truthy ? { field: "phone", op: "notEmpty" } : { field: "phone", op: "empty" });

async function main() {
  const stamp = Date.now().toString(36);
  const merchant = await db.merchant.create({ data: { email: `r3-auto-${stamp}@silah.test`, passwordHash: "x", name: "اختبار الأتمتة", companyName: "متجر الاختبار", trialEndsAt: new Date(Date.now() + 14 * 864e5) } }); // a running trial (lib/access.ts: a trial with no end date counts as over)
  const M = merchant.id;
  try {
    const card = await db.card.create({ data: { merchantId: M, slug: `r3-auto-${stamp}`, name: "بطاقة اختبار", type: "stamp", status: "active", design: JSON.stringify({ stampCount: 10 }) } });
    const cardOff = await db.card.create({ data: { merchantId: M, slug: `r3-auto-off-${stamp}`, name: "بطاقة غير مفعّلة", type: "stamp", status: "inactive", design: JSON.stringify({ stampCount: 10 }) } });
    const cust = await db.customer.create({ data: { merchantId: M, name: "سارة الاختبار", marketing: true, phone: `05${stamp.slice(-8).padStart(8, "0")}`.slice(0, 10) } });
    const cc1 = await db.customerCard.create({ data: { code: `${stamp.slice(-6).padStart(6, "0")}-001-001`, cardId: card.id, customerId: cust.id } });
    const cust2 = await db.customer.create({ data: { merchantId: M, name: "خالد الاختبار", marketing: true, phone: "0500000002" } });
    const cc2 = await db.customerCard.create({ data: { code: `${stamp.slice(-6).padStart(6, "0")}-002-002`, cardId: cardOff.id, customerId: cust2.id } });

    const mkAuto = async (name: string, nodes: Step[], edges: Link[]) =>
      db.automation.create({ data: { merchantId: M, name, graph: JSON.stringify({ nodes, edges } satisfies Graph), status: "active", triggers: 1, enabled: true } });
    const sent = async (body: string) => db.outboxLog.count({ where: { merchantId: M, body } });
    const runOf = (id: string) => db.automationRun.findUniqueOrThrow({ where: { id } });
    const resume = async (runId: string) => {
      // the dev server's own scheduler may claim the run first: then just wait for it to finish
      await fastForwardRuns({ merchantId: M, runId });
      if (!(await resumeDueRun(runId))) for (let i = 0; i < 40 && (await runOf(runId)).status === "running"; i++) await new Promise((r) => setTimeout(r, 250));
      return runOf(runId);
    };
    const logOf = (r: { log: string }) => JSON.parse(r.log) as RunStep[];

    /* 1. parallel split: A waits 1 day then pushes, B pushes now */
    {
      const t = node("trigger", "manual"), wA = wait(1, "days"), pA = push("A بعد يوم"), pB = push("B فورًا");
      const a = await mkAuto("تفرع متوازٍ", [t, wA, pA, pB], [edge(t, wA), edge(wA, pA), edge(t, pB)]);
      const r = await runAutomation(a.id, cust.id, { test: false, source: "اختبار" });
      const run = await runOf(r.run.id);
      const ctx = readContext(run);
      check("1a split: run is waiting", r.status === "waiting" && run.status === "waiting", r.status);
      check("1b split: B's push sent immediately", (await sent("B فورًا")) === 1);
      check("1c split: A's push not sent yet", (await sent("A بعد يوم")) === 0);
      const parked = ctx.tokens.filter((x) => x.resumeAt);
      check("1d split: only A's token is parked, ~1 day ahead", parked.length === 1 && ctx.tokens.length === 1 && parked[0].node === pA.id && Math.abs(+new Date(parked[0].resumeAt!) - (Date.now() + 864e5)) < 60e3);
      check("1e split: run.resumeAt = A's wake time", !!run.resumeAt && Math.abs(+run.resumeAt - +new Date(parked[0].resumeAt!)) < 1000);
      check("1f split: log entries carry branch labels", logOf(run).some((s) => s.branch === "1") && logOf(run).some((s) => s.branch === "2"));
      const after = await resume(run.id);
      check("1g fast-forward: A's push sent", (await sent("A بعد يوم")) === 1);
      check("1h fast-forward: run done, B not sent twice", after.status === "done" && (await sent("B فورًا")) === 1, after.status);
    }

    /* 2. two waits on two paths wake independently */
    {
      const t = node("trigger", "manual"), w1 = wait(1, "days"), p1 = push("مسار يوم"), w2 = wait(2, "hours"), p2 = push("مسار ساعتين");
      const a = await mkAuto("انتظاران", [t, w1, p1, w2, p2], [edge(t, w1), edge(w1, p1), edge(t, w2), edge(w2, p2)]);
      const r = await runAutomation(a.id, cust.id, { test: false });
      let run = await runOf(r.run.id);
      check("2a two waits: resumeAt = earliest (2 hours)", !!run.resumeAt && Math.abs(+run.resumeAt - (Date.now() + 2 * 36e5)) < 60e3);
      run = await resume(run.id);
      check("2b first fast-forward wakes only the 2-hour path", (await sent("مسار ساعتين")) === 1 && (await sent("مسار يوم")) === 0 && run.status === "waiting");
      check("2c run.resumeAt moves to the 1-day path", !!run.resumeAt && Math.abs(+run.resumeAt - (Date.now() + 864e5)) < 120e3);
      run = await resume(run.id);
      check("2d second fast-forward finishes the run", (await sent("مسار يوم")) === 1 && run.status === "done", run.status);
    }

    /* 3. Yes/No with a wait on only one side */
    {
      const t = node("trigger", "manual"), c = cond(true), w = wait(1, "hours"), py = push("نعم بعد ساعة"), pn = push("لا فورًا");
      const a = await mkAuto("شرط بانتظار في جهة نعم", [t, c, w, py, pn], [edge(t, c), edge(c, w, "yes"), edge(w, py), edge(c, pn, "no")]);
      const r = await runAutomation(a.id, cust.id, { test: false });
      check("3a condition true → parked on the waiting side", r.status === "waiting" && (await sent("نعم بعد ساعة")) === 0 && (await sent("لا فورًا")) === 0);
      const run = await resume(r.run.id);
      check("3b after fast-forward the yes-side push is sent", (await sent("نعم بعد ساعة")) === 1 && run.status === "done");

      const t2 = node("trigger", "manual"), c2 = cond(false), w2 = wait(1, "hours"), py2 = push("نعم2"), pn2 = push("لا2 فورًا");
      const a2 = await mkAuto("شرط يذهب للجهة بلا انتظار", [t2, c2, w2, py2, pn2], [edge(t2, c2), edge(c2, w2, "yes"), edge(w2, py2), edge(c2, pn2, "no")]);
      const r2 = await runAutomation(a2.id, cust.id, { test: false });
      check("3c condition false → no-side runs at once, run done (no waiting)", r2.status === "done" && (await sent("لا2 فورًا")) === 1 && (await sent("نعم2")) === 0, r2.status);

      // two conditions in parallel: one waits on "yes", the other goes "no" immediately
      const t3 = node("trigger", "manual"), cA = cond(true), wA = wait(1, "days"), pA = push("ش1 نعم بعد يوم"), cB = cond(false), pB = push("ش2 لا فورًا"), wB = wait(1, "days"), pBy = push("ش2 نعم");
      const a3 = await mkAuto("شرطان متوازيان", [t3, cA, wA, pA, cB, pB, wB, pBy], [edge(t3, cA), edge(cA, wA, "yes"), edge(wA, pA), edge(t3, cB), edge(cB, pB, "no"), edge(cB, wB, "yes"), edge(wB, pBy)]);
      const r3 = await runAutomation(a3.id, cust.id, { test: false });
      check("3d parallel conditions: «لا» path sent now while the «نعم» path waits", r3.status === "waiting" && (await sent("ش2 لا فورًا")) === 1 && (await sent("ش1 نعم بعد يوم")) === 0);
      const run3 = await resume(r3.run.id);
      check("3e parallel conditions: waiting path completes after fast-forward", run3.status === "done" && (await sent("ش1 نعم بعد يوم")) === 1 && (await sent("ش2 نعم")) === 0);
    }

    /* 4. old single-cursor runs stay resumable */
    {
      const t = node("trigger", "manual"), w = wait(1, "days"), p1 = push("قديم 1"), p2 = push("قديم 2");
      const a = await mkAuto("تشغيل قديم", [t, w, p1, p2], [edge(t, w), edge(w, p1), edge(w, p2)]);
      const old = await db.automationRun.create({
        data: { merchantId: M, automationId: a.id, customerId: cust.id, status: "waiting", cursor: p1.id, resumeAt: new Date(Date.now() + 864e5), log: "[]", context: JSON.stringify({ ccId: cc1.id, queue: [p2.id], guard: 2, waitNodeId: w.id }) },
      });
      const run = await resume(old.id);
      check("4 legacy cursor+queue run migrated and finished", run.status === "done" && (await sent("قديم 1")) === 1 && (await sent("قديم 2")) === 1, run.status);
    }

    /* 5. loop + runaway guards */
    {
      const t = node("trigger", "manual"), c1 = cond(true), c2 = cond(true);
      const a = await mkAuto("حلقة", [t, c1, c2], [edge(t, c1), edge(c1, c2, "yes"), edge(c2, c1, "yes")]);
      const r = await runAutomation(a.id, cust.id, { test: false });
      const L = logOf(await runOf(r.run.id));
      check("5a loop stops at MAX_STEPS and fails", r.status === "failed" && L.filter((s) => s.type === "condition").length === MAX_STEPS && L.some((s) => s.message.includes("حلقة")), `${r.status} ${L.length}`);

      const t2 = node("trigger", "manual"), z = wait(0, "minutes");
      const leaves = Array.from({ length: MAX_TOKENS + 5 }, () => cond(true));
      const a2 = await mkAuto("انقسام كبير", [t2, z, ...leaves], [edge(t2, z), ...leaves.map((l) => edge(z, l))]);
      const r2 = await runAutomation(a2.id, cust.id, { test: false });
      const L2 = logOf(await runOf(r2.run.id));
      check("5b runaway split capped at MAX_TOKENS paths", L2.filter((s) => s.type === "condition").length === MAX_TOKENS && L2.some((s) => s.message.includes("الحد الأقصى للمسارات")), String(L2.filter((s) => s.type === "condition").length));

      // a loop through a Wait: guard persists across resumes
      const t3 = node("trigger", "manual"), w3 = wait(1, "minutes"), c3 = cond(true);
      const a3 = await mkAuto("حلقة بانتظار", [t3, w3, c3], [edge(t3, w3), edge(w3, c3), edge(c3, w3, "yes")]);
      const r3 = await runAutomation(a3.id, cust.id, { test: false });
      let run3 = await runOf(r3.run.id);
      let rounds = 0;
      while (run3.status === "waiting" && rounds++ < 150) run3 = await resume(run3.id);
      check("5c loop through a Wait ends (guard kept across resumes)", run3.status === "failed" && rounds <= MAX_STEPS / 2 + 1, `${run3.status} after ${rounds} resumes`);
    }

    /* 6. Transaction.test on accrue when the card is not active */
    {
      const t = node("trigger", "manual", { cardId: cardOff.id }), ac = node("action", "accrue", { target: "auto", amount: 1 });
      const a = await mkAuto("إضافة على بطاقة غير مفعّلة", [t, ac], [edge(t, ac)]);
      await runAutomation(a.id, cust2.id, { test: false });
      const tx = await db.transaction.findFirst({ where: { customerCardId: cc2.id }, orderBy: { createdAt: "desc" } });
      check("6 automation transaction on an inactive card has test=true", !!tx && tx.test === true);
    }

    /* 7. birthday trigger → one job per customer per Riyadh day (29/02 → 28/02) */
    {
      await db.customer.update({ where: { id: cust.id }, data: { birthday: "29/02" } });
      const t = node("trigger", "birthday", { time: "10:00" }), p = push("عيد ميلاد سعيد");
      const a = await mkAuto("عيد ميلاد", [t, p], [edge(t, p)]);
      const at = new Date("2027-02-28T07:05:00Z"); // 10:05 Riyadh, 28/02/2027 (not a leap year)
      const n1 = await enqueueAutomationTriggers(at, M);
      const n2 = await enqueueAutomationTriggers(new Date(+at + 30 * 60e3), M);
      const jobs = await db.scheduledJob.findMany({ where: { merchantId: M, kind: "automation_trigger" } });
      check("7a 29/02 birthday fires on 28/02/2027 at 10:00 Riyadh — once", n1 === 1 && n2 === 0 && jobs.length === 1 && jobs[0].dedupeKey!.endsWith(":2027-02-28"), `${n1}/${n2}/${jobs.length}`);
      const early = await enqueueAutomationTriggers(new Date("2027-02-28T06:55:00Z"), M); // 09:55 Riyadh
      const late = await enqueueAutomationTriggers(new Date("2027-02-28T11:30:00Z"), M); // 14:30 Riyadh (past catch-up)
      const utcDay = await enqueueAutomationTriggers(new Date("2027-02-27T21:30:00Z"), M); // 00:30 Riyadh 28/02 — before 10:00
      check("7b not before 10:00 Riyadh, not after the catch-up window", early === 0 && late === 0 && utcDay === 0);
      await db.scheduledJob.deleteMany({ where: { merchantId: M } });
      await db.automation.update({ where: { id: a.id }, data: { enabled: false } });
    }
  } finally {
    await db.scheduledJob.deleteMany({ where: { merchantId: M } });
    await db.merchant.delete({ where: { id: M } });
    const left = await db.merchant.count({ where: { id: M } }) + (await db.automationRun.count({ where: { merchantId: M } })) + (await db.scheduledJob.count({ where: { merchantId: M } }));
    check("cleanup: test merchant and its rows deleted", left === 0);
  }

  tzChecks(`server TZ ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  for (const tz of ["UTC", "Pacific/Kiritimati"]) {
    const c = spawnSync(process.execPath, [...process.execArgv, process.argv[1], "--tz-only"], { env: { ...process.env, TZ: tz }, encoding: "utf8" });
    process.stdout.write(c.stdout);
    if (c.stderr.trim()) process.stdout.write(c.stderr);
    const f = (c.stdout.match(/^FAIL/gm) ?? []).length;
    const p = (c.stdout.match(/^PASS/gm) ?? []).length;
    failed += f + (c.status !== 0 && !f ? 1 : 0);
    passed += p;
  }
  console.log(`\n${failed ? "FAIL" : "PASS"} — ${passed} passed, ${failed} failed`);
  await db.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  console.log("FAIL — exception");
  await db.$disconnect();
  process.exit(1);
});
