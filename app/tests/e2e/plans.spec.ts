// Round 5: plan structure (Start / Grow / Business) — the plan page and the feature gates (server + UI).
// Throw-away owners (@silah.test), switched to Start / Grow through Prisma, deleted afterwards.
import { test, expect, type APIRequestContext } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer, uniqueEmail } from "./scanner-helpers";
import { FEATURE_LIST, PLACEHOLDER_NOTE, PLANS, lockedMessage, limitMessage, getPlan } from "../../src/config/plans";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function owner(req: APIRequestContext, tag: string, plan?: "start" | "grow" | "business") {
  const o = await signUp(req, tag);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  // skip the onboarding modal; leave the trial on unless a plan is given
  await db.merchant.update({ where: { id: m.id }, data: { onboarded: true, ...(plan ? { plan, trial: false } : {}) } });
  return m;
}

test("plan page: three plans, monthly / yearly prices with the placeholder note, limits and ⊕/⊖ lists, trial note", async ({ page }) => {
  await owner(page.request, "plans-page");
  await page.goto("/dashboard/settings");
  await expect(page.getByTestId("trial-note")).toBeVisible();
  // during the trial the effective plan is Business
  await expect(page.getByTestId("current-plan")).toContainText("الأعمال");
  await expect(page.getByTestId("plan-business").getByTestId("plan-current")).toHaveText("خلال التجربة");
  await expect(page.getByTestId("price-note")).toHaveCount(3);
  await expect(page.getByTestId("price-note").first()).toHaveText(PLACEHOLDER_NOTE);
  for (const p of PLANS) {
    const card = page.getByTestId(`plan-${p.id}`);
    await expect(card.getByTestId(`price-${p.id}`)).toHaveText(String(p.priceMonthly));
    // ⊕ / ⊖ in FEATURE_LIST order, matching the plan's features
    const items = card.locator("[data-feature]");
    await expect(items).toHaveCount(FEATURE_LIST.length);
    expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute("data-feature")))).toEqual(FEATURE_LIST.map((f) => f.key));
    expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute("data-included")))).toEqual(FEATURE_LIST.map((f) => (p.features.includes(f.key) ? "yes" : "no")));
  }
  await expect(page.getByTestId("plan-start").getByTestId("limit-cards")).toHaveText("بطاقة نشطة واحدة");
  await expect(page.getByTestId("plan-grow").getByTestId("limit-scanners")).toHaveText("10 حسابات للماسح");
  await expect(page.getByTestId("plan-business").getByTestId("limit-scanners")).toHaveText("50 حسابًا للماسح");
  await page.getByTestId("period-yearly").click();
  for (const p of PLANS) await expect(page.getByTestId(`price-${p.id}`)).toHaveText(String(p.priceYearly));
  // choosing a plan (no payment) records it + the billing period and ends the trial
  await page.getByTestId("choose-grow").click();
  await expect(page).toHaveURL(/saved=plan/);
  await expect(page.getByTestId("current-plan")).toHaveText("النمو");
  await expect(page.getByTestId("plan-grow").getByTestId("plan-current")).toHaveText("باقتك الحالية");
  await expect(page.getByTestId("period-yearly")).toHaveAttribute("aria-checked", "true");
});

