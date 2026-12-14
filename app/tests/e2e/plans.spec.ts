// Round 20: one plan with every feature (owner 2026-12-13). The settings page shows it with a monthly / yearly switch,
// nothing is locked or limited on an active account, the landing page and the terms carry the same prices, a locked
// account still loses everything until a code reactivates it, and «اطلب حذف حسابي» reaches the platform owner.
// Throw-away owners (@silah.test), deleted afterwards.
import { test, expect, type APIRequestContext } from "@playwright/test";
import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer, uniqueEmail } from "./scanner-helpers";
import { PLAN, PLAN_INCLUDES, fmtPrice, yearlyPerMonth, yearlySaving } from "../../src/config/plans";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function owner(req: APIRequestContext, tag: string, paid = false) {
  const o = await signUp(req, tag);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  // skip the onboarding modal; a paid account has the old plan id on purpose: every stored id is the one plan
  await db.merchant.update({ where: { id: m.id }, data: { onboarded: true, ...(paid ? { plan: "start", trial: false, paidUntil: new Date(Date.now() + 30 * 864e5) } : {}) } });
  return m;
}

test("prices: 69.99 a month / 499.99 a year, 40% saving, the same on the landing page, settings and terms", async ({ page }) => {
  expect([PLAN.priceMonthly, PLAN.priceYearly, yearlySaving(), yearlyPerMonth()]).toEqual([69.99, 499.99, 40, 41.67]);
  expect(fmtPrice(PLAN.priceMonthly)).toBe("69.99");
  // landing: one plan card, yearly first, monthly on the switch, no «قريبًا» anywhere
  await page.goto("/");
  const card = page.getByTestId("plan-card");
  await expect(card).toHaveCount(1);
  await expect(page.getByTestId("plan-price")).toContainText("499.99");
  await page.getByRole("group", { name: "مدة الاشتراك" }).getByRole("button", { name: "شهري" }).click();
  await expect(page.getByTestId("plan-price")).toContainText("69.99");
  for (const f of PLAN_INCLUDES) await expect(card).toContainText(f);
  expect(await page.locator("body").innerText()).not.toContain("قريبًا");
  // terms: the price, final, nothing about tax
  const terms = await (await page.request.get("/terms")).text();
  expect(terms).toContain("69.99");
  expect(terms).toContain("499.99");
  expect(terms).not.toContain("ضريبة");
});

test("settings: the one plan, monthly / yearly, trial note; «اطلب الاشتراك» records a request and changes nothing", async ({ page }) => {
  await owner(page.request, "plans-page");
  await page.goto("/dashboard/settings");
  await expect(page.getByTestId("trial-note")).toBeVisible();
  await expect(page.getByTestId("current-plan")).toContainText(PLAN.name);
  await expect(page.getByTestId("plan-full").getByTestId("plan-current")).toHaveText("خلال التجربة");
  await expect(page.getByTestId("price-full")).toHaveText("69.99");
  await page.getByTestId("period-yearly").click();
  await expect(page.getByTestId("price-full")).toHaveText("499.99");
  await expect(page.locator("#sub-plan")).toHaveCount(0); // no plan to choose
  // «شهري / سنوي» and the form's «المدة» are one choice (live test 2026-12-14)
  await expect(page.locator("#sub-months")).toHaveValue("12");
  await page.locator("#sub-months").selectOption("1");
  await expect(page.getByTestId("period-monthly")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("price-full")).toHaveText("69.99");
  await page.getByTestId("period-yearly").click();
  await page.getByTestId("choose-full").click();
  await expect(page.locator("#sub-months")).toHaveValue("12");
  await expect(page.getByTestId("sub-total")).toContainText("499.99");
  await page.locator("#sub-phone").fill("0551234567");
  await page.getByTestId("sub-send").click();
  await expect(page.getByTestId("sub-done")).toBeVisible();
  const m = await db.merchant.findFirstOrThrow({ where: { email: { contains: "plans-page" } }, orderBy: { createdAt: "desc" }, include: { subRequests: true } });
  expect(m.trial).toBe(true);
  expect(m.subRequests.map((r) => [r.plan, r.months, r.phone, r.status])).toEqual([["full", 12, "+966551234567", "new"]]);
  await page.reload();
  await expect(page.getByTestId("sub-pending")).toContainText("سنة");
  // the monthly request costs 69.99
  await page.getByTestId("period-monthly").click();
  await page.getByTestId("choose-full").click();
  await expect(page.locator("#sub-months")).toHaveValue("1");
  await expect(page.getByTestId("sub-total")).toContainText("69.99");
});

