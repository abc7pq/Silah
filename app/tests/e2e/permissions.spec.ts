// Round 5: per-manager permissions (Business «صلاحيات مخصصة لكل موظف»): the manager modal, the list summary, and
// enforcement in the scanner API + UI. Throw-away owners (@silah.test) deleted afterwards.
import { test, expect, type APIRequestContext } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer, uniqueEmail } from "./scanner-helpers";
import { deniedMessage, PERMISSIONS } from "../../src/lib/permissions";
import { lockedMessage } from "../../src/config/plans";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function owner(req: APIRequestContext, tag: string) {
  const o = await signUp(req, tag);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  await db.merchant.update({ where: { id: m.id }, data: { onboarded: true } });
  return m;
}

/** A customer with a full name, a phone and an e-mail on a stamp card. */
async function customer(req: APIRequestContext) {
  const phone = `05${Math.floor(10000000 + Math.random() * 89999999)}`;
  const c = await stampCardWithCustomer(req, { phone, customer: "سارة القحطاني" });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: c.cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { email: "sara@example.com" } });
  return { ...c, code: row.code, ccId: row.id, phone };
}

test("Business: the manager modal saves four permissions and the list shows the summary", async ({ page }) => {
  const m = await owner(page.request, "perm-modal"); // trial = Business
  await page.goto("/dashboard/managers");
  await page.getByRole("button", { name: /إضافة (أول )?موظف/ }).first().click();
  const dialog = page.getByRole("dialog");
  const box = dialog.getByTestId("mgr-permissions");
  for (const p of PERMISSIONS) await expect(box.locator(`[data-perm="${p.key}"]`)).toBeChecked();
  // round 6 (S2): «إصدار» and «إشعارات» are gone (the scanner has neither feature)
  for (const gone of ["issue", "push"]) await expect(box.locator(`[data-perm="${gone}"]`)).toHaveCount(0);
  await dialog.getByLabel("الاسم الكامل *").fill("خالد العتيبي");
  const email = uniqueEmail("mgr");
  await dialog.getByLabel("البريد الإلكتروني *").fill(email);
  await dialog.getByLabel("الجوال *").fill("0551112233");
  await dialog.locator("#m-pw").fill(PASSWORD);
  await dialog.locator("#m-pw2").fill(PASSWORD);
  await box.locator('[data-perm="redeem"]').uncheck();
  await box.locator('[data-perm="customers"]').uncheck();
  await dialog.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "تمت إضافة الموظف" })).toBeVisible();
  await expect(page.getByTestId("mgr-perms-summary").first()).toHaveText("2 من 4 صلاحيات");
  const mgr = await db.manager.findUniqueOrThrow({ where: { email } });
  expect(mgr.merchantId).toBe(m.id);
  expect(JSON.parse(mgr.permissions)).toEqual(["earn", "reports"]);
  // edit: tick everything again → stored as "" (all)
  await page.getByRole("button", { name: "تعديل خالد العتيبي" }).click();
  await expect(dialog.getByTestId("mgr-permissions").locator('[data-perm="redeem"]')).not.toBeChecked();
  await dialog.getByTestId("mgr-permissions").locator('[data-perm="redeem"]').check();
  await dialog.getByTestId("mgr-permissions").locator('[data-perm="customers"]').check();
  await dialog.getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(page.getByTestId("mgr-perms-summary").first()).toHaveText("كل الصلاحيات");
  expect((await db.manager.findUniqueOrThrow({ where: { email } })).permissions).toBe("");
});

