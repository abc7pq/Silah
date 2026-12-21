// Round 41 (the third defect hunt, docs/REVIEW-2026-12-21C-HUNT.md): end-to-end proof of the fixes that touch the
// database or a session (the pure parts are in tests/unit/round41-*.test.ts). The scheduler runs in a child process
// (tick-merchant.ts), scoped to the test merchant.
import { spawnSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer } from "./scanner-helpers";

function tick(merchantId: string) {
  const r = spawnSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/tick-merchant.ts", merchantId], { cwd: process.cwd(), encoding: "utf8", shell: true, timeout: 90_000 });
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}`.slice(-2000) };
}

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});
test.setTimeout(180_000);

test("AUTHZ-1: changing the password in the settings retires an outstanding reset link", async ({ page }) => {
  const o = await signUp(page.request, "r41-tokens");
  // onboarded, or the onboarding window covers the settings page
  const m = await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  // a reset link sent a moment ago (the test server sends no e-mail, so the row is written here)
  const tok = await db.authToken.create({ data: { merchantId: m.id, kind: "reset", tokenHash: `r41-${m.id}-${Date.now()}`, expiresAt: new Date(Date.now() + 30 * 60e3) } });
  await page.goto("/dashboard/settings/personal");
  await page.getByLabel("كلمة المرور الحالية").fill(PASSWORD);
  await page.getByLabel("كلمة المرور الجديدة").fill("Round41-Pass!x");
  await page.getByLabel("تأكيد كلمة المرور").fill("Round41-Pass!x");
  await page.getByRole("button", { name: "حفظ" }).last().click();
  await expect.poll(async () => (await db.authToken.findUniqueOrThrow({ where: { id: tok.id } })).usedAt !== null, { timeout: 15_000 }).toBeTruthy();
});

test("INPUT-5 + AUTHZ-4 + AUTHZ-2: «احمد» finds «أحمد»; a kiosk reads no «آخر العمليات» and cannot pause a program", async ({ page }) => {
  await signUp(page.request, "r41-kiosk");
  const { card, cc } = await stampCardWithCustomer(page.request, { customer: "أحمد الشمري" });
  // the name search folds the hamza (and ة/ه, ى/ي, tatweel) on both sides
  const found = (await (await page.request.post("/api/scanner/lookup", { data: { q: "احمد" } })).json()) as { cards: { id: string }[] };
  expect(found.cards.map((c) => c.id)).toContain(cc.id);
  // one operation from this device, then «آخر العمليات» lists it for the owner
  const deviceId = `r41dev${Date.now()}`;
  const add = await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, requestId: `${deviceId}_1` } });
  expect(add.ok(), await add.text()).toBeTruthy();
  const before = (await (await page.request.post("/api/scanner/recent", { data: { deviceId } })).json()) as { items: unknown[] };
  expect(before.items.length).toBeGreaterThan(0);
  // the same browser becomes a kiosk: no earlier customers' names, and no owner powers
  expect((await page.request.post("/api/scanner/kiosk")).ok()).toBeTruthy();
  const after = (await (await page.request.post("/api/scanner/recent", { data: { deviceId } })).json()) as { items: unknown[] };
  expect(after.items).toEqual([]);
  expect((await page.request.post(`/api/cards/${card.id}/status`, { data: { status: "paused" } })).status()).toBe(404);
  expect((await db.card.findUniqueOrThrow({ where: { id: card.id } })).status).not.toBe("paused");
});

test("LC-1: the merchant restores a card the customer removed from the profile", async ({ page }) => {
  const o = await signUp(page.request, "r41-restore");
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const { cc } = await stampCardWithCustomer(page.request);
  const row = await db.customerCard.update({ where: { id: cc.id }, data: { status: "removed" } });
  await page.goto(`/dashboard/customers/${row.customerId}?card=${cc.id}`);
  await page.getByRole("button", { name: "استعادة البطاقة" }).click();
  await expect(page.getByText("تمت استعادة البطاقة")).toBeVisible();
  const restored = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  expect(restored.status).toBe("active");
  expect(restored.version).toBeGreaterThan(row.version);
});

test("LC-3: a scheduled message held while the account is stopped is not sent days later; one near its time still waits", async ({ page }) => {
  const o = await signUp(page.request, "r41-late");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });
  await db.merchant.update({ where: { id: m.id }, data: { suspendedAt: new Date(), suspendReason: "اختبار" } });
  const old = await db.pushMessage.create({ data: { merchantId: m.id, cardId: card.id, audience: `customer:${row.customerId}`, message: "عرض اليوم فقط", status: "scheduled", scheduledAt: new Date(Date.now() - 49 * 3600e3) } });
  const near = await db.pushMessage.create({ data: { merchantId: m.id, cardId: card.id, audience: `customer:${row.customerId}`, message: "رسالة قريبة", status: "scheduled", scheduledAt: new Date(Date.now() - 60_000) } });
  const r = tick(m.id);
  expect(r.ok, r.out).toBeTruthy();
  const a = await db.pushMessage.findUniqueOrThrow({ where: { id: old.id } });
  expect(a.status).toBe("skipped");
  expect(a.recipients).toBe(0);
  expect((await db.pushMessage.findUniqueOrThrow({ where: { id: near.id } })).status).toBe("scheduled");
});

test("WALLETPROTO-3: a hero URL with a wrong signature is a 404, never an image", async ({ page }) => {
  await signUp(page.request, "r41-hero");
  const { card, cc } = await stampCardWithCustomer(page.request);
  const bad = await page.request.get(`/api/wallet/img/${card.id}/strip.png?cc=${cc.id}&v=1&sig=AAAA`);
  expect(bad.status()).toBe(404);
  // the card's own logo stays public (the join page shows it)
  expect((await page.request.get(`/api/wallet/img/${card.id}/logo.png`)).status()).toBe(200);
});
