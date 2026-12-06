// A3 + D16 on the scanner: test-mode cards accept every action (marked test) and the owner can activate in one tap;
// double taps and retries never add twice; paused / expired cards explain why nothing can be done; mobile flow.
import { test, expect, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer, uniqueEmail } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function openByPhone(page: Page, phone: string) {
  await page.goto("/scanner");
  await page.getByRole("button", { name: "البحث عن عميل" }).click();
  const box = page.getByRole("searchbox", { name: "بحث" });
  await expect(box).toBeFocused();
  await box.fill(phone);
  await page.getByRole("dialog", { name: "البحث عن عميل" }).getByRole("button", { name: "بحث", exact: true }).click();
  await expect(page.getByTestId("card-customer")).toBeVisible();
  await expect(page.getByTestId("card-customer")).toBeFocused();
}

const stampTx = (ccId: string) => db.transaction.findMany({ where: { customerCardId: ccId, kind: "stamp" } });

test("test-mode card: owner adds a stamp (marked test) and activates in one tap with wipe", async ({ page }) => {
  await signUp(page.request, "testmode");
  const { phone, cc, card } = await stampCardWithCustomer(page.request, { stampCount: 3 });
  await openByPhone(page, phone);
  const banner = page.getByTestId("test-mode");
  await expect(banner).toContainText("وضع تجريبي");
  await expect(banner.getByRole("button", { name: "فعّل البطاقة الآن" })).toBeVisible();
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("result")).toBeVisible();
  await expect(page.getByTestId("result-test")).toBeVisible();
  await expect(page.getByRole("heading", { name: "تمت العملية بنجاح" })).toBeFocused();
  const txs = await stampTx(cc.id);
  expect(txs).toHaveLength(1);
  expect(txs[0].test).toBe(true);
  // the home counter leaves test operations out
  await page.getByRole("button", { name: "العودة للرئيسية" }).click();
  await expect(page.getByTestId("scans-today")).toHaveText("0");

  // activate from the card screen, wiping the test transactions
  await openByPhone(page, phone);
  await expect(page.getByRole("checkbox", { name: /احذف العمليات التجريبية/ })).toBeChecked();
  await page.getByTestId("activate-card").click();
  await expect(page.getByRole("status").filter({ hasText: "تم تفعيل البطاقة" })).toBeVisible();
  await expect(page.getByTestId("test-mode")).toHaveCount(0);
  expect((await db.card.findUniqueOrThrow({ where: { id: card.id } })).status).toBe("active");
  expect(await db.transaction.count({ where: { customerCardId: cc.id, test: true } })).toBe(0);
  // now a real (non-test) stamp
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("result")).toBeVisible();
  await expect(page.getByTestId("result-test")).toHaveCount(0);
  const real = await stampTx(cc.id);
  expect(real.filter((t) => !t.test)).toHaveLength(1);
});

