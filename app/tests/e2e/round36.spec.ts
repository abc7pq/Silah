// Round 36 (review 2026-12-19B, scanner + kiosk), on the :3101 test server. Throw-away owners (@silah.test) deleted afterwards.
//   M13  the kiosk accepts the scan code printed under the barcode (typed in any case, with dashes) and the legacy serial
//   L23  a blocked card speaks to the customer («يُرجى مراجعة الموظف»), never with dashboard instructions
//   M14  «ابدأ وضع الكشك» marks the device active only after the server said yes; a reload trusts the server session only
//   L21  wrong owner passwords at the kiosk exit lock the kiosk exit, not the owner's /login from the same address
//   L25  a queued (offline) operation dated before the card's latest row is recorded right after it, so «تراجع» still works
//   L20  continuous scan: the same raw code read again right after the confirmation is ignored for the cooldown
import { test, expect, type Page } from "@playwright/test";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

/** Owner (onboarded) with an ACTIVE stamp card (10 stamps) and one customer «سارة القحطاني»; returns the row's codes. */
async function setup(page: Page, tag: string) {
  const o = await signUp(page.request, tag);
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  await db.merchant.update({ where: { id: m.id }, data: { onboarded: true } });
  const c = await stampCardWithCustomer(page.request, { customer: "سارة القحطاني", stampCount: 10 });
  expect((await page.request.post(`/api/cards/${c.card.id}/status`, { data: { status: "active" } })).ok()).toBeTruthy();
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: c.cc.id } });
  expect(row.scanCode, "a card issued since round 17C carries a scan code").toMatch(/^[A-Z2-9]{12}$/);
  expect((await page.request.post("/api/scanner/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();
  return { owner: o, m, card: c.card, ccId: row.id, serial: row.code, scanCode: row.scanCode as string };
}

async function openKiosk(page: Page) {
  await page.goto("/scanner");
  await page.getByRole("button", { name: "القائمة" }).click();
  await page.getByRole("button", { name: "وضع الكشك" }).click();
}
async function typeCode(page: Page, text: string) {
  await page.getByRole("textbox", { name: "رقم البطاقة" }).fill(text);
  await page.getByRole("button", { name: "تأكيد" }).click();
}
const rid = (dev: string, k: string) => `${dev}_${k}${Date.now().toString(36)}`;

test("M13 + L23: the kiosk takes the scan code under the barcode (any case, dashes) and the legacy serial; a blocked card speaks to the customer", async ({ page }) => {
  const s = await setup(page, "r36-kiosk");
  await openKiosk(page);
  // no repeat-scan delay: this test looks the same card up several times in a row (the delay is a kiosk feature, tested in scanner-r6)
  await page.getByLabel("المهلة بين مسحين لنفس البطاقة").fill("0");
  await page.getByRole("button", { name: "ابدأ وضع الكشك" }).click();
  await expect(page.getByTestId("kiosk")).toBeVisible();
  const box = page.getByRole("textbox", { name: "رقم البطاقة" });
  await expect(box).not.toHaveAttribute("inputmode", "numeric");
  await expect(box).toHaveAttribute("placeholder", "أو أدخل رقم بطاقتك");

  // the scan code as printed («ABCD-EFGH-JK23»), typed in lower case with a space
  const printed = `${s.scanCode.slice(0, 4)}-${s.scanCode.slice(4, 8)} ${s.scanCode.slice(8)}`.toLowerCase();
  await typeCode(page, printed);
  const card = page.getByTestId("kiosk-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("أهلا سارة");
  await card.getByTestId("kiosk-card-close").click();
  await expect(card).toHaveCount(0);

  // the legacy serial still works
  await typeCode(page, s.serial);
  await expect(card).toBeVisible();
  await card.getByTestId("kiosk-card-close").click();
  await expect(card).toHaveCount(0);

  // a name, a phone and a partial code: the new wording, and nothing is searched
  for (const t of ["سارة", "0551234567", s.scanCode.slice(0, 8)]) {
    await typeCode(page, t);
    const alert = page.getByRole("alert").filter({ hasText: "أدخل رقم البطاقة كاملا" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("12 خانة");
    await expect(alert).toContainText("أسفل الباركود");
    await alert.click();
    await expect(alert).toHaveCount(0);
  }

  // L23: the owner pauses the program → the customer reads their own sentence, not the cashier's hint
  // the kiosk tablet itself may not pause programs (round 41, AUTHZ-2: a kiosk session is not the owner), and the
  // owner pauses from the dashboard on another device: proved here by the refusal, then the pause written as the owner's
  expect((await page.request.post(`/api/cards/${s.card.id}/status`, { data: { status: "paused" } })).status()).toBe(404);
  await db.card.update({ where: { id: s.card.id }, data: { status: "paused" } });
  await typeCode(page, s.scanCode);
  const blocked = page.getByRole("alert").filter({ hasText: "البرنامج موقوف مؤقتًا" });
  await expect(blocked).toBeVisible();
  await expect(blocked).toContainText("يُرجى مراجعة الموظف");
  await expect(blocked).not.toContainText("لوحة التحكم");
  await expect(blocked).not.toContainText("أوقف المالك");
  await blocked.click();
  // back on, as the owner (the kiosk session may not; round 41, AUTHZ-2)
  await db.card.update({ where: { id: s.card.id }, data: { status: "active" } });
  // a typed 12-digit number that is no card (a phone with 966): the server's refusal speaks of the barcode, not of a «رقم تسلسلي»
  await typeCode(page, "966551234567");
  const phone = page.getByRole("alert").filter({ hasText: "الباركود" });
  await expect(phone).toBeVisible();
  await expect(phone).not.toContainText("التسلسلي");
  await phone.click();
  // back to a normal scanner session for the next tests of this owner (the kiosk is a server-side session)
  expect((await page.request.post("/api/scanner/verify", { data: { password: PASSWORD } })).ok()).toBeTruthy();
  await page.evaluate(() => localStorage.removeItem("silah.scanner.kiosk"));
});

test("M14: a failed kiosk start leaves no local flag; a reload opens the kiosk only when the server session is a kiosk", async ({ page }) => {
  await setup(page, "r36-start");
  // the server refuses (network / 5xx): the setup screen stays, nothing is written
  await page.route("**/api/scanner/kiosk", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "تعطّل مؤقت" }) }));
  await openKiosk(page);
  await page.getByRole("button", { name: "ابدأ وضع الكشك" }).click();
  await expect(page.getByTestId("toast")).toContainText("تعطّل مؤقت");
  await expect(page.getByTestId("kiosk")).toHaveCount(0);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("silah.scanner.kiosk"))) ?? "{}").active).not.toBe(true);
  await Promise.all([page.waitForResponse("**/api/scanner/recent"), page.reload()]);
  await expect(page.getByRole("button", { name: "القائمة" })).toBeVisible();
  await expect(page.getByTestId("kiosk")).toHaveCount(0);
  await page.unroute("**/api/scanner/kiosk");

  // a stale «active» planted in local storage (an old session, a failed start before this round) opens nothing
  await page.evaluate(() => localStorage.setItem("silah.scanner.kiosk", JSON.stringify({ delay: 10, auto: {}, active: true })));
  // the mount effect (which rewrites the flag from the server session) also loads the recent list: wait for it, then look
  await Promise.all([page.waitForResponse("**/api/scanner/recent"), page.reload()]);
  await expect(page.getByRole("button", { name: "القائمة" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("silah.scanner.kiosk") ?? "{}").active)).toBe(false);
  await expect(page.getByTestId("kiosk")).toHaveCount(0);

  // the real start: the server session becomes a kiosk, the flag follows, and a reload keeps the kiosk
  await openKiosk(page);
  await page.getByRole("button", { name: "ابدأ وضع الكشك" }).click();
  await expect(page.getByTestId("kiosk")).toBeVisible();
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("silah.scanner.kiosk"))) ?? "{}").active).toBe(true);
  await page.reload();
  await expect(page.getByTestId("kiosk")).toBeVisible();
  expect((await page.request.post("/api/scanner/verify", { data: { password: PASSWORD } })).ok()).toBeTruthy();
  await page.evaluate(() => localStorage.removeItem("silah.scanner.kiosk"));
});

