// Round 28 (review M5, owner decision 2026-12-19): a merchant suspended on /admin sends nothing to its customers.
// The scheduler runs in a child process (tick-merchant.ts), scoped to the test merchant: a suspended account has no
// session, so the dashboard's tick route cannot reach it; the background loop is what sends in production.
import { spawnSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

function tick(merchantId: string) {
  const r = spawnSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/tick-merchant.ts", merchantId], { cwd: process.cwd(), encoding: "utf8", shell: true, timeout: 90_000 });
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}`.slice(-2000) };
}

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test.setTimeout(240_000);
test("M5: a suspended merchant's scheduled message waits and its queued send is dropped; both resume on reactivation", async ({ page }) => {
  const o = await signUp(page.request, "r28-suspend");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  // a live programme: since round 34 a message on a test (inactive) card ends «لم تُرسل» instead of going out
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });

  await db.merchant.update({ where: { id: m.id }, data: { suspendedAt: new Date(), suspendReason: "اختبار" } });
  const due = new Date(Date.now() - 60_000);
  const push = await db.pushMessage.create({ data: { merchantId: m.id, cardId: card.id, audience: `customer:${row.customerId}`, message: "رسالة مجدولة", status: "scheduled", scheduledAt: due } });
  const job = await db.scheduledJob.create({
    data: { merchantId: m.id, kind: "push_send", runAt: due, dedupeKey: `r28:${m.id}`, payload: JSON.stringify({ customerCardId: cc.id, to: `سارة · ${cc.serial}`, subject: "اختبار", body: "رسالة في الطابور", source: "r28" }) },
  });

  const r1 = tick(m.id);
  expect(r1.ok, r1.out).toBeTruthy();
  expect((await db.pushMessage.findUniqueOrThrow({ where: { id: push.id } })).status).toBe("scheduled");
  // dropped, not retried, and visibly so: «لم تُرسل» rather than a «تم» that never left (review 2026-12-21, AUT-1)
  const dropped = await db.scheduledJob.findUniqueOrThrow({ where: { id: job.id } });
  expect(dropped.status).toBe("skipped");
  expect(dropped.lastError).toContain("الحساب متوقف");
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push" } })).toBe(0);
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, dedupeKey: { startsWith: `push:${push.id}` } } })).toBe(0);

  // reactivated on /admin: the scheduled message goes out on the next tick
  await db.merchant.update({ where: { id: m.id }, data: { suspendedAt: null, suspendReason: "" } });
  const r2 = tick(m.id);
  expect(r2.ok, r2.out).toBeTruthy();
  const after = await db.pushMessage.findUniqueOrThrow({ where: { id: push.id } });
  expect(after.status).toBe("sent");
  expect(after.recipients).toBe(1);
  // the send job queued by that tick runs at the start of the next one (due jobs go first)
  const r3 = tick(m.id);
  expect(r3.ok, r3.out).toBeTruthy();
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push", source: `push:${push.id}` } })).toBe(1);
});
