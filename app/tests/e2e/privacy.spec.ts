// PDPL: consent records, per-customer export and delete, marketing opt-out by the customer, privacy pages.
// Throw-away owners (@silah.test) only; everything they create is deleted with them.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";
import { POLICY_VERSION } from "../../src/lib/policyVersion";

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

/** Owner (onboarded) + stamp card + one customer who joined through the join API with the given consents. */
async function setup(req: APIRequestContext, opts: { marketing?: boolean } = {}) {
  const o = await signUp(req, "pdpl");
  const m = await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const card = (await (await req.post("/api/cards", { data: { name: "بطاقة القهوة", type: "stamp", design: { stampCount: 5 } } })).json()) as { id: string; slug: string };
  const local = `05${Math.floor(10000000 + Math.random() * 89999999)}`;
  const r = await req.post(`/api/issue/${card.slug}`, { data: { phone: local, dial: "+966", privacy: true, marketing: !!opts.marketing, utm: { source: "instagram" } } });
  const issued = (await r.json()) as { id: string; serial: string };
  expect(issued.id, JSON.stringify(issued)).toBeTruthy();
  const cc = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  const cu = await db.customer.update({ where: { id: cc.customerId }, data: { name: "سارة القحطاني", email: `sara-${Date.now()}@example.com` } });
  await db.feedback.create({ data: { merchantId: m.id, customerId: cu.id, rating: 4, comment: "جميل", cardName: "بطاقة القهوة" } });
  await db.outboxLog.create({ data: { merchantId: m.id, channel: "sms", to: cu.phone, body: "رسالة اختبار", source: "test" } });
  return { m, card, cu, serial: issued.serial, local };
}

test("join writes consent rows (privacy, terms, marketing) shown on the profile", async ({ page }) => {
  const { m, cu } = await setup(page.request, { marketing: true });
  const rows = await db.consentRecord.findMany({ where: { customerId: cu.id }, orderBy: { kind: "asc" } });
  expect(rows.map((r) => [r.kind, r.granted, r.source, r.version])).toEqual([
    ["marketing", true, "join_form", POLICY_VERSION],
    ["privacy", true, "join_form", POLICY_VERSION],
    ["terms", true, "join_form", POLICY_VERSION],
  ]);
  expect(rows.every((r) => r.merchantId === m.id)).toBeTruthy();
  await page.goto(`/dashboard/customers/${cu.id}?tab=privacy`);
  const table = page.getByTestId("consents-table");
  await expect(table).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table).toContainText("سياسة الخصوصية");
  await expect(table).toContainText("الرسائل التسويقية");
  await expect(table).toContainText("نموذج الانضمام");
  await expect(table.locator("tbody tr").first().locator("td").nth(3)).toHaveText(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
});

test("2026-12-20: the offers are part of the join (no separate box): marketing is on and recorded as granted whatever the body says", async ({ page }) => {
  const { cu } = await setup(page.request, { marketing: false });
  expect(cu.marketing).toBe(true);
  const mk = await db.consentRecord.findMany({ where: { customerId: cu.id, kind: "marketing" } });
  expect(mk.map((r) => [r.granted, r.source])).toEqual([[true, "join_form"]]);
});

test("a customer without consent rows shows the empty note", async ({ page }) => {
  const { m } = await setup(page.request);
  const old = await db.customer.create({ data: { merchantId: m.id, name: "عميل قديم", phone: `+9665${Math.floor(10000000 + Math.random() * 89999999)}` } });
  await page.goto(`/dashboard/customers/${old.id}?tab=privacy`);
  await expect(page.getByTestId("consents-empty")).toHaveText("لا توجد سجلات موافقة محفوظة (انضم قبل تفعيل السجل).");
});

test("export downloads everything about the customer as JSON and CSV", async ({ page }) => {
  const { cu, serial } = await setup(page.request, { marketing: true });
  const r = await page.request.get(`/dashboard/customers/${cu.id}/export`);
  expect(r.status()).toBe(200);
  const cd = r.headers()["content-disposition"];
  expect(cd).toContain("attachment;");
  expect(decodeURIComponent(cd.split("filename*=UTF-8''")[1])).toMatch(/^بيانات-العميل-سارة-القحطاني-\d{4}-\d{2}-\d{2}\.json$/);
  const j = await r.json();
  expect(j.customer).toMatchObject({ name: "سارة القحطاني", phone: cu.phone, email: cu.email, marketingOptIn: true });
  expect(j.customer.source.utmSource).toBe("instagram");
  expect(j.cards).toHaveLength(1);
  expect(j.cards[0].serial).toBe(serial);
  expect(j.cards[0].transactions.length).toBeGreaterThanOrEqual(1);
  expect(j.feedback).toEqual([expect.objectContaining({ rating: 4, comment: "جميل" })]);
  expect(j.consents).toHaveLength(3);
  expect(j.messages.sent.some((x: { to: string }) => x.to === cu.phone)).toBeTruthy();
  expect(JSON.stringify(j)).not.toContain("walletToken");
  // CSV: UTF-8 with BOM, one value per row
  const csv = await page.request.get(`/dashboard/customers/${cu.id}/export?format=csv`);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const text = (await csv.body()).toString("utf8");
  expect(text.charCodeAt(0)).toBe(0xfeff);
  expect(text).toContain(cu.phone);
  expect(text).toContain("سارة القحطاني");
  // only the signed-in merchant's customers
  const other = await page.context().browser()!.newContext({ baseURL: test.info().project.use.baseURL });
  await signUp(other.request, "pdpl-other");
  expect((await other.request.get(`/dashboard/customers/${cu.id}/export`)).status()).toBe(404);
  await other.close();
});

