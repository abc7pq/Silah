// Referral and gift cards, end to end through the real APIs (2026-12-13, owner: "make sure referral and gifting work").
// Referral: a customer's share link (?ref=) joins a friend; the bonus is paid on the friend's first visit (or at issue),
// once, to both sides. Gift: a prepaid balance with «من» and a dedication, granted on self-join, topped up and spent at
// the scanner, never below zero. API-level, desktop project only. Throw-away owners (@silah.test) are deleted after.
import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
let seq = 0;
const rid = (t: string) => `rg_${t}_${Date.now()}_${seq++}`;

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
  return (await r.json()) as { ok?: boolean; error?: string };
}
const row = (id: string) => db.customerCard.findUniqueOrThrow({ where: { id } });
const referralTx = (id: string) => db.transaction.count({ where: { customerCardId: id, note: "مكافأة إحالة" } });

test("referral on first visit: the friend joins through the share link, both get their bonus once, on the first visit only", async ({ page }) => {
  await signUp(page.request, "ref-visit");
  const c = await card(page.request, {
    name: "بطاقة الإحالة",
    type: "stamp",
    design: { stampCount: 8 },
    info: { rewardDetails: "مشروب مجاني", referral: { enabled: true, referrer: 2, newcomer: 1, trigger: "first_visit" } },
  });
  const referrer = await issue(page.request, c.slug, { phone: phone() });
  expect(referrer.refCode).toBeTruthy();

  const friendCtx = await request.newContext({ baseURL: BASE });
  const friend = await issue(friendCtx, c.slug, { phone: phone(), ref: referrer.refCode });
  await friendCtx.dispose();
  expect(friend.referredById).toBe(referrer.id);
  // nothing is paid at the join: this card pays on the first visit
  expect((await row(referrer.id)).stamps).toBe(0);
  expect((await row(friend.id)).stamps).toBe(0);

  // the friend's first visit: 1 stamp + 1 newcomer bonus; the referrer gets 2
  expect((await scan(page.request, friend.id, { action: "add", qty: 1 })).ok).toBeTruthy();
  expect((await row(friend.id)).stamps).toBe(2);
  expect((await row(referrer.id)).stamps).toBe(2);
  expect(await referralTx(friend.id)).toBe(1);
  expect(await referralTx(referrer.id)).toBe(1);

  // a second visit pays nothing more
  expect((await scan(page.request, friend.id, { action: "add", qty: 1 })).ok).toBeTruthy();
  expect((await row(friend.id)).stamps).toBe(3);
  expect((await row(referrer.id)).stamps).toBe(2);
  expect(await referralTx(referrer.id)).toBe(1);

  // «من دعا من» on the customer pages: the referrer lists the friend (who visited), the friend names the referrer
  await db.customer.update({ where: { id: referrer.customerId }, data: { name: "الداعي التجريبي" } });
  await db.customer.update({ where: { id: friend.customerId }, data: { name: "الصديق التجريبي" } });
  await page.goto(`/dashboard/customers/${referrer.customerId}`);
  const list = page.getByTestId("referrals-list");
  await expect(list).toContainText("الصديق التجريبي");
  await expect(list).toContainText("زار");
  await expect(page.getByTestId("referral-box")).toContainText("عميلًا واحدًا");
  await expect(page.getByTestId("referred-by")).toContainText("انضم مباشرة");
  await page.goto(`/dashboard/customers/${friend.customerId}`);
  await expect(page.getByTestId("referred-by")).toContainText("الداعي التجريبي");
});

test("referral at issue: the bonus is paid when the friend's card is issued", async ({ page }) => {
  await signUp(page.request, "ref-issue");
  const c = await card(page.request, {
    name: "بطاقة نقاط بالإحالة",
    type: "stamp",
    design: { stampCount: 6 },
    info: { rewardDetails: "قهوة مجانية", referral: { enabled: true, referrer: 1, newcomer: 1, trigger: "issue" } },
  });
  const referrer = await issue(page.request, c.slug, { phone: phone() });
  const friendCtx = await request.newContext({ baseURL: BASE });
  const friend = await issue(friendCtx, c.slug, { phone: phone(), ref: referrer.refCode });
  await friendCtx.dispose();
  expect(friend.referredById).toBe(referrer.id);
  expect((await row(referrer.id)).stamps).toBe(1);
  expect((await row(friend.id)).stamps).toBe(1);
});

test("gift card: self-join gets the gift balance, the card shows «من» and the dedication, top-up and spend work, never below zero", async ({ page }) => {
  await signUp(page.request, "gift");
  const c = await card(page.request, {
    name: "بطاقة الهدية",
    type: "gift",
    info: { rewardDetails: "رصيد هدية للمشتريات" },
    settings: { giftBalance: 100, giftFrom: "نورة", giftMessage: "كل عام وأنت بخير", selfJoinValue: true },
  });
  const g = await issue(page.request, c.slug, { phone: phone() });
  expect(g.balance).toBe(100);

  // the customer's web card shows the giver and the dedication
  const html = await (await page.request.get(`/app/${g.code}`)).text();
  expect(html).toContain("نورة");
  expect(html).toContain("كل عام وأنت بخير");

  // spend 30 → 70; top up 50 → 120
  expect((await scan(page.request, g.id, { action: "redeem", purchase: 30 })).ok).toBeTruthy();
  expect((await row(g.id)).balance).toBe(70);
  expect((await scan(page.request, g.id, { action: "add", purchase: 50 })).ok).toBeTruthy();
  expect((await row(g.id)).balance).toBe(120);
  // more than the balance is refused and changes nothing
  const over = await scan(page.request, g.id, { action: "redeem", purchase: 500 });
  expect(over.ok).toBeFalsy();
  expect(String(over.error)).toContain("الرصيد غير كاف");
  expect((await row(g.id)).balance).toBe(120);

  // the landing page describes the gift card as it works (owner, 2026-12-13)
  const landing = await (await page.request.get("/")).text();
  expect(landing).toContain("رصيد مدفوع مسبقًا يُهدى لمن تحب");
  expect(landing).toContain("تصل إلى الجوال في ثوانٍ مع رسالة إهداء");
});

test("gift card without self-join value: the card starts at 0 and the merchant loads it for the recipient", async ({ page }) => {
  await signUp(page.request, "gift-zero");
  const c = await card(page.request, {
    name: "هدية بشحن يدوي",
    type: "gift",
    info: { rewardDetails: "رصيد هدية" },
    settings: { giftBalance: 200, giftFrom: "فهد", giftMessage: "مبروك", selfJoinValue: false },
  });
  const g = await issue(page.request, c.slug, { phone: phone() });
  expect(g.balance).toBe(0);
  expect((await scan(page.request, g.id, { action: "add", purchase: 200 })).ok).toBeTruthy();
  expect((await row(g.id)).balance).toBe(200);
});
