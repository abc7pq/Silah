// Round 34 (review 2026-12-19B: send-time guards and promotions). The scheduler runs on the :3101 server through
// POST /api/scheduler/tick (SCHEDULER_MANUAL_TICKS=1), scoped to the signed-in test merchant. The pure decisions are
// covered by tests/unit/round34.test.ts; this proves the wiring: the scheduled-message statuses, the promotion job
// life cycle, the defaults the API stores and what a card delete takes with it.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const H = 36e5;
const ago = (h: number) => new Date(Date.now() - h * H);
/** YYYY-MM-DD on the Riyadh calendar, `days` days from now. */
const riyadhDay = (days: number) => new Date(Date.now() + 3 * H + days * 24 * H).toISOString().slice(0, 10);

async function tick(req: APIRequestContext) {
  const r = await req.post("/api/scheduler/tick", { data: {} });
  expect(r.ok(), await r.text()).toBeTruthy();
  const j = (await r.json()) as { result: { stepErrors: unknown[] } };
  expect(j.result.stepErrors, JSON.stringify(j.result.stepErrors)).toEqual([]);
}

test.setTimeout(240_000);
test("M12: a scheduled message for a paused card waits (48 h), goes out once after re-activation; too late or no consent → «لم تُرسل»", async ({ page }) => {
  const o = await signUp(page.request, "r34-m12");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  const schedule = (message: string, scheduledAt: Date) =>
    db.pushMessage.create({ data: { merchantId: m.id, cardId: card.id, audience: `customer:${row.customerId}`, message, status: "scheduled", scheduledAt } });
  const status = async (id: string) => (await db.pushMessage.findUniqueOrThrow({ where: { id } })).status;
  const jobsOf = (id: string) => db.scheduledJob.count({ where: { merchantId: m.id, dedupeKey: { startsWith: `push:${id}:` } } });

  // paused card, message due a minute ago: it stays «مجدول» (not «أُرسل» to nobody) and nothing is queued
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  const waiting = await schedule("رسالة تنتظر", new Date(Date.now() - 60e3));
  await tick(page.request);
  expect(await status(waiting.id)).toBe("scheduled");
  expect(await jobsOf(waiting.id)).toBe(0);
  // still waiting on the next tick (re-checked every tick; scheduledAt is not moved)
  await tick(page.request);
  expect(await status(waiting.id)).toBe("scheduled");
  expect((await db.pushMessage.findUniqueOrThrow({ where: { id: waiting.id } })).scheduledAt!.getTime()).toBeLessThan(Date.now() - 30e3);

  // re-activated: the message goes out, and its one job sends it exactly once
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  await tick(page.request);
  // the tick route is global: in the full suite another worker's tick may have claimed the row («sending») a moment
  // before ours and still be sending it, so the terminal status is polled (flaked once on 2026-12-20, run 2 of 34b)
  await expect.poll(() => status(waiting.id), { timeout: 20_000 }).toBe("sent");
  const sent = await db.pushMessage.findUniqueOrThrow({ where: { id: waiting.id } });
  expect(sent.recipients).toBe(1);
  await tick(page.request); // the queued send job runs on the next tick (due jobs go first)
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push", source: `push:${waiting.id}` } })).toBe(1);
  await tick(page.request);
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push", source: `push:${waiting.id}` } })).toBe(1);

  // a message whose time passed 49 h ago while the card was paused: «لم تُرسل»
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  const late = await schedule("رسالة متأخرة", ago(49));
  await tick(page.request);
  await expect.poll(() => status(late.id), { timeout: 20_000 }).toBe("skipped");
  expect(await jobsOf(late.id)).toBe(0);

  // consent withdrawn on an active card: «لم تُرسل» at once, no job, no log row
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: false } });
  const refused = await schedule("رسالة بلا موافقة", new Date(Date.now() - 60e3));
  await tick(page.request);
  await expect.poll(() => status(refused.id), { timeout: 20_000 }).toBe("skipped");
  expect(await jobsOf(refused.id)).toBe(0);
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push", source: `push:${refused.id}` } })).toBe(0);

  // the dashboard tables say «لم تُرسل» (push history and the customer's profile)
  await page.goto("/dashboard/messages/push");
  await expect(page.getByText("لم تُرسل", { exact: true }).first()).toBeVisible();
  await page.goto(`/dashboard/customers/${row.customerId}?tab=push`);
  await expect(page.locator("span.bd", { hasText: "لم تُرسل" }).first()).toBeVisible();
});

