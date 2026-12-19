// Round 33: push rules fire once (docs/PLAN-2026-12-REVIEW2-FIXES.md): the scheduler evaluates a merchant's rules on the
// :3101 server (SCHEDULER_MANUAL_TICKS=1) and queues one send per real segment change. The engine itself is covered by
// tests/unit/pushRules.test.ts; this proves the wiring (visit kinds loaded, stamp total passed, dedupe keys).
import { test, expect } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const DAY = 864e5;
let seq = 0;
const rid = (t: string) => `r33device_${t}${Date.now()}${seq++}`;

test("H1: a champion's visit queues no «أبطال» send; a third visit queues one «في نمو» send; a completed lap fires «بلوغ 10 أختام» once", async ({ page }) => {
  const o = await signUp(page.request, "r33-rules");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request, { stampCount: 10 });
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  const mk = (segment: string) =>
    db.autoPushRule.create({ data: { merchantId: m.id, cardId: card.id, kind: "preset", trigger: "rfm_change", message: `${segment} {customerFirstName}`, config: JSON.stringify({ unit: "hours", amount: 0, direction: "after", segment }) } });
  const champ = await mk("أبطال");
  const growing = await mk("في نمو");
  const tenStamps = await db.autoPushRule.create({ data: { merchantId: m.id, cardId: card.id, kind: "custom", name: "عشرة", trigger: "stamps_reached", message: "اكتملت {customerFirstName}", config: JSON.stringify({ unit: "hours", amount: 0, threshold: 10 }) } });
  const jobsFor = (ruleId: string) => db.scheduledJob.count({ where: { merchantId: m.id, kind: "push_send", payload: { contains: `"ruleId":"${ruleId}"` } } });
  const tick = async () => {
    const r = await page.request.post("/api/scheduler/tick", { data: { evalRules: true } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };

  // a champion: 9 visits on 9 days (12 … 4 days ago, so the old transitions are outside the rules' 2-day lookback), stamps 9
  const ago = (d: number) => new Date(Date.now() - d * DAY);
  await db.customerCard.update({ where: { id: cc.id }, data: { visits: 9, stamps: 9, lastVisitAt: ago(4) } });
  for (let i = 12; i >= 4; i--) await db.transaction.create({ data: { merchantId: m.id, customerCardId: cc.id, kind: "stamp", amount: 1, balance: 13 - i, device: "scanner", createdAt: ago(i), requestId: rid(`h${i}`) } });
  await tick();
  expect(await jobsFor(champ.id), "the champion was already a champion: nothing to send").toBe(0);
  // today's visit: the tenth stamp completes the lap (counter wraps to 0); still a champion
  const add = await (await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, requestId: rid("v10") } })).json();
  expect(add.ok, JSON.stringify(add)).toBeTruthy();
  await tick();
  expect(await jobsFor(champ.id), "still a champion after today's visit: no send").toBe(0);
  expect(await jobsFor(tenStamps.id), "«بلوغ 10 أختام» fires once for the completing stamp").toBe(1);
  await tick();
  expect(await jobsFor(tenStamps.id), "and not again on the next tick").toBe(1);

  // a second customer with 2 visits makes a third one: «في نمو» once
  const issued = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: `05${Math.floor(10000000 + Math.random() * 89999999)}`, name: "عميل", dial: "+966", privacy: true } });
  const second = (await issued.json()) as { id: string };
  expect(second.id, JSON.stringify(second)).toBeTruthy();
  const row2 = await db.customerCard.findUniqueOrThrow({ where: { id: second.id } });
  await db.customer.update({ where: { id: row2.customerId }, data: { marketing: true } });
  await db.customerCard.update({ where: { id: second.id }, data: { visits: 2, stamps: 2, lastVisitAt: ago(2) } });
  await db.transaction.create({ data: { merchantId: m.id, customerCardId: second.id, kind: "stamp", amount: 1, balance: 1, device: "scanner", createdAt: ago(5), requestId: rid("g1") } });
  await db.transaction.create({ data: { merchantId: m.id, customerCardId: second.id, kind: "stamp", amount: 1, balance: 2, device: "scanner", createdAt: ago(2), requestId: rid("g2") } });
  const third = await (await page.request.post("/api/scanner/action", { data: { id: second.id, action: "add", qty: 1, requestId: rid("g3") } })).json();
  expect(third.ok, JSON.stringify(third)).toBeTruthy();
  await tick();
  const growingJobs = await db.scheduledJob.findMany({ where: { merchantId: m.id, kind: "push_send", payload: { contains: `"ruleId":"${growing.id}"` } } });
  expect(growingJobs.length, "the third visit enters «في نمو» once").toBe(1);
  expect(growingJobs[0].payload).toContain(second.id);
});