/** sha256 like lib/subscriptions codeHash (that module is server-only) */
const codeHash = (body: string) => createHash("sha256").update(`silah-code:${body}`).digest("hex");

test("trial over: grace strip, then locked → /billing; scanner and join refuse; an activation code brings it back", async ({ page }) => {
  await db.activationCode.deleteMany({ where: { codeHash: { in: [codeHash("XXXX2345"), codeHash("ABCD2345")] } } });
  const m = await owner(page.request, "plans-lock");
  const { card } = await stampCardWithCustomer(page.request);
  // ended yesterday: grace (everything works, a warning on every page)
  await db.merchant.update({ where: { id: m.id }, data: { trialEndsAt: new Date(Date.now() - 864e5) } });
  await page.goto("/dashboard");
  await expect(page.getByTestId("access-strip")).toContainText("يتوقف الحساب بعد");
  // ended 4 days ago: locked
  await db.merchant.update({ where: { id: m.id }, data: { trialEndsAt: new Date(Date.now() - 4 * 864e5) } });
  await page.goto("/dashboard/customers");
  await expect(page).toHaveURL(/\/billing$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("انتهت تجربتك المجانية");
  // dashboard API refuses, scanner sign-in refuses, join page issues nothing new
  expect((await page.request.post(`/api/cards/${card.id}/status`, { data: { status: "paused" } })).ok()).toBeFalsy();
  const sc = await page.request.post("/api/scanner/login", { data: { email: m.email, password: PASSWORD } });
  expect(sc.status()).toBe(403);
  expect((await sc.json()).locked).toBe(true);
  const join = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: `05${Math.floor(10000000 + Math.random() * 89999999)}`, name: "عميل جديد", dial: "+966", privacy: true } });
  expect(join.status()).toBe(403);
  // a code bound to ANOTHER account is refused with the same message as a wrong one
  await db.activationCode.create({ data: { codeHash: codeHash("XXXX2345"), tail: "2345", plan: "full", months: 3, merchantId: "someone-else", expiresAt: new Date(Date.now() + 864e5) } });
  await page.locator("#act-code").fill("SLH-XXXX-2345");
  await page.getByTestId("code-send").click();
  await expect(page.getByTestId("code-form").getByRole("alert")).toContainText("الرمز غير صحيح");
  // its own code (typed in lower case without the prefix) activates the plan for 3 months and opens the dashboard
  await db.activationCode.create({ data: { codeHash: codeHash("ABCD2345"), tail: "2345", plan: "full", months: 3, merchantId: m.id, expiresAt: new Date(Date.now() + 864e5) } });
  await page.locator("#act-code").fill("abcd 2345");
  await page.getByTestId("code-send").click();
  // the action revalidates /billing, which now redirects: the dashboard opens at once
  await expect(page).toHaveURL(/\/dashboard$/);
  const after = await db.merchant.findUniqueOrThrow({ where: { id: m.id } });
  expect([after.trial, after.plan]).toEqual([false, "full"]);
  expect(after.paidUntil!.getTime()).toBeGreaterThan(Date.now() + 85 * 864e5);
  // used once only
  await page.goto("/dashboard/settings");
  await page.locator("#act-code").fill("SLH-ABCD-2345");
  await page.getByTestId("code-send").click();
  await expect(page.getByTestId("code-form").getByRole("alert")).toContainText("الرمز غير صحيح");
  await db.activationCode.deleteMany({ where: { codeHash: { in: [codeHash("XXXX2345"), codeHash("ABCD2345")] } } });
});

