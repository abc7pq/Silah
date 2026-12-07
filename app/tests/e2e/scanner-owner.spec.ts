// A1/A2: a signed-in owner opens /scanner straight to the scanner home (never the login form), with their real name,
// also when the browser still holds a stale scanner cookie or an old scanner sign-out.
import { test, expect } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, deleteCreated, expectScannerHome, expectScannerLogin, PASSWORD, signUp, uniqueEmail } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test("fresh sign-up opens the scanner home with the owner's name", async ({ page }) => {
  const o = await signUp(page.request, "fresh", "نورة الحربي");
  await page.goto("/scanner");
  await expectScannerHome(page, o.name);
  await expect(page.getByTestId("scanner-role")).toHaveText("المالك");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(o.name);
});

test("falls back to the company name when the owner has no name", async ({ page }) => {
  const o = await signUp(page.request, "noname", "نورة", "مخبز الصباح");
  await db.merchant.update({ where: { email: o.email }, data: { name: "" } });
  await page.goto("/scanner");
  await expectScannerHome(page, "مخبز الصباح");
});

test("a scanner session of ANOTHER merchant does not hijack the new owner's scanner", async ({ page }) => {
  // sign in to the scanner as ANOTHER merchant's cashier (a throw-away merchant: the suite must not depend on seed data,
  // which production does not have), then sign up a different owner on the same browser
  const a = await signUp(page.request, "otherA", "مالك آخر", "متجر آخر");
  const ma = await db.merchant.findUniqueOrThrow({ where: { email: a.email } });
  const cashier = await db.manager.create({ data: { merchantId: ma.id, name: "كاشير متجر آخر", email: uniqueEmail("cashier"), passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  const r = await page.request.post("/api/scanner/login", { data: { email: cashier.email, password: PASSWORD } });
  expect(r.ok()).toBeTruthy();
  const o = await signUp(page.request, "other");
  expect(o.email).not.toBe(a.email);
  await page.goto("/scanner");
  await expectScannerHome(page, o.name);
});

test("a scanner cookie of a deleted manager falls back to the owner", async ({ page }) => {
  const o = await signUp(page.request, "delmgr");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const mgr = await db.manager.create({ data: { merchantId: m.id, name: "مدير مؤقت", email: uniqueEmail("mgr"), passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  expect((await page.request.post("/api/scanner/login", { data: { email: mgr.email, password: PASSWORD } })).ok()).toBeTruthy();
  await page.goto("/scanner");
  await expectScannerHome(page, "مدير مؤقت");
  // manager removed (e.g. by a reseed) while the device still has the cookie
  await db.manager.delete({ where: { id: mgr.id } });
  await page.goto("/scanner");
  await expectScannerHome(page, o.name);
  // an inactive manager behaves the same
  const mgr2 = await db.manager.create({ data: { merchantId: m.id, name: "مدير موقوف", email: uniqueEmail("mgr"), passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  expect((await page.request.post("/api/scanner/login", { data: { email: mgr2.email, password: PASSWORD } })).ok()).toBeTruthy();
  await db.manager.update({ where: { id: mgr2.id }, data: { active: false } });
  await page.goto("/scanner");
  await expectScannerHome(page, o.name);
});

test("an old scanner sign-out does not survive a new sign-up or login", async ({ page }) => {
  const first = await signUp(page.request, "out1");
  await page.goto("/scanner");
  await expectScannerHome(page, first.name);
  // sign out of the scanner (hands the device to a manager): the login form shows for THIS session
  await page.getByRole("button", { name: "القائمة" }).click();
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expectScannerLogin(page);
  await page.goto("/scanner");
  await expectScannerLogin(page);
  // a new owner signs up on the same browser → straight to the scanner home
  const second = await signUp(page.request, "out2", "خالد العتيبي");
  await page.goto("/scanner");
  await expectScannerHome(page, second.name);
  // sign out again, then log in to the dashboard again → scanner home again
  await page.request.post("/api/scanner/logout", { maxRedirects: 0 });
  await page.goto("/scanner");
  await expectScannerLogin(page);
  expect((await page.request.post("/api/auth/login", { data: { email: second.email, password: PASSWORD } })).ok()).toBeTruthy();
  await page.goto("/scanner");
  await expectScannerHome(page, second.name);
});

test("the Managers page link opens the scanner home", async ({ page, context }) => {
  const o = await signUp(page.request, "mgrlink");
  // a fresh owner gets the onboarding dialog first (not what this test is about): mark it done
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  await page.goto("/dashboard/managers");
  const link = page.getByRole("link", { name: "تطبيق الماسح" }).first();
  await expect(link).toHaveAttribute("href", "/scanner");
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await tab.waitForLoadState();
  await expectScannerHome(tab, o.name);
});
