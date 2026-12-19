// Round 32: what a first café and its customers hit (docs/PLAN-2026-12-REVIEW2-FIXES.md): M2+L5, M1, M6, M21/L39,
// L1, L4, L6, L11, L22. L7 (rating box copy) and the import preselection are client-only and read by eye / review.
import { spawnSync } from "node:child_process";
import { test, expect, request } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
let seq = 0;
const rid = (t: string) => `r32device_${t}${Date.now()}${seq++}`;
const visitsOf = (merchantId: string) => {
  const r = spawnSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/visits-probe.ts", merchantId], { cwd: process.cwd(), encoding: "utf8", shell: true, timeout: 90_000 });
  const m = /VISITS (\d+)/.exec(r.stdout);
  return m ? Number(m[1]) : NaN;
};

test("M2/L5: welcome stamps that fill the card keep the reward; a points link replaces the welcome points", async ({ page }) => {
  await signUp(page.request, "r32-welcome");
  const c = await page.request.post("/api/cards", { data: { name: "أختام", type: "stamp", design: { stampCount: 10 }, info: { rewardDetails: "قهوة" }, settings: { welcomeStamps: 10 } } });
  const card = (await c.json()) as { id: string; slug: string };
  const i = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } });
  const issued = (await i.json()) as { id: string };
  expect(issued.id, JSON.stringify(issued)).toBeTruthy();
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  expect([row.stamps, row.rewardsAvailable]).toEqual([0, 1]);
  // the join page strip previews the same: a reward, not «10 من 10»
  await page.goto(`/join/${card.slug}`);
  await expect(page.getByText("هديتك عند الانضمام")).toContainText("10");

  const p = await page.request.post("/api/cards", { data: { name: "نقاط", type: "reward", design: {}, info: { rewardDetails: "هدية" }, settings: { welcomeStamps: 50, utmLinks: [{ source: "ig", welcomeStamps: 5, expiryDays: 0 }] } } });
  const pts = (await p.json()) as { id: string; slug: string };
  const j1 = (await (await page.request.post(`/api/issue/${pts.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } })).json()) as { id: string };
  const j2 = (await (await page.request.post(`/api/issue/${pts.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true, utm: { source: "ig" } } })).json()) as { id: string };
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: j1.id } })).points).toBe(50);
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: j2.id } })).points).toBe(5);
});

test("M1: a customer the merchant added without a card gets a clear answer from the join link and no hidden card", async ({ page }) => {
  const o = await signUp(page.request, "r32-nocard");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const c = await page.request.post("/api/cards", { data: { name: "أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } } });
  const card = (await c.json()) as { id: string; slug: string };
  const tel = phone();
  await db.customer.create({ data: { merchantId: m.id, name: "عميل مستورد", phone: `+966${tel.slice(1)}`, utm: "dashboard|manual|", device: "" } });
  const ctx = await request.newContext({ baseURL: BASE });
  const r = await ctx.post(`/api/issue/${card.slug}`, { data: { phone: tel, name: "عميل مستورد", dial: "+966", privacy: true } });
  const status = r.status();
  const j = (await r.json()) as { error?: string };
  expect(status, JSON.stringify(j)).toBe(409);
  expect(j.error).toContain("رقمك مسجّل لدى المتجر");
  expect(await db.customerCard.count({ where: { cardId: card.id } })).toBe(0);

  // a profile the join form created, whose only card is gone (the program was deleted): a fresh self-join, the typed
  // details replace the stored ones
  const tel2 = phone();
  const old = await db.customer.create({ data: { merchantId: m.id, name: "اسم قديم", phone: `+966${tel2.slice(1)}`, birthday: "01/01", utm: "qr|poster|", device: "iPhone" } });
  const r2 = await ctx.post(`/api/issue/${card.slug}`, { data: { phone: tel2, name: "اسم جديد", dial: "+966", privacy: true } });
  const j2 = (await r2.json()) as { id?: string; serial?: string };
  await ctx.dispose();
  expect(r2.status(), JSON.stringify(j2)).toBe(200);
  expect(j2.serial).toBeTruthy();
  // the default join form asks for the phone only, so the stored name and birthday are replaced by the typed (empty) ones
  const after = await db.customer.findUniqueOrThrow({ where: { id: old.id } });
  expect(after.name).not.toBe("اسم قديم");
  expect(after.birthday).toBe("");
  expect(await db.customerCard.count({ where: { cardId: card.id, customerId: old.id } })).toBe(1);
});

test("M6: fewer stamps than a holder already has is refused; more is fine", async ({ page }) => {
  await signUp(page.request, "r32-count");
  const { card, cc } = await stampCardWithCustomer(page.request, { stampCount: 10 });
  await db.customerCard.update({ where: { id: cc.id }, data: { stamps: 8 } });
  const body = (n: number) => ({ name: "بطاقة أختام", type: "stamp", design: { stampCount: n }, info: { rewardDetails: "مشروب مجاني من اختيارك" } });
  const less = await page.request.put(`/api/cards/${card.id}`, { data: body(6) });
  expect(less.status()).toBe(409);
  expect((await less.json()).code).toBe("stamp_count_locked");
  expect((await page.request.put(`/api/cards/${card.id}`, { data: body(9) })).status(), "9 > 8: allowed").toBe(200);
  expect((await page.request.put(`/api/cards/${card.id}`, { data: body(12) })).status()).toBe(200);
  expect((await page.request.put(`/api/cards/${card.id}`, { data: body(8) })).status(), "8 = holder's 8: refused").toBe(409);
});

test("M21/L39: a referral first visit counts as one visit, not three", async ({ page }) => {
  const o = await signUp(page.request, "r32-visits");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const c = await page.request.post("/api/cards", { data: { name: "إحالة", type: "stamp", design: { stampCount: 8 }, info: { rewardDetails: "قهوة", referral: { enabled: true, referrer: 2, newcomer: 1, trigger: "first_visit" } } } });
  const card = (await c.json()) as { id: string; slug: string };
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const ref = (await (await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "الداعي", dial: "+966", privacy: true } })).json()) as { id: string };
  const refCode = (await db.customerCard.findUniqueOrThrow({ where: { id: ref.id } })).refCode;
  const friendCtx = await request.newContext({ baseURL: BASE });
  const friend = (await (await friendCtx.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "الصديق", dial: "+966", privacy: true, ref: refCode } })).json()) as { id: string };
  await friendCtx.dispose();
  const visit = await (await page.request.post("/api/scanner/action", { data: { id: friend.id, action: "add", qty: 1, requestId: rid("v") } })).json();
  expect(visit.ok, JSON.stringify(visit)).toBeTruthy();
  expect(await db.transaction.count({ where: { merchantId: m.id, kind: "stamp" } }), "visit + two referral payouts").toBe(3);
  expect(visitsOf(m.id)).toBe(1);
});

