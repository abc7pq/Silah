// Round 40 (2026-12-21): the formerly deferred items that need the server.
//  - ONB-3: address search goes through /api/geocode (owner session only, validation, our User-Agent + cache upstream).
//  - AUT-3: a rule switched on now is not due for an event from before it was switched on; a rule without the mark
//    (saved before round 40) still is.
// API-level, desktop project only. Throw-away owners (@silah.test) are deleted after.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

let seq = 0;
const rid = (t: string) => `r40_${t}_${Date.now()}_${seq++}`;
const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
async function card(req: APIRequestContext, data: Record<string, unknown>) {
  const r = await req.post("/api/cards", { data });
  const c = (await r.json()) as { id: string; slug: string };
  expect(c.slug, JSON.stringify(c)).toBeTruthy();
  return c;
}
async function issue(req: APIRequestContext, slug: string, data: Record<string, unknown>) {
  const r = await req.post(`/api/issue/${slug}`, { data: { dial: "+966", privacy: true, ...data } });
  const body = (await r.json()) as Record<string, unknown>;
  expect(r.status(), JSON.stringify(body)).toBe(200);
  return db.customerCard.findUniqueOrThrow({ where: { code: String(body.serial) } });
}
async function scan(req: APIRequestContext, id: string, data: Record<string, unknown>) {
  const r = await req.post("/api/scanner/action", { data: { id, requestId: rid("scan"), ...data } });
  return { status: r.status(), body: (await r.json()) as { ok?: boolean; error?: string; field?: string } };
}

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");
test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test("ONB-3: /api/geocode needs a signed-in owner, validates the query and answers hits (or a clear 502)", async ({ page, request }) => {
  // anonymous: refused before anything upstream
  expect((await request.get("/api/geocode?q=الرياض")).status()).toBe(401);
  await signUp(page.request, "r40-geo");
  const short = await page.request.get("/api/geocode?q=a");
  expect(short.status()).toBe(400);
  const r = await page.request.get("/api/geocode?q=الرياض");
  // 200 with hits when OpenStreetMap answers; 502 with our Arabic sentence when the test server cannot reach it
  expect([200, 502]).toContain(r.status());
  const j = (await r.json()) as { hits?: { label: string; lat: number; lng: number }[]; error?: string };
  if (r.status() === 200) {
    expect(Array.isArray(j.hits)).toBeTruthy();
    for (const h of j.hits ?? []) expect(typeof h.lat === "number" && typeof h.lng === "number" && h.label.length > 0).toBeTruthy();
    // the second call is served from the cache
    const again = (await (await page.request.get("/api/geocode?q=الرياض")).json()) as { cached?: boolean };
    expect(again.cached).toBe(true);
  } else expect(String(j.error)).toContain("تعذّر");
});

