// Round 6 part D: public-route hardening, join privacy across cards, scheduler retention, card-delete cleanup.
// API-level, desktop project only. Throw-away owners (@silah.test) are deleted with everything they own.
import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const RIYADH_MS = 3 * 36e5;
const riyadhDayStart = () => {
  const p = new Date(Date.now() + RIYADH_MS);
  return new Date(Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate()) - RIYADH_MS);
};
const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const key = (n: number) => Array.from({ length: n }, (_, i) => B64[(i * 7 + n) % 64]).join("");
const SUB = { keys: { p256dh: key(87), auth: key(22) } };

async function owner(req: APIRequestContext, tag: string) {
  const o = await signUp(req, tag);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  return m;
}
async function card(req: APIRequestContext, name = "بطاقة القهوة") {
  const r = await req.post("/api/cards", { data: { name, type: "stamp", design: { stampCount: 5 } } });
  const c = (await r.json()) as { id: string; slug: string };
  expect(c.slug, JSON.stringify(c)).toBeTruthy();
  return c;
}
async function issue(req: APIRequestContext, slug: string, data: Record<string, unknown>) {
  const r = await req.post(`/api/issue/${slug}`, { data: { dial: "+966", privacy: true, ...data } });
  return { status: r.status(), body: (await r.json()) as Record<string, unknown> };
}

test("a stray % in a serial is a 404, never a 500; a null body is not a 500", async ({ page }) => {
  expect((await page.request.post("/api/pass/%25/seen")).status()).toBe(404);
  expect((await page.request.get("/app/%25")).status()).toBe(404);
  const r = await page.request.post("/api/auth/login", { data: null, headers: { "content-type": "application/json" } });
  expect(r.status()).toBeLessThan(500);
  // a 5,000-character e-mail is bounded before it keys the login guard
  const long = await page.request.post("/api/auth/login", { data: { email: "a".repeat(5000) + "@x.test", password: "x" } });
  expect(long.status()).toBeLessThan(500);
});

test("push subscribe: only browser push services, bounded keys, five devices per card, no install of a removed card", async ({ page }) => {
  await owner(page.request, "r6d-sub");
  const c = await card(page.request);
  const { body } = await issue(page.request, c.slug, { phone: phone() });
  const serial = String(body.serial);
  const post = (subscription: Record<string, unknown>) => page.request.post(`/api/pass/${serial}/subscribe`, { data: { subscription } });
  expect((await post({ endpoint: "https://10.0.0.5:8443/collect", ...SUB })).status()).toBe(400); // internal host
  expect((await post({ endpoint: "https://169.254.169.254/latest/meta-data/", ...SUB })).status()).toBe(400);
  expect((await post({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "x".repeat(5000), auth: "y" } })).status()).toBe(400); // key sizes
  // loopback is a browser's push service only outside production (nothing real is contacted: the welcome push fails fast)
  for (let i = 0; i < 7; i++) expect((await post({ endpoint: `https://127.0.0.1:9/sub/${i}`, ...SUB })).status()).toBe(200);
  const cc = await db.customerCard.findUniqueOrThrow({ where: { code: serial }, include: { subscriptions: true } });
  expect(cc.subscriptions).toHaveLength(5); // the two oldest were dropped
  expect(cc.pushOptIn).toBe(true);
  // a removed card cannot be brought back by the install beacon
  expect((await page.request.post(`/api/pass/${serial}/remove`)).status()).toBe(200);
  expect((await page.request.post(`/api/pass/${serial}/remove`)).status()).toBe(200); // idempotent
  expect((await page.request.post(`/api/pass/${serial}/install`, { data: { via: "pwa" } })).status()).toBe(409);
  expect((await db.customerCard.findUniqueOrThrow({ where: { code: serial } })).status).toBe("removed");
});