test("delete asks for «حذف» or the phone, then removes the customer and everything linked", async ({ page }) => {
  const { m, cu, local } = await setup(page.request, { marketing: true });
  const ccIds = (await db.customerCard.findMany({ where: { customerId: cu.id } })).map((x) => x.id);
  await page.goto(`/dashboard/customers/${cu.id}?tab=privacy`);
  await page.getByTestId("delete-customer").click();
  const dialog = page.getByRole("dialog", { name: "حذف بيانات العميل" });
  await expect(dialog).toContainText("لا يمكن التراجع عن الحذف");
  await expect(dialog.getByTestId("delete-items")).toContainText("بطاقة واحدة");
  await expect(dialog.getByTestId("delete-items")).toContainText("سجل الموافقات");
  const go = dialog.getByRole("button", { name: "حذف نهائيًا" });
  await expect(go).toBeDisabled();
  await dialog.getByTestId("delete-confirm").fill("0500000000");
  await go.click();
  await expect(dialog.getByRole("alert")).toHaveText("اكتب «حذف» أو رقم جوال العميل للتأكيد");
  expect(await db.customer.count({ where: { id: cu.id } })).toBe(1);
  await dialog.getByTestId("delete-confirm").fill(local); // the phone as the merchant would type it
  await go.click();
  await page.waitForURL(/\/dashboard\/customers$/);
  expect(await db.customer.count({ where: { id: cu.id } })).toBe(0);
  expect(await db.customerCard.count({ where: { customerId: cu.id } })).toBe(0);
  expect(await db.transaction.count({ where: { customerCardId: { in: ccIds } } })).toBe(0);
  expect(await db.feedback.count({ where: { customerId: cu.id } })).toBe(0);
  expect(await db.consentRecord.count({ where: { customerId: cu.id } })).toBe(0);
  expect(await db.outboxLog.count({ where: { merchantId: m.id, to: cu.phone } })).toBe(0);
});

test("the customer turns marketing off on the card details page (consent withdrawn)", async ({ page }) => {
  const { cu, serial } = await setup(page.request, { marketing: true });
  await page.goto(`/app/${serial}/details`);
  const sw = page.getByTestId("marketing-toggle");
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("تم إيقاف الرسائل التسويقية")).toBeVisible();
  expect((await db.customer.findUniqueOrThrow({ where: { id: cu.id } })).marketing).toBe(false);
  const last = await db.consentRecord.findFirst({ where: { customerId: cu.id, kind: "marketing" }, orderBy: { createdAt: "desc" } });
  expect(last).toMatchObject({ granted: false, source: "card_details", version: POLICY_VERSION });
});

test("the merchant changing marketing on the profile writes a consent row", async ({ page }) => {
  const { cu } = await setup(page.request, { marketing: false });
  // the join turns the offers on (2026-12-20); start from off so the merchant's tick is a change
  await db.customer.update({ where: { id: cu.id }, data: { marketing: false } });
  await page.goto(`/dashboard/customers/${cu.id}?tab=info`);
  await page.getByTestId("info-form").locator('input[name="marketing"]').check();
  await page.getByTestId("info-form").getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText("تم حفظ بيانات العميل")).toBeVisible();
  const last = await db.consentRecord.findFirst({ where: { customerId: cu.id, kind: "marketing" }, orderBy: { createdAt: "desc" } });
  expect(last).toMatchObject({ granted: true, source: "dashboard" });
});

test("privacy pages explain the data, roles and rights", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("سياسة الخصوصية");
  for (const h of ["من المسؤول عن بياناتك", "البيانات التي نحفظها عن العميل", "لماذا نحفظها", "مدة الاحتفاظ", "حقوقك", "التواصل"])
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  await expect(page.getByText("«جهة التحكم»", { exact: false }).first()).toBeVisible();
  await page.goto("/data-protection");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("حماية البيانات وحقوقك");
  for (const h of ["حقوقك", "كيف تمارس حقوقك", "أمن البيانات"]) await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  // no horizontal scroll on a phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
});