test("Start plan: custom field names and referral are kept on save, builder shows the locks", async ({ page }) => {
  const m = await owner(page.request, "plans-start", "start");
  const { card } = await stampCardWithCustomer(page.request);
  const row0 = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  const d0 = JSON.parse(row0.design);
  const r = await page.request.put(`/api/cards/${card.id}`, {
    data: { name: "بطاقة أختام", type: "stamp", design: { ...d0, labelLeft: "اسم جديد", labelRight: "آخر" }, info: { ...JSON.parse(row0.info), referral: { enabled: true, referrer: 2, newcomer: 2, trigger: "first_visit" } }, settings: JSON.parse(row0.settings), formFields: JSON.parse(row0.formFields) },
  });
  expect(r.ok()).toBeTruthy();
  expect((await r.json()).locked).toEqual(expect.arrayContaining(["custom_fields", "referral"]));
  const row = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  expect(JSON.parse(row.design).labelLeft).toBe(d0.labelLeft);
  expect(JSON.parse(row.design).labelRight).toBe(d0.labelRight);
  expect(JSON.parse(row.info).referral?.enabled ?? false).toBe(false);

  await page.goto(`/dashboard/cards/${card.id}/edit?step=design`);
  await expect(page.getByTestId("plan-lock-custom_fields")).toContainText(lockedMessage("custom_fields"));
  await expect(page.getByTestId("field-names-locked")).toContainText(d0.labelLeft);
  await expect(page.getByTestId("plan-lock-custom_fields").getByRole("link", { name: "ترقية الباقة" })).toHaveAttribute("href", "/dashboard/settings");
  await page.goto(`/dashboard/cards/${card.id}/edit?step=info`);
  await expect(page.getByTestId("plan-lock-referral")).toBeVisible();

  // Grow unlocks both
  await db.merchant.update({ where: { id: m.id }, data: { plan: "grow" } });
  const r2 = await page.request.put(`/api/cards/${card.id}`, { data: { name: "بطاقة أختام", type: "stamp", design: { ...d0, labelLeft: "اسم جديد" }, info: JSON.parse(row.info), settings: JSON.parse(row.settings), formFields: JSON.parse(row.formFields) } });
  expect((await r2.json()).locked).toBeUndefined();
  expect(JSON.parse((await db.card.findUniqueOrThrow({ where: { id: card.id } })).design).labelLeft).toBe("اسم جديد");
});

test("Start plan: automatic pushes, custom push builder, automations and API are locked", async ({ page }) => {
  const m = await owner(page.request, "plans-auto", "start");
  await stampCardWithCustomer(page.request);
  // automations: server refuses creation; list shows the lock and a disabled create button
  const a = await page.request.post("/api/automations", { data: { name: "ترحيب" } });
  expect(a.status()).toBe(403);
  expect((await a.json()).error).toBe(lockedMessage("custom_push"));
  await page.goto("/dashboard/automations");
  await expect(page.getByTestId("plan-lock-custom_push")).toBeVisible();
  await expect(page.getByRole("button", { name: "إنشاء أتمتة" }).first()).toBeDisabled();
  // an existing automation (made during the trial) can be switched off but not edited or switched on
  const auto = await db.automation.create({ data: { merchantId: m.id, name: "قديمة", graph: JSON.stringify({ nodes: [], edges: [] }), enabled: true } });
  expect((await page.request.put(`/api/automations/${auto.id}`, { data: { name: "تعديل" } })).status()).toBe(403);
  expect((await page.request.put(`/api/automations/${auto.id}`, { data: { enabled: false } })).ok()).toBeTruthy();
  expect((await page.request.put(`/api/automations/${auto.id}`, { data: { enabled: true } })).status()).toBe(403);
  expect((await page.request.post(`/api/automations/${auto.id}/duplicate`)).status()).toBe(403);

  // the 4 automatic pushes: lock shown, switching one on is refused with the same message
  await page.goto("/dashboard/messages/auto-push");
  await expect(page.getByTestId("plan-lock-auto_push")).toContainText(lockedMessage("auto_push"));
  const block = page.locator("[data-testid^='preset-']").first();
  await block.getByRole("switch").first().click();
  await expect(block).toContainText(lockedMessage("auto_push"));
  expect(await db.autoPushRule.count({ where: { merchantId: m.id, enabled: true } })).toBe(0);

  await page.goto("/dashboard/messages/custom-push");
  await expect(page.getByTestId("plan-lock-custom_push")).toBeVisible();

  await page.goto("/dashboard/settings/integrations");
  await expect(page.getByTestId("plan-lock-api")).toContainText(lockedMessage("api"));
  await expect(page.getByRole("button", { name: "تجديد" })).toHaveCount(0);
});

test("Start plan: the scanner-login limit names the plan to upgrade to", async ({ page }) => {
  const m = await owner(page.request, "plans-limit", "start");
  await db.manager.create({ data: { merchantId: m.id, name: "موظف", email: uniqueEmail("mgr"), phone: "0500000001", passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  await page.goto("/dashboard/managers");
  await page.getByRole("button", { name: "إضافة موظف" }).click();
  await expect(page.getByRole("status").filter({ hasText: "حسابات الماسح" })).toHaveText(limitMessage("scanners", getPlan("start")));
  expect(limitMessage("scanners", getPlan("start"))).toContain("باقة النمو");
});