test("joining another card with someone else's phone neither shows nor changes their profile", async ({ page }) => {
  const m = await owner(page.request, "r6d-priv");
  const a = await card(page.request, "بطاقة الأختام");
  const b = await card(page.request, "بطاقة الهدايا");
  const victim = await request.newContext({ baseURL: process.env.E2E_BASE_URL || "http://localhost:3000" });
  const attacker = await request.newContext({ baseURL: process.env.E2E_BASE_URL || "http://localhost:3000" });
  const p = phone();
  const first = await issue(victim, a.slug, { phone: p, marketing: false });
  expect(first.status, JSON.stringify(first.body)).toBe(200);
  const cu = await db.customer.findFirstOrThrow({ where: { merchantId: m.id, phone: `+966${p.slice(1)}` } });
  await db.customer.update({ where: { id: cu.id }, data: { name: "سارة القحطاني", email: "sara@example.com", birthday: "12/05" } });
  const consentsBefore = await db.consentRecord.count({ where: { customerId: cu.id } });

  // another device types the victim's number on the merchant's other card
  const r = await issue(attacker, b.slug, { phone: p, marketing: true });
  expect(r.status).toBe(409);
  expect(r.body.duplicate).toBe(true);
  expect(r.body.serial).toBeUndefined();
  expect(String(r.body.error)).toContain("من قبل");
  const after = await db.customer.findUniqueOrThrow({ where: { id: cu.id } });
  expect([after.name, after.email, after.birthday, after.marketing]).toEqual(["سارة القحطاني", "sara@example.com", "12/05", false]);
  expect(await db.consentRecord.count({ where: { customerId: cu.id } })).toBe(consentsBefore);
  // the card was issued for the real owner and its link went to their phone, not to the attacker
  const onB = await db.customerCard.findFirstOrThrow({ where: { cardId: b.id, customerId: cu.id } });
  const sms = await db.outboxLog.findFirst({ where: { merchantId: m.id, channel: "sms", source: "card-link" }, orderBy: { createdAt: "desc" } });
  expect(sms?.body).toContain(`/app/${onB.code}`);
  // a repeat from the attacker: no second card, the SMS pacing answers
  const again = await issue(attacker, b.slug, { phone: p });
  expect(again.status).toBe(409);
  expect(await db.customerCard.count({ where: { cardId: b.id, customerId: cu.id } })).toBe(1);
  // the victim's own device (it holds card A) gets card B handed back as its own
  const own = await issue(victim, b.slug, { phone: p });
  expect(own.status).toBe(200);
  expect(own.body.existing).toBe(true);
  expect(own.body.serial).toBe(onB.code);
  await victim.dispose();
  await attacker.dispose();
});

