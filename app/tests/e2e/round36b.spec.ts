// Round 36b: the quick group of the external QA retest of 2026-12-20 (docs/REVIEW-2026-12-20-QA2.md §2a), on the
// :3101 test server. Throw-away owners (@silah.test) deleted afterwards.
//   SIL-06  the builder keeps the activation outcome under «تفعيل»; the card list reads the test-operation count on tap
//   SIL-07  the cards list refreshes when its tab comes back
//   SIL-01  a merchant / scanner browser never becomes «the customer's device» by opening the card page
//   SIL-03  a join from the inviter's own device credits no referrer (server-side)
//   SIL-11  the landing tour: named controls, pause, no nameless buttons, starts paused with reduced motion
//   SIL-04  per-card counts say so; SIL-12 the sample barcode says it is a preview
import { test, expect } from "@playwright/test";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;

async function owner(page: import("@playwright/test").Page, tag: string) {
  const o = await signUp(page.request, tag);
  const m = await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  return { ...o, m };
}

test("SIL-06: the builder says what happened to «تفعيل» and keeps it; the list asks about test operations with a fresh count", async ({ page }) => {
  const o = await owner(page, "r36b-act");
  const { card, cc } = await stampCardWithCustomer(page.request, { stampCount: 5 });
  // a test operation on the inactive card (the scanner, as the owner)
  expect((await page.request.post("/api/scanner/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();
  const add = await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, requestId: `e2e36b_${Date.now().toString(36)}` } });
  expect(add.ok(), await add.text()).toBeTruthy();
  // the join of an inactive card is a test row too: one stamp + one issue row
  expect(await db.transaction.count({ where: { customerCardId: cc.id, kind: "stamp", test: true } })).toBe(1);

  // the builder: «تفعيل» opens the dialog AND leaves a line under the button; «إلغاء» clears it
  await page.goto(`/dashboard/cards/${card.id}/edit`);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("activate").click();
  await expect(page.getByTestId("confirm-activate")).toBeVisible();
  await expect(page.getByTestId("activate-note")).toContainText("بانتظار تأكيدك في النافذة");
  await page.getByRole("button", { name: "إلغاء" }).click();
  await expect(page.getByTestId("confirm-activate")).toHaveCount(0);
  await expect(page.getByTestId("activate-note")).toHaveCount(0);
  // a server refusal stays under the button after the toast is gone
  await page.route("**/api/cards/*/status", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "تغيّرت حالة البطاقة من جهاز آخر، حدّث الصفحة." }) });
    return route.continue();
  });
  await page.getByTestId("activate").click();
  await expect(page.getByTestId("confirm-activate")).toBeVisible();
  await page.getByTestId("confirm-activate").click();
  await expect(page.getByTestId("activate-note")).toContainText("تغيّرت حالة البطاقة");
  // the refusal stays under the button after the dialog closes (only the wait sentence goes)
  await page.getByRole("button", { name: "إلغاء" }).click();
  await expect(page.getByTestId("confirm-activate")).toHaveCount(0);
  await expect(page.getByTestId("activate-note")).toContainText("تغيّرت حالة البطاقة");
  await page.unroute("**/api/cards/*/status");

  // the list: rendered before the second test operation exists, then asks with the count read at the tap
  await page.goto("/dashboard/cards");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("list-activate")).toBeVisible();
  const add2 = await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, requestId: `e2e36b2_${Date.now().toString(36)}` } });
  expect(add2.ok(), await add2.text()).toBeTruthy();
  await page.getByTestId("list-activate").click();
  await expect(page.getByTestId("wipe-test")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("3 عمليات"); // 2 stamps + the issue row, read at the tap
  await page.getByTestId("confirm-activate").click();
  await expect.poll(async () => (await db.card.findUniqueOrThrow({ where: { id: card.id } })).status).toBe("active");
  expect(await db.transaction.count({ where: { customerCardId: cc.id, test: true } })).toBe(0);
});

test("SIL-07: the cards list refreshes itself when the tab comes back", async ({ page }) => {
  await owner(page, "r36b-refresh");
  await stampCardWithCustomer(page.request, { stampCount: 5 });
  await page.goto("/dashboard/cards");
  await expect(page.getByText("بطاقات العملاء:")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(4100); // the island ignores a return within 4 s of mounting
  // a focus / visibility return triggers one RSC refresh of the page
  const req = page.waitForRequest((r) => r.url().includes("/dashboard/cards") && r.headers()["rsc"] === "1", { timeout: 10000 });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    window.dispatchEvent(new Event("focus"));
  });
  await req;
});

