// Round 6 staff items: kiosk is customer-safe (S1), «بحث عن عميل آخر» (S7), clear permission denial (S6), the staff
// report (S4: real operations, owner row, deleted managers, date range), offline scanner shell (S5), welcome toast
// never over the wallet banner (K2). Throw-away owners (@silah.test) deleted afterwards.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer, uniqueEmail } from "./scanner-helpers";

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

/** Owner (trial = Business) with an ACTIVE stamp card (10 stamps) and one customer «سارة القحطاني». */
async function setup(req: APIRequestContext, tag: string) {
  const o = await signUp(req, tag);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  await db.merchant.update({ where: { id: m.id }, data: { onboarded: true } });
  const c = await stampCardWithCustomer(req, { customer: "سارة القحطاني", stampCount: 10 });
  expect((await req.post(`/api/cards/${c.card.id}/status`, { data: { status: "active" } })).ok()).toBeTruthy();
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: c.cc.id } });
  return { owner: o, m, ...c, code: row.code, ccId: row.id };
}
const arabicDigits = (s: string) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
async function scannerLogin(page: Page, email: string) {
  expect((await page.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
}

test("S1 kiosk: card number only, masked customer screen, one stamp, no «صرف»", async ({ page }) => {
  const s = await setup(page.request, "r6-kiosk");
  await scannerLogin(page, s.owner.email);
  await page.goto("/scanner");
  await page.getByRole("button", { name: "القائمة" }).click();
  await page.getByRole("button", { name: "وضع الكشك" }).click();
  await page.getByRole("button", { name: "ابدأ وضع الكشك" }).click();
  const kiosk = page.getByTestId("kiosk");
  await expect(kiosk).toBeVisible();
  const box = page.getByRole("textbox", { name: "رقم البطاقة" });
  await expect(box).toHaveAttribute("placeholder", "أو أدخل رقم بطاقتك");
  // a name or a phone never searches customers here
  for (const t of ["سارة", s.phone]) {
    await box.fill(t);
    await page.getByRole("button", { name: "تأكيد" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "أدخل رقم البطاقة كاملا" });
    await expect(alert).toBeVisible();
    await alert.click();
  }
  // the server refuses it too (even if the client check were bypassed)
  const api = await (await page.request.post("/api/scanner/lookup", { data: { q: s.phone, kiosk: true } })).json();
  expect(api.cards).toHaveLength(0);
  // the serial typed with Arabic-Indic digits: the customer's own screen, first name only
  await box.fill(arabicDigits(s.code));
  await page.getByRole("button", { name: "تأكيد" }).click();
  const card = page.getByTestId("kiosk-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("أهلا سارة");
  await expect(card).not.toContainText("القحطاني");
  await expect(card).not.toContainText(s.phone);
  await expect(card.getByRole("tab")).toHaveCount(0);
  await expect(card).not.toContainText("صرف");
  await expect(card.locator("input")).toHaveCount(0); // no quantity, amount or comment
  await card.getByTestId("kiosk-add").click();
  await expect(page.getByTestId("kiosk-confirm")).toBeVisible();
  const txs = await db.transaction.findMany({ where: { customerCardId: s.ccId, kind: "stamp" } });
  expect(txs).toHaveLength(1);
  expect(txs[0].amount).toBe(1);
  expect(txs[0].device).toBe("kiosk");
  // a kiosk device cannot redeem through the API either
  const red = await page.request.post("/api/scanner/action", { data: { id: s.ccId, action: "redeem", qty: 1, device: "kiosk", requestId: `kioskdev1_${Date.now()}` } });
  expect(red.status()).toBe(403);
  // round 17C: the kiosk is a server-side session, so leaving out the kiosk flag changes nothing
  const red2 = await page.request.post("/api/scanner/action", { data: { id: s.ccId, action: "redeem", qty: 1, device: "scanner", requestId: `kioskdev2_${Date.now()}` } });
  expect(red2.status()).toBe(403);
  const look = await (await page.request.post("/api/scanner/lookup", { data: { q: s.phone } })).json();
  expect(look.cards).toHaveLength(0);
  // and the tablet is signed out of the dashboard
  expect((await page.request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(307);
  await page.evaluate(() => localStorage.removeItem("silah.scanner.kiosk"));
});

test("S7: after an add found by search, «بحث عن عميل آخر» reopens the search in one tap (3 taps per customer)", async ({ page }) => {
  const s = await setup(page.request, "r6-next");
  await scannerLogin(page, s.owner.email);
  await page.goto("/scanner");
  await expect(page.getByTestId("scanner-role")).toHaveText("المالك");
  await page.getByRole("button", { name: "البحث عن عميل" }).click(); // tap 1
  await page.getByRole("searchbox", { name: "بحث" }).fill(s.phone);
  await page.getByRole("button", { name: "بحث", exact: true }).click(); // tap 2
  await page.getByTestId("action-submit").click(); // tap 3
  await expect(page.getByTestId("result")).toBeVisible();
  await expect(page.getByTestId("result-line")).toHaveText("تمت إضافة ختم");
  await page.getByTestId("search-next").click(); // the next customer starts here (tap 1 of the next round)
  await expect(page.getByRole("dialog", { name: "البحث عن عميل" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "بحث" })).toBeFocused();
});

test("S6 + S14: a phone search without «رؤية بيانات العملاء» is a clear denial, the badge says «موظف»", async ({ page }) => {
  const s = await setup(page.request, "r6-deny");
  const email = uniqueEmail("mgr");
  await db.manager.create({ data: { merchantId: s.m.id, name: "خالد", email, phone: "0500000000", passwordHash: await bcrypt.hash(PASSWORD, 10), permissions: JSON.stringify(["earn"]) } });
  await scannerLogin(page, email);
  await page.goto("/scanner");
  await expect(page.getByTestId("scanner-role")).toHaveText("موظف");
  await page.getByRole("button", { name: "البحث عن عميل" }).click();
  await page.getByRole("searchbox", { name: "بحث" }).fill(s.phone);
  await page.getByRole("button", { name: "بحث", exact: true }).click();
  await expect(page.getByTestId("search-denied")).toBeVisible();
  await expect(page.getByTestId("search-denied")).not.toContainText("لم يتم العثور");
});

test("S4: staff report = real operations, owner row, deleted manager by name, date range", async ({ page, playwright }) => {
  const s = await setup(page.request, "r6-report");
  const email = uniqueEmail("mgr");
  const mgr = await db.manager.create({ data: { merchantId: s.m.id, name: "منيرة المؤقتة", email, phone: "0500000001", passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  const staff = await playwright.request.newContext({ baseURL: page.url() === "about:blank" ? process.env.E2E_BASE_URL || "http://localhost:3000" : new URL(page.url()).origin });
  expect((await staff.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  const dev = `r6rep${Date.now().toString(36)}`;
  const add = (ctx: APIRequestContext, rid: string) => ctx.post("/api/scanner/action", { data: { id: s.ccId, action: "add", qty: 1, device: "scanner", requestId: `${dev}_${rid}` } });
  expect((await add(staff, "a1")).ok()).toBeTruthy();
  expect((await add(staff, "a2")).ok()).toBeTruthy();
  const undoMe = await db.transaction.findFirstOrThrow({ where: { requestId: `${dev}_a2` } });
  expect((await staff.post("/api/scanner/reverse", { data: { txId: undoMe.id, deviceId: dev } })).ok()).toBeTruthy();
  await staff.dispose();
  // the owner's own operation on the scanner
  await scannerLogin(page, s.owner.email);
  expect((await add(page.request, "o1")).ok()).toBeTruthy();
  // the manager is deleted: managerId becomes null, the name snapshot stays
  await db.manager.delete({ where: { id: mgr.id } });

  await page.goto("/dashboard/managers");
  await page.getByTestId("report-open").click();
  const dlg = page.getByRole("dialog", { name: "تقرير الموظفين" });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "آخر 7 أيام" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), dlg.getByTestId("report-download").click()]);
  expect(download.suggestedFilename()).toMatch(/^silah-staff-report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString("utf8"));
  const rows = csv.replace(/^﻿/, "").split("\n").map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "")));
  const ops = rows[0].indexOf("العمليات");
  const undone = rows[0].indexOf("عمليات تم التراجع عنها");
  const owner = rows.find((r) => r[4] === "المالك")!;
  const gone = rows.find((r) => r[0] === "منيرة المؤقتة")!;
  expect(owner[ops]).toBe("1");
  expect(gone[4]).toBe("محذوف");
  expect(gone[ops]).toBe("1"); // the undone add is not an operation
  expect(gone[undone]).toBe("1");
  // a range that ends before today has none of them; a reversed range is refused
  const r1 = await page.request.get("/api/managers/report?from=2020-01-01&to=2020-01-31");
  expect(await r1.text()).not.toContain("منيرة المؤقتة");
  expect((await page.request.get("/api/managers/report?from=2026-02-01&to=2026-01-01")).status()).toBe(400);
  expect((await page.request.get("/api/managers/report?from=2026-02-31")).status()).toBe(400);
});

test("S5: the scanner opens offline after one online visit", async ({ page, context }) => {
  const s = await setup(page.request, "r6-offline");
  await scannerLogin(page, s.owner.email);
  await page.goto("/scanner");
  await expect(page.getByTestId("scanner-user")).toBeVisible();
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration("/");
          const c = await caches.open("silah-scanner-v1");
          return !!reg?.active && !!(await c.match("/scanner")) && (await c.keys()).length > 5;
        }),
      { timeout: 30000 },
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("scanner-user")).toBeVisible();
  await expect(page.getByRole("button", { name: "البحث عن عميل" })).toBeVisible();
  await context.setOffline(false);
  // signing out drops the cached shell (it holds the user's name)
  await page.goto("/scanner");
  await page.getByRole("button", { name: "القائمة" }).click();
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expect(page.locator('input[name="password"]')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => !!(await (await caches.open("silah-scanner-v1")).match("/scanner")))).toBe(false);
});

test("K2: the welcome toast sits above the wallet hand-off banner, never over it", async ({ page }) => {
  const s = await setup(page.request, "r6-toast");
  // keep the hand-off on the page (no automatic jump to the wallet file)
  await page.addInitScript((serial) => sessionStorage.setItem(`silah:wallet-handoff:apple:${serial}`, "1"), s.code);
  await page.goto(`/app/${s.code}?new=1&via=apple`);
  const handoff = page.locator("[data-wallet-handoff]");
  test.skip(!(await handoff.count()), "Apple Wallet is not configured on this server");
  const toast = page.locator('[data-first-toast="inline"]');
  await expect(toast).toContainText("تم إصدار بطاقتك");
  const t = (await toast.boundingBox())!;
  const h = (await handoff.boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(h.y + 1);
});
