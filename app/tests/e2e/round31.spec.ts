// Round 31: the urgent group of review 2 (docs/PLAN-2026-12-REVIEW2-FIXES.md): M8 + L42 (past fixed expiry), M7 (builder
// shows the server's reason), M16 (/p/ gone), L8 (strip.png serial guard), M20 (wallet test message honours consent).
import { test, expect } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;

test("M8/L42: a card whose fixed expiry date passed cannot be activated, blocks the join page and issues nothing", async ({ page }) => {
  await signUp(page.request, "r31-expired");
  const c = await page.request.post("/api/cards", {
    data: { name: "كوبون قديم", type: "coupon", design: {}, info: { rewardDetails: "خصم 20%" }, settings: { couponValue: "خصم 20%", expiry: { mode: "date", date: "2020-01-31", days: 0 } } },
  });
  const card = (await c.json()) as { id: string; slug: string };
  expect(card.slug, JSON.stringify(card)).toBeTruthy();
  // activation is refused with the new validation message
  const act = await page.request.post(`/api/cards/${card.id}/status`, { data: { status: "active" } });
  expect(act.status()).toBe(422);
  expect((await act.json()).error).toContain("تاريخ الانتهاء قد مضى");
  // the join page says so before the form
  await page.goto(`/join/${card.slug}`);
  await expect(page.getByRole("alert")).toContainText("انتهت صلاحية هذه البطاقة");
  await expect(page.locator("form")).toHaveCount(0);
  // and the API issues nothing
  const i = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } });
  expect(i.status()).toBe(403);
  expect((await i.json()).error).toContain("انتهت صلاحية");
  expect(await db.customerCard.count({ where: { cardId: card.id } })).toBe(0);
  // a future fixed date still works
  const ok = await page.request.put(`/api/cards/${card.id}`, {
    data: { name: "كوبون قديم", type: "coupon", design: {}, info: { rewardDetails: "خصم 20%" }, settings: { couponValue: "خصم 20%", expiry: { mode: "date", date: "2031-01-31", days: 0 } } },
  });
  expect(ok.status(), await ok.text()).toBe(200);
  const i2 = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } });
  expect(i2.status(), await i2.text()).toBe(200);
});

test("M7: the builder shows the server's reason and reverts a type change the server refused", async ({ page }) => {
  const o = await signUp(page.request, "r31-builder");
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const c = await page.request.post("/api/cards", { data: { name: "أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } } });
  const card = (await c.json()) as { id: string; slug: string };
  // the builder opens while the card has no customer yet (type not locked at load)…
  await page.goto(`/dashboard/cards/${card.id}/edit?step=type`);
  await expect(page.locator('[data-type="reward"]')).toBeEnabled();
  // …then a first (test) card is issued behind its back
  const i = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } });
  expect(i.status(), await i.text()).toBe(200);
  await page.locator('[data-type="reward"]').click();
  await expect(page.getByTestId("toast-err")).toContainText("لا يمكن تغيير نوع البطاقة");
  // the type is back, the step is locked, and the stored card is untouched
  await expect(page.locator('[data-type="stamp"]')).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('[data-type="reward"]')).toBeDisabled();
  await page.waitForTimeout(1500);
  expect((await db.card.findUniqueOrThrow({ where: { id: card.id } })).type).toBe("stamp");
});

test("M16: the legacy /p/{id} link and its manifest are gone; L8: strip.png still renders for a real serial", async ({ page }) => {
  await signUp(page.request, "r31-legacy");
  const { card, cc } = await stampCardWithCustomer(page.request);
  expect((await page.request.get(`/p/${cc.id}`, { maxRedirects: 0 })).status()).toBe(404);
  expect((await page.request.get(`/p/${cc.id}/manifest.webmanifest`, { maxRedirects: 0 })).status()).toBe(404);
  const strip = await page.request.get(`/api/wallet/img/${card.id}/strip.png?serial=${encodeURIComponent(cc.serial)}`);
  expect(strip.status()).toBe(200);
  expect(strip.headers()["content-type"]).toContain("image/png");
  // a serial that exists nowhere answers 404 (counted as a guess), never an empty grid (review 2026-12-21C, WALLETPROTO-3)
  expect((await page.request.get(`/api/wallet/img/${card.id}/strip.png?serial=000000-000-001`)).status()).toBe(404);
});

test("M20: the wallet test message needs consent, refuses a removed card and is written to the send log", async ({ page }) => {
  const o = await signUp(page.request, "r31-wallet-msg");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { cc } = await stampCardWithCustomer(page.request);
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  // the offers are on from the join since 2026-12-20: stop them first → refused, nothing logged
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: false } });
  const r1 = await page.request.post("/api/wallet/admin", { data: { serial: cc.serial, message: "تجربة" } });
  expect(r1.status()).toBe(403);
  expect((await r1.json()).error).toContain("لا يستلم العروض");
  expect(await db.outboxLog.count({ where: { merchantId: m.id, source: "wallet-test" } })).toBe(0);
  // consent given → logged once, with the outbox status
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  const r2 = await page.request.post("/api/wallet/admin", { data: { serial: cc.serial, message: "تجربة" } });
  expect(r2.status(), await r2.text()).toBe(200);
  const j = (await r2.json()) as { ok: boolean; logged: string };
  expect(j.ok).toBe(true);
  expect(j.logged).toBeTruthy();
  const logged = await db.outboxLog.findMany({ where: { merchantId: m.id, source: "wallet-test" } });
  expect(logged.length).toBe(1);
  expect(logged[0].body).toBe("تجربة");
  // a plain sync (no message) still works without consent
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: false } });
  expect((await page.request.post("/api/wallet/admin", { data: { serial: cc.serial } })).status()).toBe(200);
  // a removed card → refused
  await db.customerCard.update({ where: { id: cc.id }, data: { status: "removed" } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  expect((await page.request.post("/api/wallet/admin", { data: { serial: cc.serial, message: "تجربة" } })).status()).toBe(403);
});