test("SIL-01 + SIL-03: a signed-in merchant opening the card page gets no device cookie and cannot «find» the card; a join from the inviter's device credits no referrer", async ({ page, browser }) => {
  await owner(page, "r36b-device");
  const { card, cc } = await stampCardWithCustomer(page.request, { stampCount: 5 });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id }, include: { customer: true } });
  // the merchant's browser (dashboard cookie) carries the device cookie of its own API join: drop it to start clean
  const ctx = page.context();
  await ctx.clearCookies({ name: "silah_cards" });
  const seen = await page.request.post(`/api/pass/${cc.serial}/seen`);
  expect(seen.ok()).toBeTruthy();
  expect((await ctx.cookies()).some((c) => c.name === "silah_cards")).toBe(false);
  // so a re-join with the customer's number from the merchant's browser is the privacy answer, not the card
  const again = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: row.customer.phone.replace("+966", "0"), dial: "+966", privacy: true } });
  expect(again.status()).toBe(409);
  const aj = (await again.json()) as { duplicate?: boolean; serial?: string; existing?: boolean };
  expect(aj.duplicate).toBe(true);
  expect(aj.serial).toBeUndefined();
  expect(aj.existing).not.toBe(true);
  // a plain visitor opening the card page does get the device cookie
  const visitor = await browser.newContext();
  const v = await visitor.request.post(`/api/pass/${cc.serial}/seen`);
  expect(v.ok()).toBeTruthy();
  expect((await visitor.cookies()).some((c) => c.name === "silah_cards")).toBe(true);
  await visitor.close();

  // SIL-03 server-side: referrals on; the inviter's own device joins with a new number through the inviter's link
  const up = await page.request.put(`/api/cards/${card.id}`, {
    data: { name: "بطاقة أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "مشروب مجاني من اختيارك", referral: { enabled: true, referrer: 1, newcomer: 1, trigger: "issue" } } },
  });
  expect(up.ok(), await up.text()).toBeTruthy();
  const inviterDevice = await browser.newContext();
  const first = await inviterDevice.request.post(`/api/pass/${cc.serial}/seen`); // this phone holds the inviter's card
  expect(first.ok()).toBeTruthy();
  const self = await inviterDevice.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), dial: "+966", privacy: true, ref: cc.serial } });
  expect(self.ok(), await self.text()).toBeTruthy();
  const selfCc = await db.customerCard.findUniqueOrThrow({ where: { id: ((await self.json()) as { id: string }).id } });
  expect(selfCc.referredById).toBeNull();
  await inviterDevice.close();
  // a friend's phone through the same link is credited
  const friend = await browser.newContext();
  const fr = await friend.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), dial: "+966", privacy: true, ref: cc.serial } });
  expect(fr.ok(), await fr.text()).toBeTruthy();
  const frCc = await db.customerCard.findUniqueOrThrow({ where: { id: ((await fr.json()) as { id: string }).id } });
  expect(frCc.referredById).toBe(cc.id);
  await friend.close();
});

test("SIL-11 + SIL-12: the landing tour has named controls and no nameless buttons, pauses, and starts paused with reduced motion; the sample barcode says it is a preview", async ({ page }) => {
  await page.goto("/");
  expect(await page.locator(".sr-only", { hasText: "باركود للمعاينة" }).count()).toBeGreaterThan(0);
  await page.getByRole("button", { name: /شاهد جولة سريعة/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("tour-controls")).toBeVisible();
  await expect(dialog.locator('[aria-hidden="true"] button')).toHaveCount(0);
  // every button in the dialog has a name
  const nameless = await dialog.locator("button").evaluateAll((els) => els.filter((b) => !(b.getAttribute("aria-label") || b.textContent?.trim())).length);
  expect(nameless).toBe(0);
  // Tab never lands on a hidden element
  for (let k = 0; k < 8; k++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest('[aria-hidden="true"]'))).toBe(false);
  }
  // pause: the step stops moving, the caption is announced
  const counter = dialog.locator("p[aria-live] span.en");
  await dialog.getByRole("button", { name: "إيقاف مؤقت" }).click();
  await expect(dialog.getByRole("button", { name: "تشغيل" })).toBeVisible();
  await expect(dialog.locator('p[aria-live="polite"]')).toHaveCount(1);
  const before = await counter.textContent();
  await page.waitForTimeout(4000);
  expect(await counter.textContent()).toBe(before);
  await dialog.getByRole("button", { name: "الخطوة التالية" }).click();
  expect(await counter.textContent()).not.toBe(before);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // reduced motion: the tour opens paused
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: /شاهد جولة سريعة/ }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "تشغيل" })).toBeVisible();
});

test("SIL-04: the dashboard's per-card hints say so; «إجمالي العملاء» explains it counts people", async ({ page }) => {
  await owner(page, "r36b-copy");
  await stampCardWithCustomer(page.request, { stampCount: 5 }); // the customers section renders only with a customer
  await page.goto("/dashboard?full=1");
  const tips = await page.locator('[role="tooltip"]').allTextContents();
  expect(tips.some((t) => t.includes("الزيارة الثانية فأكثر على البطاقة نفسها"))).toBe(true);
  expect(tips.some((t) => t.includes("من يحمل بطاقتين يُعدّ مرة واحدة"))).toBe(true);
  expect(tips.some((t) => t.includes("أول زيارة على البطاقة نفسها"))).toBe(true);
});