test("Start plan: permissions are shown locked and every manager keeps every permission", async ({ page }) => {
  const m = await owner(page.request, "perm-start");
  await db.merchant.update({ where: { id: m.id }, data: { plan: "start", trial: false } });
  const email = uniqueEmail("mgr");
  await db.manager.create({ data: { merchantId: m.id, name: "خالد", email, phone: "0500000000", passwordHash: await bcrypt.hash(PASSWORD, 10), permissions: JSON.stringify(["earn"]) } });
  await page.goto("/dashboard/managers");
  await expect(page.getByTestId("mgr-perms-summary").first()).toHaveText("كل الصلاحيات");
  await page.getByRole("button", { name: "تعديل خالد" }).click();
  const box = page.getByRole("dialog").getByTestId("mgr-permissions");
  await expect(box.getByTestId("plan-lock-staff_roles")).toContainText(lockedMessage("staff_roles"));
  await expect(box.locator('[data-perm="redeem"]')).toBeDisabled();
  await expect(box.locator('[data-perm="redeem"]')).toBeChecked();
  // the scanner ignores the stored list on this plan: name search works for the manager
  const c = await customer(page.request);
  expect((await page.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  const l = await (await page.request.post("/api/scanner/lookup", { data: { q: "سارة" } })).json();
  expect(l.cards.map((x: { id: string }) => x.id)).toContain(c.ccId);
  expect(l.cards[0].phone).not.toContain("•");
});

test("Business: a manager with «earn» only — scanner API enforcement", async ({ page }) => {
  const m = await owner(page.request, "perm-api");
  const c = await customer(page.request);
  const email = uniqueEmail("mgr");
  const mgr = await db.manager.create({ data: { merchantId: m.id, name: "خالد", email, phone: "0500000000", passwordHash: await bcrypt.hash(PASSWORD, 10), permissions: JSON.stringify(["earn"]) } });
  expect((await page.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  const req = page.request;

  // lookup without «customers»: no search by name / phone, by serial the card comes back masked
  const byName = await (await req.post("/api/scanner/lookup", { data: { q: "سارة" } })).json();
  expect(byName.cards).toHaveLength(0);
  expect(byName.error).toContain(deniedMessage("customers"));
  const byPhone = await (await req.post("/api/scanner/lookup", { data: { q: c.phone } })).json();
  expect(byPhone.cards).toHaveLength(0);
  const byCode = await (await req.post("/api/scanner/lookup", { data: { q: c.code, scan: true } })).json();
  expect(byCode.cards).toHaveLength(1);
  const card = byCode.cards[0];
  expect(card.customer).toBe("سارة");
  expect(card.phone).toMatch(/^05•+\d\d$/);
  expect(card.phone.slice(-2)).toBe(c.phone.slice(-2));
  expect(card.email).toBe("");
  expect(card.masked).toBe(true);

  // earn: allowed (card comes back masked); redeem: refused with the Arabic message
  const deviceId = "permtest01";
  const add = await req.post("/api/scanner/action", { data: { id: c.ccId, action: "add", qty: 1, requestId: `${deviceId}_a1` } });
  expect(add.ok()).toBeTruthy();
  const addJ = await add.json();
  expect(addJ.ok).toBe(true);
  expect(addJ.card.customer).toBe("سارة");
  const red = await req.post("/api/scanner/action", { data: { id: c.ccId, action: "redeem", requestId: `${deviceId}_r1` } });
  expect(red.status()).toBe(403);
  expect((await red.json()).error).toBe(deniedMessage("redeem"));

  // recent: first name only, permissions included
  const rec = await (await req.post("/api/scanner/recent", { data: { deviceId } })).json();
  expect(rec.perms).toEqual(["earn"]);
  expect(rec.items[0].customer).toBe("سارة");
  expect(rec.items[0].undoUntil).toBeTruthy();

  // undo counts as the original action's permission: without «earn» the stamp cannot be undone
  await db.manager.update({ where: { id: mgr.id }, data: { permissions: JSON.stringify(["customers"]) } });
  const rv = await req.post("/api/scanner/reverse", { data: { txId: addJ.txId, deviceId } });
  expect(rv.status()).toBe(403);
  expect((await rv.json()).error).toBe(deniedMessage("earn"));
  // with «customers» the full details and name search come back
  const full = await (await req.post("/api/scanner/lookup", { data: { q: "سارة القحطاني" } })).json();
  expect(full.cards[0].customer).toBe("سارة القحطاني");
  expect(full.cards[0].email).toBe("sara@example.com");
  // and with «earn» again the undo goes through
  await db.manager.update({ where: { id: mgr.id }, data: { permissions: JSON.stringify(["earn"]) } });
  const rv2 = await (await req.post("/api/scanner/reverse", { data: { txId: addJ.txId, deviceId } })).json();
  expect(rv2.ok).toBe(true);
});

test("Business: scanner UI hides «صرف», customer details and today's summary for a limited manager; the owner sees everything", async ({ page }) => {
  const m = await owner(page.request, "perm-ui");
  const c = await customer(page.request);
  // a reward is available, so the owner sees the «صرف» tab with a badge
  await db.customerCard.update({ where: { id: c.ccId }, data: { rewardsAvailable: 1 } });

  // owner (dashboard session falls back to the scanner owner): everything
  await page.goto("/scanner");
  await expect(page.getByTestId("today-summary")).toBeVisible();
  await page.getByRole("button", { name: "البحث عن عميل" }).click();
  await page.getByRole("searchbox", { name: "بحث" }).fill("سارة");
  await expect(page.getByTestId("search-result").first()).toBeVisible();
  await page.getByTestId("search-result").first().click();
  await expect(page.getByTestId("card-customer")).toHaveText("سارة القحطاني");
  await expect(page.getByRole("tab", { name: /صرف/ })).toBeVisible();
  await expect(page.getByTestId("customer-masked")).toHaveCount(0);

  // manager with «earn» only
  const email = uniqueEmail("mgr");
  await db.manager.create({ data: { merchantId: m.id, name: "خالد", email, phone: "0500000000", passwordHash: await bcrypt.hash(PASSWORD, 10), permissions: JSON.stringify(["earn"]) } });
  expect((await page.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  await page.goto("/scanner");
  await expect(page.getByTestId("scanner-user")).toHaveText("خالد");
  await expect(page.getByTestId("today-summary")).toHaveCount(0);
  await page.getByRole("button", { name: "البحث عن عميل" }).click();
  await expect(page.getByTestId("search-hint")).toContainText("بالرقم التسلسلي فقط");
  await page.getByRole("searchbox", { name: "بحث" }).fill("سارة");
  await page.getByRole("button", { name: "بحث", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "البحث عن عميل" })).toContainText(deniedMessage("customers"));
  await page.getByRole("searchbox", { name: "بحث" }).fill(c.code);
  await page.getByRole("button", { name: "بحث", exact: true }).click();
  await expect(page.getByTestId("card-customer")).toHaveText("سارة");
  await expect(page.getByRole("tab")).toHaveCount(0);
  // round 6 (S8): no «صرف» tab, so no standing «no permission for redeem» notice above «أضف ختمًا» either
  await expect(page.getByTestId("redeem-denied")).toHaveCount(0);
  await expect(page.getByTestId("customer-masked")).toHaveText(deniedMessage("customers"));
  await expect(page.getByTestId("action-submit")).toBeEnabled();
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("result").or(page.getByTestId("toast"))).toBeVisible();
  // the scanner refreshes its counters after an operation (router.refresh); let it finish before navigating away
  await page.waitForLoadState("networkidle");

  // manager with «redeem» only: no «إضافة» tab, the screen opens on «صرف»
  await db.manager.update({ where: { email }, data: { permissions: JSON.stringify(["redeem"]) } });
  await page.goto("/scanner");
  await page.getByRole("button", { name: "البحث عن عميل" }).click();
  await page.getByRole("searchbox", { name: "بحث" }).fill(c.code);
  await page.getByRole("button", { name: "بحث", exact: true }).click();
  await expect(page.getByTestId("card-customer")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByTestId("action-submit")).toContainText("صرف");
});