test("one phone, many spellings: one customer; a double submit: one card", async ({ page }) => {
  const m = await owner(page.request, "r6d-phone");
  const c = await card(page.request);
  const p = phone(); // 05XXXXXXXX
  expect((await issue(page.request, c.slug, { phone: `966${p.slice(1)}` })).status).toBe(200); // code without "+"
  expect((await issue(page.request, c.slug, { phone: `+966 ${p}` })).status).toBe(200); // trunk zero after the code → same card, same device
  expect((await issue(page.request, c.slug, { phone: `00966${p.slice(1)}` })).status).toBe(200);
  expect(await db.customer.count({ where: { merchantId: m.id } })).toBe(1);
  expect(await db.customerCard.count({ where: { cardId: c.id } })).toBe(1);
  // a new phone submitted twice at the same moment
  const q = phone();
  const both = await Promise.all([issue(page.request, c.slug, { phone: q }), issue(page.request, c.slug, { phone: q })]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(both.every((r) => r.status < 500)).toBeTruthy();
  expect(await db.customer.count({ where: { merchantId: m.id } })).toBe(2);
  expect(await db.customerCard.count({ where: { cardId: c.id } })).toBe(2);
});

test("a queued scan dated before Riyadh midnight is stored at midnight (daily limits cannot be dodged)", async ({ page }) => {
  await owner(page.request, "r6d-at");
  const c = await card(page.request);
  const { body } = await issue(page.request, c.slug, { phone: phone() });
  const yesterday = new Date(Date.now() - 20 * 36e5).toISOString();
  const r = await page.request.post("/api/scanner/action", { data: { id: body.id, action: "add", qty: 1, requestId: `abcdefghijkl_${Date.now()}`, at: yesterday } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const tx = await db.transaction.findFirstOrThrow({ where: { customerCardId: String(body.id), kind: "stamp" } });
  expect(tx.createdAt.getTime()).toBeGreaterThanOrEqual(riyadhDayStart().getTime());
});

test("deleting a card pauses its promotions, drops its rules and scheduled pushes, and unlinks it from locations", async ({ page }) => {
  const m = await owner(page.request, "r6d-del");
  const c = await card(page.request);
  await db.promotion.create({ data: { merchantId: m.id, name: "عرض", status: "active", cardId: c.id } });
  await db.autoPushRule.create({ data: { merchantId: m.id, cardId: c.id, trigger: "inactive", message: "x" } });
  await db.pushMessage.create({ data: { merchantId: m.id, cardId: c.id, message: "x", status: "scheduled", scheduledAt: new Date(Date.now() + 864e5) } });
  const loc = await db.location.create({ data: { merchantId: m.id, name: "الفرع", cardIds: JSON.stringify([c.id, "other"]) } });
  const r = await page.request.delete(`/api/cards/${c.id}`);
  const j = (await r.json()) as Record<string, number>;
  expect(r.ok(), JSON.stringify(j)).toBeTruthy();
  expect([j.pausedPromotions, j.removedRules, j.cancelledPushes]).toEqual([1, 1, 1]);
  expect((await db.promotion.findFirstOrThrow({ where: { merchantId: m.id } })).status).toBe("paused");
  expect(await db.autoPushRule.count({ where: { merchantId: m.id } })).toBe(0);
  expect(await db.pushMessage.count({ where: { merchantId: m.id } })).toBe(0);
  expect(JSON.parse((await db.location.findUniqueOrThrow({ where: { id: loc.id } })).cardIds)).toEqual(["other"]);
});

test("the retention pass removes old finished jobs, outbox rows and runs, and keeps recent ones", async ({ page }) => {
  const m = await owner(page.request, "r6d-prune");
  const old = (days: number) => new Date(Date.now() - days * 864e5);
  const auto = await db.automation.create({ data: { merchantId: m.id, name: "a", graph: "{}" } });
  await db.scheduledJob.createMany({
    data: [
      { merchantId: m.id, kind: "push_send", runAt: old(40), status: "done", doneAt: old(40), createdAt: old(41) },
      { merchantId: m.id, kind: "push_send", runAt: old(2), status: "done", doneAt: old(2), createdAt: old(2) },
      { merchantId: m.id, kind: "push_send", runAt: old(40), status: "pending", createdAt: old(41) }, // pending is never pruned
    ],
  });
  await db.outboxLog.createMany({ data: [{ merchantId: m.id, channel: "push", createdAt: old(200) }, { merchantId: m.id, channel: "push", createdAt: old(10) }] });
  await db.automationRun.createMany({
    data: [
      { merchantId: m.id, automationId: auto.id, status: "done", createdAt: old(100), updatedAt: old(100) },
      { merchantId: m.id, automationId: auto.id, status: "waiting", createdAt: old(100), updatedAt: old(100) }, // waiting is never pruned
    ],
  });
  const r = await page.request.post("/api/scheduler/tick", { data: {} });
  const j = (await r.json()) as { result?: { pruned?: { jobs: number; outbox: number; runs: number } } };
  expect(r.ok(), JSON.stringify(j)).toBeTruthy();
  expect(j.result?.pruned).toEqual({ jobs: 1, outbox: 1, runs: 1 });
  expect(await db.scheduledJob.count({ where: { merchantId: m.id } })).toBe(2);
  // the 200-day row is gone, the 10-day row stays (the tick itself may log other rows for the merchant)
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push", createdAt: { lt: old(100) } } })).toBe(0);
  expect(await db.outboxLog.count({ where: { merchantId: m.id, channel: "push", createdAt: { lt: old(5), gt: old(15) } } })).toBe(1);
  expect(await db.automationRun.count({ where: { merchantId: m.id } })).toBe(1);
});

test("public pass routes answer 429 past their per-address limit when a client address is known", async ({ page }) => {
  await owner(page.request, "r6d-limit");
  const c = await card(page.request);
  const { body } = await issue(page.request, c.slug, { phone: phone() });
  // the limiter ignores loopback: a forwarded address (the proxy's view) is what is limited
  const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await page.request.post(`/api/pass/${body.serial}/remove`, { headers: { "x-forwarded-for": ip } })).status();
  expect(last).toBe(429);
});