test("test-mode card: a manager sees the notice without the activate button", async ({ browser, page }) => {
  const o = await signUp(page.request, "mgrtest");
  const { phone } = await stampCardWithCustomer(page.request);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const email = uniqueEmail("mgr");
  await db.manager.create({ data: { merchantId: m.id, name: "كاشير الاختبار", email, passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const mp = await ctx.newPage();
  expect((await mp.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  await openByPhone(mp, phone);
  await expect(mp.getByTestId("test-mode")).toContainText("يفعّله المالك");
  await expect(mp.getByTestId("activate-card")).toHaveCount(0);
  await mp.getByTestId("action-submit").click();
  await expect(mp.getByTestId("result-test")).toBeVisible();
  await ctx.close();
});

test("double tap never adds two stamps; same requestId sent twice is applied once", async ({ page }) => {
  await signUp(page.request, "dbl");
  const { phone, cc } = await stampCardWithCustomer(page.request, { stampCount: 10 });
  await openByPhone(page, phone);
  // slow the request down so the second tap lands while the first is in flight
  await page.route("**/api/scanner/action", async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });
  const btn = page.getByTestId("action-submit");
  await btn.dblclick();
  await btn.click({ force: true, trial: false }).catch(() => {});
  await expect(page.getByTestId("result")).toBeVisible();
  expect(await stampTx(cc.id)).toHaveLength(1);
  await page.unroute("**/api/scanner/action");

  // API level: two concurrent requests with the same requestId
  const body = { id: cc.id, action: "add", qty: 1, requestId: "e2eDoubleTap" + Date.now() };
  const [a, b] = await Promise.all([page.request.post("/api/scanner/action", { data: body }), page.request.post("/api/scanner/action", { data: body })]);
  const ja = await a.json();
  const jb = await b.json();
  expect(ja.ok && jb.ok).toBeTruthy();
  expect([ja.duplicate, jb.duplicate].filter(Boolean)).toHaveLength(1);
  expect(await stampTx(cc.id)).toHaveLength(2);
});

test("network failure: the add is queued with its requestId and resent once (no lost and no double stamp)", async ({ page }) => {
  await signUp(page.request, "net");
  const { phone, cc } = await stampCardWithCustomer(page.request, { stampCount: 10 });
  await openByPhone(page, phone);

  // 1) the request never reaches the server: the add goes to the outbox, the resend carries the same requestId
  let n = 0;
  const ids: string[] = [];
  await page.route("**/api/scanner/action", async (route) => {
    ids.push(JSON.parse(route.request().postData() || "{}").requestId);
    if (n++ === 0) return route.abort("internetdisconnected");
    return route.continue();
  });
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("flash")).toContainText("سيُرسل عند عودة الاتصال");
  await page.getByTestId("flash").click();
  // the outbox retries on its own (interval) or from «أعد المحاولة الآن»
  await page.getByTestId("outbox-retry").click().catch(() => {});
  await expect(page.getByTestId("outbox")).toHaveCount(0);
  expect(ids.length).toBeGreaterThanOrEqual(2);
  expect(ids[0]).toBeTruthy();
  expect(new Set(ids).size).toBe(1);
  expect(await stampTx(cc.id)).toHaveLength(1);
  await page.unroute("**/api/scanner/action");

  // 2) the server applies it but the answer is lost: the resend returns the earlier result, still one stamp more
  await openByPhone(page, phone);
  let m = 0;
  await page.route("**/api/scanner/action", async (route) => {
    if (m++ === 0) {
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("flash")).toBeVisible();
  await page.getByTestId("flash").click();
  await page.getByTestId("outbox-retry").click().catch(() => {});
  await expect(page.getByTestId("outbox")).toHaveCount(0);
  expect(await stampTx(cc.id)).toHaveLength(2);
});

test("paused and expired cards are blocked with an Arabic reason; expired stamps are explained", async ({ page }) => {
  await signUp(page.request, "block");
  const { phone, cc, card } = await stampCardWithCustomer(page.request);
  // paused program
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  await openByPhone(page, phone);
  await expect(page.getByTestId("card-block")).toContainText("البرنامج موقوف مؤقتًا");
  await expect(page.getByRole("button", { name: /غير متاح/ })).toBeDisabled();
  let r = await (await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add" } })).json();
  expect(r.ok).toBe(false);
  expect(r.error).toContain("موقوف");
  // expired customer card
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  await db.customerCard.update({ where: { id: cc.id }, data: { expiresAt: new Date(Date.now() - 2 * 864e5) } });
  await openByPhone(page, phone);
  await expect(page.getByTestId("card-block")).toContainText("انتهت صلاحية البطاقة");
  await expect(page.getByTestId("action-submit")).toHaveCount(0);
  r = await (await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add" } })).json();
  expect(r.ok).toBe(false);
  expect(await stampTx(cc.id)).toHaveLength(0);
  // expired stamps (stamp life 30 days, two stamps earned 40 days ago)
  await db.customerCard.update({ where: { id: cc.id }, data: { expiresAt: null, stamps: 2 } });
  const row = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  const settings = { ...JSON.parse(row.settings || "{}"), stampLifeDays: 30 };
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify(settings) } });
  const m = await db.merchant.findUniqueOrThrow({ where: { id: row.merchantId } });
  await db.transaction.create({ data: { merchantId: m.id, customerCardId: cc.id, kind: "stamp", amount: 2, createdAt: new Date(Date.now() - 40 * 864e5) } });
  await openByPhone(page, phone);
  await expect(page.getByTestId("expired-stamps")).toContainText("انتهت صلاحية ختمين");
});

test("daily limits use the Riyadh day: yesterday 23:59 Riyadh does not count, today's stamps do", async ({ page }) => {
  await signUp(page.request, "daily");
  const { cc, card } = await stampCardWithCustomer(page.request, { stampCount: 10 });
  const row = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...JSON.parse(row.settings || "{}"), maxPerDay: 1, oncePerDay: false }) } });
  // midnight in Riyadh as a UTC instant
  const R = 3 * 3600e3;
  const dayStart = new Date(Math.floor((Date.now() + R) / 864e5) * 864e5 - R);
  await db.transaction.create({ data: { merchantId: row.merchantId, customerCardId: cc.id, kind: "stamp", amount: 1, createdAt: new Date(dayStart.getTime() - 60_000) } });
  const add = async () => (await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1 } })).json();
  expect((await add()).ok).toBe(true);
  const second = await add();
  expect(second.ok).toBe(false);
  expect(second.error).toContain("الحد اليومي");

  // once a day: a visit at 23:59 Riyadh yesterday still allows a visit today
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...JSON.parse(row.settings || "{}"), maxPerDay: 0, oncePerDay: true }) } });
  await db.customerCard.update({ where: { id: cc.id }, data: { lastVisitAt: new Date(dayStart.getTime() - 60_000) } });
  expect((await add()).ok).toBe(true);
  const again = await add();
  expect(again.ok).toBe(false);
  expect(again.error).toContain("زيارة واحدة في اليوم");
});

