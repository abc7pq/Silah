// Round 37 (review 2026-12-19B, admin + account) on the :3101 test server. Throw-away owners (@silah.test) deleted afterwards.
//   L34  a merchant suspended on /admin issues no new card from its join links; existing holders keep theirs (decision 6)
//   L31  the admin sign-out ends a «فتح لوحة التاجر كأنك هو» session only on a genuine marker; a forged or stale one is ignored
//   L26  SMS two-step sign-in while no message can be sent: an honest sentence and the backup-code field open
// (M15 / L28 / L30 / L35 need the admin sign-in or no server at all: tests/unit/round37.test.ts.)
import { test, expect } from "@playwright/test";
import { makeBackupCodes } from "../../src/lib/twoFactorCore";
import { JOIN_LOCKED } from "../../src/lib/access";
import { SMS_DOWN_TEXT } from "../../src/lib/twoFactorText";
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

test("L34: a suspended merchant's join link issues nothing new; the returning customer and existing cards are untouched", async ({ page, browser, baseURL }) => {
  const o = await owner(page, "r37-suspend");
  const { card, phone: held, cc } = await stampCardWithCustomer(page.request);
  // open before the suspension (a second device, no cookie)
  const fresh = await browser.newContext({ baseURL });
  const first = await fresh.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), dial: "+966", privacy: true } });
  expect(first.ok(), await first.text()).toBeTruthy();

  await db.merchant.update({ where: { id: o.m.id }, data: { suspendedAt: new Date(), suspendReason: "اختبار" } });
  // the join page says so before the form, with the same sentence as a locked account
  const html = await (await fresh.request.get(`/join/${card.slug}`)).text();
  expect(html).toContain(JOIN_LOCKED.slice(0, 30));
  // a new phone from any device: 403 with that sentence, no row
  const before = await db.customerCard.count({ where: { cardId: card.id } });
  const refused = await fresh.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), dial: "+966", privacy: true } });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error).toBe(JOIN_LOCKED);
  expect(await db.customerCard.count({ where: { cardId: card.id } })).toBe(before);
  // the holder's phone typed on another device: the same sentence, and no card-link SMS row is queued for the suspended
  // merchant (a suspended merchant sends nothing, round 28)
  const foreign = await fresh.request.post(`/api/issue/${card.slug}`, { data: { phone: held, dial: "+966", privacy: true } });
  expect(foreign.status()).toBe(403);
  expect((await foreign.json()).error).toBe(JOIN_LOCKED);
  expect(await db.outboxLog.count({ where: { merchantId: o.m.id, channel: "sms", source: "card-link" } })).toBe(0);
  // the holder's own device still gets their card back (returning path), and the card itself is untouched
  const back = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: held, dial: "+966", privacy: true } });
  expect(back.ok(), await back.text()).toBeTruthy();
  const j = (await back.json()) as { existing?: boolean; serial?: string };
  expect(j.existing).toBe(true);
  expect(j.serial).toBe(cc.serial);
  expect((await page.request.get(`/app/${cc.serial}`)).status()).toBe(200);

  // reactivated on /admin: the link issues again
  await db.merchant.update({ where: { id: o.m.id }, data: { suspendedAt: null, suspendReason: "" } });
  const again = await fresh.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), dial: "+966", privacy: true } });
  expect(again.ok(), await again.text()).toBeTruthy();
  const open = await fresh.request.get(`/join/${card.slug}`);
  expect(await open.text()).not.toContain(JOIN_LOCKED.slice(0, 30));
  await fresh.close();
});

test("L31: a forged «opened from /admin» marker is ignored by the admin sign-out, and a real sign-in clears a stale marker", async ({ page, browser, baseURL }) => {
  const o = await owner(page, "r37-logout");
  // The genuine path (admin signs in, opens a merchant as them, signs out of /admin → the dashboard session ends) needs
  // the admin credentials, which no test server has: it is the owner's step in CHANGES-ROUND37 §5. What can be pinned
  // here is the guard around it: the sign-out acts only on a marker signed by the server and backed by a live admin
  // session, so a merchant's own session in a browser that merely carries a stale or forged marker survives.
  const a = await browser.newContext({ baseURL });
  const la = await a.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } });
  expect(la.ok(), await la.text()).toBeTruthy();
  expect((await a.request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(200);
  const marker = { name: "silah_admin_as", value: `${o.m.id}.${Date.now() + 3600e3}.x`, url: String(baseURL) };
  await a.addCookies([marker]);
  const out = await a.request.post("/api/admin/logout");
  expect(out.ok(), await out.text()).toBeTruthy();
  expect((await a.request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(200);
  expect((await a.cookies()).map((c) => c.name)).toContain("silah_session");
  await a.close();

  // a stale marker left by an earlier impersonation (the tab was closed without «العودة إلى الإدارة»): the merchant's own
  // sign-in removes it, so nothing later can mistake that session for an impersonation
  const b = await browser.newContext({ baseURL });
  await b.addCookies([marker]);
  expect((await b.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();
  const names = (await b.cookies()).map((c) => c.name);
  expect(names).toContain("silah_session");
  expect(names).not.toContain("silah_admin_as");
  expect((await b.request.post("/api/admin/logout")).ok()).toBeTruthy();
  expect((await b.request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(200);
  await b.close();
});

test("L26: SMS two-step sign-in with no SMS service says so and opens the backup-code field; a backup code signs in", async ({ page, browser, baseURL }) => {
  const o = await owner(page, "r37-sms");
  // the test server has no SMS provider (TWILIO_* blank): an SMS account cannot receive a code there
  const { codes, stored } = makeBackupCodes();
  await db.merchant.update({ where: { id: o.m.id }, data: { twoFactor: "sms", phone: "+966500000011", phoneVerifiedAt: new Date(), backupCodes: stored } });

  const ctx = await browser.newContext({ baseURL });
  const p2 = await ctx.newPage();
  await p2.goto("/login");
  await p2.fill("#au-email", o.email);
  await p2.fill("#au-password", PASSWORD);
  await p2.locator("form button.btn-am").click();
  const step = p2.getByTestId("two-factor-step");
  await expect(step).toBeVisible();
  await expect(step).toContainText(SMS_DOWN_TEXT);
  await expect(step).not.toContainText("أرسلنا رمزًا");
  await expect(step.getByText("الرمز الاحتياطي", { exact: true })).toBeVisible();
  await expect(step.getByRole("button", { name: "أرسل الرمز مرة أخرى" })).toHaveCount(0);
  await expect(step.getByRole("button", { name: "استخدم رمز الرسالة" })).toHaveCount(0);
  await p2.fill("#tf-code", codes[0]);
  await p2.getByLabel("تذكّر هذا الجهاز 30 يومًا").uncheck();
  await p2.getByRole("button", { name: "تأكيد الدخول" }).click();
  await p2.waitForURL(/\/dashboard\/settings\/personal\?backupLeft=9/);
  await ctx.close();
});