test("L21: five wrong owner passwords at the kiosk exit lock the kiosk exit, not the owner's sign-in from the same address", async ({ page }) => {
  const s = await setup(page, "r36-exit");
  const ip = { "x-forwarded-for": "203.0.113.77" };
  expect((await page.request.post("/api/scanner/kiosk")).ok()).toBeTruthy();
  for (let i = 0; i < 5; i++) {
    const r = await page.request.post("/api/scanner/verify", { data: { password: `wrong-${i}` }, headers: ip });
    expect([200, 429]).toContain(r.status());
  }
  // the 6th try from the tablet is locked, with the kiosk's own sentence
  const locked = await page.request.post("/api/scanner/verify", { data: { password: PASSWORD }, headers: ip });
  expect(locked.status()).toBe(429);
  expect(((await locked.json()) as { error: string }).error).toContain("الخروج من الكشك");
  // the owner signs in at /login from the SAME address with the right password: not locked (a fresh context, no scanner cookie)
  const ctx = await page.context().browser()!.newContext();
  const login = await ctx.request.post("/api/auth/login", { data: { email: s.owner.email, password: PASSWORD }, headers: ip });
  expect(login.status(), await login.text()).toBe(200);
  await ctx.close();
  // and the kiosk session is still a kiosk (the lock did not open the exit)
  const act = await page.request.post("/api/scanner/action", { data: { id: s.ccId, action: "redeem", qty: 1, requestId: rid("e2e36exitdev", "r") } });
  expect(act.status()).toBe(403);
});