for (const vp of [
  { name: "iPhone 375×812", width: 375, height: 812 },
  { name: "Android 360×800", width: 360, height: 800 },
]) {
  test(`mobile flow ${vp.name}: search by phone → stamp → redeem, long names stay inside the screen`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const longName = "عبدالرحمن بن عبدالعزيز بن محمد آل الشيخ القحطاني الدوسري";
    await signUp(page.request, "mobile", longName, "مقهى ومحمصة الركن الذهبي للقهوة المختصة والحلويات الشرقية");
    const { phone, cc } = await stampCardWithCustomer(page.request, { stampCount: 2, name: "بطاقة الولاء الذهبية لعملاء المقهى المميزين جدًا جدًا", customer: "سارة بنت عبدالله بن فهد آل سعود الشمري العنزي" });
    await page.goto("/scanner");
    const fits = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);
    await openByPhone(page, phone);
    expect(await fits()).toBe(true);
    // two stamps (stepper) → card complete → reward available
    await page.getByTestId("more-qty").tap();
    await page.getByRole("button", { name: "زيادة" }).tap();
    await expect(page.getByTestId("qty")).toHaveText("2");
    await page.getByTestId("action-submit").tap();
    await expect(page.getByTestId("result")).toBeVisible();
    await expect(page.getByText("اكتملت البطاقة")).toBeVisible();
    expect(await fits()).toBe(true);
    await page.getByRole("button", { name: "العودة للرئيسية" }).tap();
    await openByPhone(page, phone);
    await page.getByRole("tab", { name: /صرف/ }).tap();
    await page.getByTestId("action-submit").tap();
    await expect(page.getByTestId("result")).toBeVisible();
    await expect(page.getByTestId("change")).toContainText("مكافأة");
    const after = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
    expect(after.rewardsRedeemed).toBe(1);
    expect(after.rewardsAvailable).toBe(0);
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