test("L1: a 30-day card issued in the afternoon is valid through the whole printed day (Riyadh)", async ({ page }) => {
  await signUp(page.request, "r32-days");
  const c = await page.request.post("/api/cards", { data: { name: "أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" }, settings: { expiry: { mode: "days", date: "", days: 30 } } } });
  const card = (await c.json()) as { slug: string };
  const i = (await (await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } })).json()) as { id: string };
  const exp = (await db.customerCard.findUniqueOrThrow({ where: { id: i.id } })).expiresAt!;
  const riyadh = new Date(exp.getTime() + 3 * 36e5);
  expect([riyadh.getUTCHours(), riyadh.getUTCMinutes(), riyadh.getUTCSeconds()]).toEqual([23, 59, 59]);
  const days = (exp.getTime() - Date.now()) / 864e5;
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThan(31.1);
});

test("L4: a queue of 20 joins from one shop address goes through", async ({ page }) => {
  await signUp(page.request, "r32-limit");
  const c = await page.request.post("/api/cards", { data: { name: "أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" }, settings: { maxCards: 0 } } });
  const card = (await c.json()) as { id: string; slug: string };
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  const codes: number[] = [];
  for (let i = 0; i < 20; i++) codes.push((await page.request.post(`/api/issue/${card.slug}`, { headers: { "x-forwarded-for": ip }, data: { phone: phone(), name: "زبون", dial: "+966", privacy: true } })).status());
  expect(codes.every((s) => s === 200), codes.join(",")).toBeTruthy();
});

test("L6: an iPhone web card shows the notifications bar; L11: a paused card is not «تجريبية»; L22: honest scanner hints", async ({ page }) => {
  const o = await signUp(page.request, "r32-copy");
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const { card, cc } = await stampCardWithCustomer(page.request);
  await db.customerCard.update({ where: { id: cc.id }, data: { installedVia: "pwa" } });
  const iphone = await request.newContext({ baseURL: BASE, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  const html = await (await iphone.get(`/app/${cc.serial}`)).text();
  await iphone.dispose();
  expect(html).toContain("تفعيل الإشعارات");

  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  await page.goto("/dashboard/cards");
  await expect(page.getByTestId("paused-note")).toBeVisible();
  await expect(page.getByTestId("test-count")).toHaveCount(0);

  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  await db.customerCard.update({ where: { id: cc.id }, data: { expiresAt: new Date(Date.now() - 864e5) } });
  const expired = JSON.stringify(await (await page.request.post("/api/scanner/lookup", { data: { q: cc.serial } })).json());
  expect(expired).toContain("لا تقبل عمليات جديدة");
  expect(expired).not.toContain("مدّد الصلاحية");
  await db.customerCard.update({ where: { id: cc.id }, data: { expiresAt: null, status: "removed" } });
  const removed = JSON.stringify(await (await page.request.post("/api/scanner/lookup", { data: { q: cc.serial } })).json());
  expect(removed).toContain("الجوال الذي كانت عليه");
});