test("L16 + L37: a queued send whose card got paused waits, then goes out; one whose customer card was removed ends «لم تُرسل» without a log row", async ({ page }) => {
  const o = await signUp(page.request, "r34-l16");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  const queue = (key: string, ccId: string) =>
    db.scheduledJob.create({
      data: { merchantId: m.id, kind: "push_send", runAt: new Date(Date.now() - 60e3), dedupeKey: `r34:${m.id}:${key}`, payload: JSON.stringify({ customerCardId: ccId, to: `سارة · ${cc.serial}`, subject: "اختبار", body: "رسالة في الطابور", source: `r34-${key}` }) },
    });
  const job = async (id: string) => db.scheduledJob.findUniqueOrThrow({ where: { id } });

  // paused between queueing and sending: the job waits (no attempt used, a wait message, not a failure)
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  const paused = await queue("paused", cc.id);
  await tick(page.request);
  let j = await job(paused.id);
  expect(j.status).toBe("pending");
  expect(j.attempts).toBe(0);
  expect(j.lastError).toContain("ينتظر");
  expect(j.runAt.getTime()).toBeGreaterThan(Date.now() + 10 * 60e3);
  // re-activated and due again: it goes out, one log row
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  await db.scheduledJob.update({ where: { id: paused.id }, data: { runAt: new Date(Date.now() - 1000) } });
  await tick(page.request);
  j = await job(paused.id);
  expect(j.status).toBe("done");
  expect(await db.outboxLog.count({ where: { merchantId: m.id, source: "r34-paused" } })).toBe(1);

  // queued 49 h ago for a card paused since: «لم تُرسل» (the wait is measured from when the job was made)
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  const old = await queue("old", cc.id);
  await db.scheduledJob.update({ where: { id: old.id }, data: { createdAt: ago(49) } });
  await tick(page.request);
  j = await job(old.id);
  expect(j.status).toBe("skipped");
  expect(j.lastError).toBe("لم تُرسل: البطاقة موقوفة");
  expect(await db.outboxLog.count({ where: { merchantId: m.id, source: "r34-old" } })).toBe(0);

  // the customer removed the card from their wallet: «لم تُرسل» at once, and no log row names them
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  await db.customerCard.update({ where: { id: cc.id }, data: { status: "removed" } });
  const removed = await queue("removed", cc.id);
  await tick(page.request);
  j = await job(removed.id);
  expect(j.status).toBe("skipped");
  expect(j.lastError).toBe("لم تُرسل: بطاقة العميل محذوفة");
  expect(await db.outboxLog.count({ where: { merchantId: m.id, source: "r34-removed" } })).toBe(0);

  // the «المهام المجدولة» panel shows the skipped job as «لم تُرسل», in grey (not as a failure)
  await page.goto("/dashboard/messages/push");
  const item = page.locator('[data-testid="scheduled-panel"] li[data-status="skipped"]').first();
  await expect(item).toBeVisible();
  await expect(item.locator("span.bd")).toHaveText("لم تُرسل");
  await expect(item.locator(".text-bad")).toHaveCount(0);
});