test("MDE-5 / MDE-4 / MDE-3 / COPY-4 / SEC2-1: the server-side guards of the second hunt", async ({ page, request }) => {
  await signUp(page.request, "r40-guards");
  // MDE-5: a spend from a gift balance without an amount is refused with the field named
  const gift = await card(page.request, { name: "هدية", type: "gift", info: { rewardDetails: "رصيد" }, settings: { giftBalance: 100, selfJoinValue: true } });
  const g = await issue(page.request, gift.slug, { phone: phone() });
  const noAmount = await scan(page.request, g.id, { action: "redeem" });
  expect(noAmount.body.ok).toBeFalsy();
  expect(noAmount.body.field).toBe("purchase");
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: g.id } })).balance).toBe(100);

  // MDE-4: a prepaid pack cannot shrink below what a holder already used
  const pack = await card(page.request, { name: "باقة", type: "multipass", info: { rewardDetails: "10 زيارات" }, settings: { visitsTotal: 10 } });
  const p = await issue(page.request, pack.slug, { phone: phone() });
  for (let i = 0; i < 4; i++) expect((await scan(page.request, p.id, { action: "add", qty: 1 })).body.ok, `visit ${i + 1}`).toBeTruthy();
  const shrink = await page.request.put(`/api/cards/${pack.id}`, { data: { name: "باقة", type: "multipass", info: { rewardDetails: "10 زيارات" }, settings: { visitsTotal: 3 } } });
  expect(shrink.status()).toBe(409);
  expect(((await shrink.json()) as { code?: string }).code).toBe("visits_total_locked");
  const grow = await page.request.put(`/api/cards/${pack.id}`, { data: { name: "باقة", type: "multipass", info: { rewardDetails: "12 زيارة" }, settings: { visitsTotal: 12 } } });
  expect(grow.ok(), await grow.text()).toBeTruthy();
  // MDE-4 boundary (review R40-C4): a holder who used exactly the new total blocks the decrease too
  const exact = await page.request.put(`/api/cards/${pack.id}`, { data: { name: "باقة", type: "multipass", info: { rewardDetails: "4 زيارات" }, settings: { visitsTotal: 4 } } });
  expect(exact.status()).toBe(409);

  // MDE-2 through the scanner route (review R40-C2): an expired day-based pack is renewed, not refused by the expiry block
  const dayPack = await card(page.request, { name: "باقة شهر", type: "multipass", info: { rewardDetails: "8 زيارات" }, settings: { visitsTotal: 8, expiry: { mode: "days", days: 30 } } });
  const dp = await issue(page.request, dayPack.slug, { phone: phone() });
  await db.customerCard.update({ where: { id: dp.id }, data: { expiresAt: new Date(Date.now() - 2 * 864e5), visits: 8 } });
  expect((await scan(page.request, dp.id, { action: "add", qty: 1 })).body.ok, "an expired pack takes no visit").toBeFalsy();
  const renew = await scan(page.request, dp.id, { action: "redeem", qty: 1 });
  expect(renew.body.ok, JSON.stringify(renew.body)).toBeTruthy();
  const renewed = await db.customerCard.findUniqueOrThrow({ where: { id: dp.id } });
  expect(renewed.visits).toBe(0);
  expect((renewed.expiresAt?.getTime() ?? 0) > Date.now() + 28 * 864e5).toBeTruthy();

  // MDE-3: extending a fixed expiry reaches the holders who carry the old date
  const coupon = await card(page.request, { name: "كوبون", type: "coupon", info: { rewardDetails: "خصم" }, settings: { couponValue: "10%", expiry: { mode: "date", date: "2027-03-01" } } });
  const c1 = await issue(page.request, coupon.slug, { phone: phone() });
  expect(c1.expiresAt?.toISOString()).toBe("2027-03-01T20:59:59.999Z");
  const extend = await page.request.put(`/api/cards/${coupon.id}`, { data: { name: "كوبون", type: "coupon", info: { rewardDetails: "خصم" }, settings: { couponValue: "10%", expiry: { mode: "date", date: "2027-06-30" } } } });
  expect(extend.ok(), await extend.text()).toBeTruthy();
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: c1.id } })).expiresAt?.toISOString()).toBe("2027-06-30T20:59:59.999Z");

  // COPY-4: the consent box can no longer be hidden: a join without the consent is refused whatever the card says
  const hidden = await card(page.request, { name: "بلا خانة", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" }, settings: { privacyPolicy: false } });
  const noConsent = await request.post(`/api/issue/${hidden.slug}`, { data: { phone: phone(), dial: "+966", privacy: false } });
  expect(noConsent.status()).toBe(400);
  expect(String(((await noConsent.json()) as { error?: string }).error)).toContain("الموافقة");

  // SEC2-1: a valid join carried in a body above the cap (1.6 MB of a field) is read as empty, so validation refuses
  // it and nothing is created (without the cap this join would succeed; review TST-1)
  const huge = await request.post(`/api/issue/${hidden.slug}`, { data: { phone: phone(), dial: "+966", privacy: true, fields: { note: "x".repeat(1_600_000) } } });
  expect(huge.status()).toBe(400);
  expect(String(((await huge.json()) as { error?: string }).error)).toContain("رقم الجوال");
  expect(await db.customerCard.count({ where: { cardId: hidden.id } })).toBe(0);
});

test.setTimeout(120_000);
test("AUT-3: switching a rule on does not back-fill events from before; a rule without the mark still does", async ({ page }) => {
  const o = await signUp(page.request, "r40-rule");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  // the «مبتدئ» event is at the card's issue, a moment ago; the rule below is switched on AFTER it
  const after = await db.autoPushRule.create({
    data: { merchantId: m.id, cardId: card.id, kind: "preset", trigger: "rfm_change", message: "أهلا {customerFirstName}", config: JSON.stringify({ unit: "hours", amount: 0, direction: "after", segment: "مبتدئ", enabledAt: new Date(Date.now() + 1000).toISOString() }) },
  });
  // a rule saved before round 40 carries no mark and keeps today's behaviour (the event is inside the 2-day window)
  const legacy = await db.autoPushRule.create({
    data: { merchantId: m.id, cardId: card.id, kind: "preset", trigger: "rfm_change", message: "أهلا {customerFirstName}", config: JSON.stringify({ unit: "hours", amount: 0, direction: "after", segment: "مبتدئ" }) },
  });
  const jobsFor = (ruleId: string) => db.scheduledJob.count({ where: { merchantId: m.id, kind: "push_send", payload: { contains: `"ruleId":"${ruleId}"` } } });
  const t = await page.request.post("/api/scheduler/tick", { data: { evalRules: true } });
  expect(t.ok(), await t.text()).toBeTruthy();
  expect(await jobsFor(legacy.id)).toBe(1);
  expect(await jobsFor(after.id)).toBe(0);
});