test("a paid account (even with an old plan id) has every feature: field names, referral, automatic and custom pushes, staff roles, no limits", async ({ page }) => {
  const m = await owner(page.request, "plans-all", true);
  const { card } = await stampCardWithCustomer(page.request);
  const row0 = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  const d0 = JSON.parse(row0.design);
  const r = await page.request.put(`/api/cards/${card.id}`, {
    data: { name: "بطاقة أختام", type: "stamp", design: { ...d0, labelLeft: "اسم جديد", labelRight: "آخر" }, info: { ...JSON.parse(row0.info), referral: { enabled: true, referrer: 2, newcomer: 2, trigger: "first_visit" } }, settings: JSON.parse(row0.settings), formFields: JSON.parse(row0.formFields) },
  });
  expect(r.ok()).toBeTruthy();
  expect((await r.json()).locked).toBeUndefined();
  const row = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  expect(JSON.parse(row.design).labelLeft).toBe("اسم جديد");
  expect(JSON.parse(row.info).referral?.enabled).toBe(true);
  // no lock anywhere
  for (const path of [`/dashboard/cards/${card.id}/edit?step=design`, `/dashboard/cards/${card.id}/edit?step=info`, "/dashboard/messages/auto-push", "/dashboard/messages/custom-push", "/dashboard/managers", "/dashboard/locations"]) {
    await page.goto(path);
    // the loading skeleton is a second <main> while the page streams in (strict-mode clash, round 21 server run)
    await expect(page.getByTestId("page-skeleton")).toHaveCount(0);
    await expect(page.locator("[data-testid^='plan-lock-']")).toHaveCount(0);
    expect(await page.locator("main").innerText()).not.toMatch(/ترقية الباقة|باقة النمو|باقة الأعمال|باقة البداية|قريبًا/);
  }
  // an automatic push switches on
  await page.goto("/dashboard/messages/auto-push");
  const block = page.locator("[data-testid^='preset-']").first();
  await block.getByRole("switch").first().click();
  await expect.poll(async () => db.autoPushRule.count({ where: { merchantId: m.id, enabled: true } })).toBeGreaterThan(0);
  // more scanner logins than the old Start plan allowed (1)
  for (const n of [1, 2]) await db.manager.create({ data: { merchantId: m.id, name: `موظف ${n}`, email: uniqueEmail(`mgr${n}`), phone: `050000000${n}`, passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  await page.goto("/dashboard/managers");
  await page.getByRole("button", { name: "إضافة موظف" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // round 16: the automation editor and the API-key page are gone; their old addresses land on real pages
  await page.goto("/dashboard/automations");
  await expect(page).toHaveURL(/\/dashboard\/messages\/auto-push/);
  await page.goto("/dashboard/settings/integrations");
  await expect(page).toHaveURL(/\/dashboard\/settings$/);
});

test("«اطلب حذف حسابي» records the request once; the dashboard has no «قريبًا» or language menu", async ({ page }) => {
  const m = await owner(page.request, "plans-delete");
  await page.goto("/dashboard/settings/personal");
  await expect(page.getByTestId("page-skeleton")).toHaveCount(0);
  expect(await page.locator("main").innerText()).not.toContain("قريبًا");
  await page.getByTestId("delete-account").getByText("أريد حذف حسابي").click();
  await page.getByTestId("delete-request").click();
  await expect(page.getByTestId("delete-requested")).toBeVisible();
  const s = JSON.parse((await db.merchant.findUniqueOrThrow({ where: { id: m.id } })).settings);
  expect(typeof s.deleteRequestedAt).toBe("string");
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: /اللغة/ })).toHaveCount(0);
});