test("L10 + L12 + L13: a promotion push defaults to 09:00 / 17:00, its job waits for a paused card and is deleted with the promotion; an orphan job ends quietly", async ({ page }) => {
  const o = await signUp(page.request, "r34-promo");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card } = await stampCardWithCustomer(page.request);
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const from = riyadhDay(1), to = riyadhDay(3);

  // L10: saved without times → 09:00 of the first day, 17:00 of the last
  const r = await page.request.post(`/api/cards/${card.id}/promotions`, {
    data: { name: "عرض الشتاء", description: "", startsAt: from, endsAt: `${to}T23:59:59`, pushStart: { active: true, text: "بدأ العرض", at: "" }, pushEnd: { active: true, text: "آخر يوم", at: "" } },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const promo = ((await r.json()) as { promotion: { id: string; config: { pushStart: { at: string }; pushEnd: { at: string } } } }).promotion;
  expect(promo.config.pushStart.at).toBe(`${from}T09:00`);
  expect(promo.config.pushEnd.at).toBe(`${to}T17:00`);

  // the tick queues the start job at 06:00Z of that day (09:00 Riyadh)
  await tick(page.request);
  const startKey = `promo:${promo.id}:start:`;
  const start = await db.scheduledJob.findFirstOrThrow({ where: { merchantId: m.id, dedupeKey: { startsWith: startKey } } });
  expect(start.dedupeKey!.endsWith(`${from}T06:00:00.000Z`), start.dedupeKey!).toBeTruthy();
  expect(start.runAt.toISOString()).toBe(`${from}T06:00:00.000Z`);

  // L13: due now on a paused card → the job waits with a wait message; 49 h late → «لم تُرسل» (visible, not «تم»)
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  await db.scheduledJob.update({ where: { id: start.id }, data: { runAt: new Date(Date.now() - 1000) } });
  await tick(page.request);
  let j = await db.scheduledJob.findUniqueOrThrow({ where: { id: start.id } });
  expect(j.status).toBe("pending");
  expect(j.attempts).toBe(0);
  expect(j.lastError).toContain("ينتظر");
  // the push time is moved to 49 h ago (whole minutes: the stored Riyadh-local «YYYY-MM-DDTHH:mm» must map back to it)
  const lateDate = new Date(Math.floor(ago(49).getTime() / 60e3) * 60e3);
  const lateAt = lateDate.toISOString();
  await db.scheduledJob.update({ where: { id: start.id }, data: { runAt: new Date(Date.now() - 1000), payload: JSON.stringify({ promotionId: promo.id, which: "start", at: lateAt }) } });
  await db.promotion.update({ where: { id: promo.id }, data: { config: JSON.stringify({ pushStart: { active: true, text: "بدأ العرض", at: new Date(+lateDate + 3 * H).toISOString().slice(0, 16) }, pushEnd: { active: true, text: "آخر يوم", at: `${to}T17:00` } }) } });
  await tick(page.request);
  j = await db.scheduledJob.findUniqueOrThrow({ where: { id: start.id } });
  expect(j.status).toBe("skipped");
  expect(j.lastError).toBe("لم تُرسل: البطاقة موقوفة");

  // L12: deleting the promotion deletes its pending jobs (the end push is still pending), and the panel shows no failure
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, status: "pending", dedupeKey: { startsWith: `promo:${promo.id}:` } } })).toBe(1);
  const del = await page.request.delete(`/api/cards/${card.id}/promotions/${promo.id}`);
  expect(del.ok()).toBeTruthy();
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, status: "pending", dedupeKey: { startsWith: `promo:${promo.id}:` } } })).toBe(0);
  expect(await db.promotion.count({ where: { id: promo.id } })).toBe(0);

  // an orphan job (its promotion gone before the fix) ends «تم» on its first run instead of three failures
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const orphan = await db.scheduledJob.create({
    data: { merchantId: m.id, kind: "promotion_push", runAt: new Date(Date.now() - 1000), dedupeKey: `promo:none-${m.id}:start:x`, payload: JSON.stringify({ promotionId: "none", which: "start", at: new Date().toISOString() }) },
  });
  await tick(page.request);
  j = await db.scheduledJob.findUniqueOrThrow({ where: { id: orphan.id } });
  expect(j.status).toBe("done");
  expect(j.attempts).toBe(1);
  expect(j.lastError).toBe("");
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, status: "failed" } })).toBe(0);

  // a promotion saved before round 34 (push time empty) whose start push already went out at the old 00:00 time:
  // the moved 09:00 time must not queue a second start job (the legacy key is honoured)
  const legacyFrom = riyadhDay(0);
  const legacy = await db.promotion.create({
    data: { merchantId: m.id, name: "عرض قديم", status: "active", cardId: card.id, startsAt: new Date(`${legacyFrom}T00:00:00+03:00`), endsAt: new Date(`${riyadhDay(2)}T23:59:59+03:00`), config: JSON.stringify({ pushStart: { active: true, text: "بدأ", at: "" } }) },
  });
  const legacyAt = new Date(`${legacyFrom}T00:00:00+03:00`);
  await db.scheduledJob.create({
    data: { merchantId: m.id, kind: "promotion_push", runAt: legacyAt, status: "done", doneAt: legacyAt, dedupeKey: `promo:${legacy.id}:start:${legacyAt.toISOString()}`, payload: JSON.stringify({ promotionId: legacy.id, which: "start", at: legacyAt.toISOString() }) },
  });
  await tick(page.request);
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, dedupeKey: { startsWith: `promo:${legacy.id}:start:` } } })).toBe(1);
  // the same promotion with no legacy job gets its 09:00 job as usual
  await db.scheduledJob.deleteMany({ where: { merchantId: m.id, dedupeKey: { startsWith: `promo:${legacy.id}:` } } });
  await tick(page.request);
  const fresh = await db.scheduledJob.findFirstOrThrow({ where: { merchantId: m.id, dedupeKey: { startsWith: `promo:${legacy.id}:start:` } } });
  expect(fresh.runAt.toISOString()).toBe(`${legacyFrom}T06:00:00.000Z`);
});