test("L25: a queued operation dated before the card's latest row is recorded right after it, and «تراجع» still works", async ({ page }) => {
  const s = await setup(page, "r36-queue");
  const dev = "e2e36queuedev";
  // the first stamp, now
  const a = await page.request.post("/api/scanner/action", { data: { id: s.ccId, action: "add", qty: 1, requestId: rid(dev, "a") } });
  expect(a.ok(), await a.text()).toBeTruthy();
  const first = await db.transaction.findFirstOrThrow({ where: { customerCardId: s.ccId, kind: "stamp" }, orderBy: { createdAt: "desc" } });
  // the second comes from the offline queue, dated 10 minutes ago
  const tenAgo = new Date(Date.now() - 10 * 60e3).toISOString();
  const b = await page.request.post("/api/scanner/action", { data: { id: s.ccId, action: "add", qty: 1, requestId: rid(dev, "b"), at: tenAgo } });
  expect(b.ok(), await b.text()).toBeTruthy();
  const bj = (await b.json()) as { at: string; txId: string };
  const second = await db.transaction.findUniqueOrThrow({ where: { id: bj.txId } });
  expect(second.createdAt.getTime()).toBeGreaterThan(first.createdAt.getTime());
  expect(second.createdAt.getTime() - first.createdAt.getTime()).toBeLessThan(60e3); // right after it, not at its own old time
  expect(new Date(bj.at).getTime()).toBe(second.createdAt.getTime());
  // the queued stamp is the card's last row, so it can be undone
  const rv = await page.request.post("/api/scanner/reverse", { data: { txId: bj.txId, deviceId: dev } });
  expect(rv.ok(), await rv.text()).toBeTruthy();
  const cc = await db.customerCard.findUniqueOrThrow({ where: { id: s.ccId } });
  expect(cc.stamps).toBe(1);
  // a queued time AFTER the latest row (the undo's own row) is kept as is (the pre-existing behaviour)
  const latest = await db.transaction.findFirstOrThrow({ where: { customerCardId: s.ccId }, orderBy: { createdAt: "desc" } });
  const soon = new Date(latest.createdAt.getTime() + 1).toISOString();
  const c = await page.request.post("/api/scanner/action", { data: { id: s.ccId, action: "add", qty: 1, requestId: rid(dev, "c"), at: soon } });
  expect(c.ok()).toBeTruthy();
  expect(((await c.json()) as { at: string }).at).toBe(soon);
});

test("L20: continuous scan ignores the same raw code read again right after the confirmation", async ({ page }) => {
  const s = await setup(page, "r36-cool");
  await page.goto("/scanner");
  await expect(async () => {
    if (!(await page.getByTestId("camera").isVisible())) await page.getByRole("button", { name: "مسح", exact: true }).click({ timeout: 2000 });
    await expect(page.getByTestId("camera")).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
  const scan = (code: string) => page.evaluate((c) => window.dispatchEvent(new CustomEvent("silah:scan", { detail: c })), code);
  // the barcode of a pass made since round 17C holds the RAW scan code (no dashes)
  await scan(s.scanCode);
  await expect(page.getByTestId("card-customer")).toContainText("سارة");
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("flash-title")).toHaveText("تمت إضافة ختم");
  await expect(page.getByTestId("flash")).toHaveCount(0, { timeout: 4000 });
  await expect(page.getByTestId("camera")).toBeVisible();
  // the card is still in front of the camera: the same raw read within the cooldown opens nothing
  await scan(s.scanCode);
  await page.waitForTimeout(1200);
  await expect(page.getByTestId("card-customer")).toHaveCount(0);
  expect(await db.transaction.count({ where: { customerCardId: s.ccId, kind: "stamp" } })).toBe(1);
  // after the cooldown (4 s) the same card scans again
  await page.waitForTimeout(3500);
  await scan(s.scanCode);
  await expect(page.getByTestId("card-customer")).toContainText("سارة");
});