test("L15 + L38: deleting a card deletes its promotions and their pending jobs, the pending parts of its scheduled messages, and strips customer names from its log rows", async ({ page }) => {
  const o = await signUp(page.request, "r34-del");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  const promo = await db.promotion.create({ data: { merchantId: m.id, name: "عرض", status: "active", cardId: card.id } });
  const pm = await db.pushMessage.create({ data: { merchantId: m.id, cardId: card.id, audience: "all", message: "x", status: "scheduled", scheduledAt: new Date(Date.now() + 864e5) } });
  const future = new Date(Date.now() + 864e5);
  await db.scheduledJob.createMany({
    data: [
      { merchantId: m.id, kind: "promotion_push", runAt: future, dedupeKey: `promo:${promo.id}:start:${future.toISOString()}`, payload: JSON.stringify({ promotionId: promo.id, which: "start", at: future.toISOString() }) },
      { merchantId: m.id, kind: "push_send", runAt: future, dedupeKey: `promo-push:${promo.id}:start:x:${cc.id}`, payload: JSON.stringify({ customerCardId: cc.id, to: `سارة · ${row.code}`, subject: "s", body: "b", source: `push:promo-${promo.id}` }) },
      { merchantId: m.id, kind: "push_send", runAt: future, dedupeKey: `push:${pm.id}:${cc.id}`, payload: JSON.stringify({ customerCardId: cc.id, to: `سارة · ${row.code}`, subject: "s", body: "b", source: `push:${pm.id}` }) },
      // a job that already ran keeps its row (history), like a job of another merchant's card would
      { merchantId: m.id, kind: "promotion_push", runAt: ago(1), status: "done", doneAt: ago(1), dedupeKey: `promo:${promo.id}:end:${ago(1).toISOString()}`, payload: JSON.stringify({ promotionId: promo.id, which: "end", at: ago(1).toISOString() }) },
      // a finished send to a holder of this card still names them in its payload: gone with the card (L38)
      { merchantId: m.id, kind: "push_send", runAt: ago(2), status: "done", doneAt: ago(2), dedupeKey: `rule:r34:${cc.id}:old`, payload: JSON.stringify({ customerCardId: cc.id, to: `سارة · ${row.code}`, subject: "s", body: "b", source: "rule:x" }) },
    ],
  });
  await db.outboxLog.createMany({
    data: [
      { merchantId: m.id, channel: "push", to: `سارة · ${row.code}`, subject: "بطاقة أختام", body: "مرحبًا", source: `push:${pm.id}`, status: "sent" },
      { merchantId: m.id, channel: "push", to: `سارة 123 · ${row.code}`, subject: "بطاقة أختام", body: "اسم فيه أرقام", source: "rule:x", status: "sent" },
      { merchantId: m.id, channel: "push", to: "+3 من العملاء الآخرين", subject: "ملخص", body: "x", source: `push:${pm.id}`, status: "logged" },
      { merchantId: m.id, channel: "push", to: `نورة · 000000-000-000`, subject: "بطاقة أخرى", body: "x", source: "rule:y", status: "sent" },
    ],
  });

  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  const r = await page.request.delete(`/api/cards/${card.id}?confirm=1`);
  const j = (await r.json()) as Record<string, number>;
  expect(r.ok(), JSON.stringify(j)).toBeTruthy();
  expect(j.deletedPromotions).toBe(1);
  expect(j.cancelledPushes).toBe(1);
  expect(j.removedJobs).toBe(4);
  expect(await db.promotion.count({ where: { merchantId: m.id } })).toBe(0);
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, status: "pending" } })).toBe(0);
  // the promotion's finished job (no customer in it) stays; the holder's finished send is gone
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, status: "done" } })).toBe(1);
  expect(await db.scheduledJob.count({ where: { merchantId: m.id, payload: { contains: cc.id } } })).toBe(0);
  // the log rows stay (send history) but name nobody: «سارة · code» → «code»; other labels untouched
  // (push rows only: the sign-up confirmation e-mail is logged for this merchant too)
  const tos = (await db.outboxLog.findMany({ where: { merchantId: m.id, channel: "push" }, select: { to: true }, orderBy: { to: "asc" } })).map((x) => x.to).sort();
  expect(tos).toEqual([row.code, row.code, "+3 من العملاء الآخرين", "نورة · 000000-000-000"].sort());
  // the promotions page has no row left to re-activate («—» card link, L15)
  await page.goto("/dashboard/cards/promotions");
  await expect(page.getByText("لا توجد عروض بعد")).toBeVisible();
});
