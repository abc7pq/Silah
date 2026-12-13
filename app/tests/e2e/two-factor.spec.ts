// Round 19: two-step sign-in with an authenticator app (the SMS option needs Twilio, which test servers never have, so
// it is hidden there: checked below). Throw-away owners (@silah.test) only.
import { test, expect } from "@playwright/test";
import { totp } from "../../src/lib/totp";
import { db, deleteCreated, PASSWORD, signUp } from "./scanner-helpers";

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test("authenticator 2FA: setup, code step, backup code once, remembered device, scanner owner login refused, admin-free turn off", async ({ page, browser, baseURL }) => {
  const o = await signUp(page.request, "twofa");
  // past the first-run onboarding window (it covers the dashboard of a brand-new account)
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  // settings: no SMS option without Twilio, the authenticator option is there
  await page.goto("/dashboard/settings/personal");
  const sec = page.getByTestId("security-section");
  await expect(sec).toContainText("غير مفعّل");
  await expect(sec.getByRole("button", { name: "تفعيل برسالة نصية" })).toHaveCount(0);
  await sec.getByRole("button", { name: "تفعيل بتطبيق المصادقة" }).click();
  const secret = ((await page.getByTestId("totp-secret").textContent()) ?? "").replace(/\s/g, "");
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  // a wrong code and a wrong password are refused
  await sec.locator("#sec-code").fill("000000");
  await sec.locator("#sec-pw").fill(PASSWORD);
  await sec.getByRole("button", { name: "تفعيل", exact: true }).click();
  await expect(sec.getByRole("alert")).toContainText("الرمز غير صحيح");
  await sec.locator("#sec-code").fill(totp(secret));
  await sec.locator("#sec-pw").fill("wrong-password");
  await sec.getByRole("button", { name: "تفعيل", exact: true }).click();
  await expect(sec.getByRole("alert")).toContainText("كلمة المرور غير صحيحة");
  await sec.locator("#sec-pw").fill(PASSWORD);
  await sec.getByRole("button", { name: "تفعيل", exact: true }).click();
  const list = page.getByTestId("backup-codes").locator("li");
  await expect(list).toHaveCount(10);
  const codes = await list.allTextContents();
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  expect(m.twoFactor).toBe("totp");
  expect(m.totpSecret.startsWith("v1.")).toBeTruthy(); // sealed, never the plain secret
  expect(m.totpSecret).not.toContain(secret);
  expect(m.backupCodes).not.toContain(codes[0]);

  // a new browser: the password alone opens nothing; the code step does (UI)
  const ctx = await browser.newContext({ baseURL });
  const p2 = await ctx.newPage();
  await p2.goto("/login");
  await p2.fill("#au-email", o.email);
  await p2.fill("#au-password", PASSWORD);
  await p2.locator("form button.btn-am").click();
  await expect(p2.getByTestId("two-factor-step")).toBeVisible();
  expect((await p2.request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(307);
  await p2.fill("#tf-code", "123456");
  await p2.getByRole("button", { name: "تأكيد الدخول" }).click();
  await expect(p2.getByTestId("two-factor-step").getByRole("alert")).toContainText("الرمز غير صحيح");
  // a backup code works once
  await p2.getByRole("button", { name: "استخدم رمزًا احتياطيًا" }).click();
  await p2.fill("#tf-code", codes[0].toLowerCase());
  await p2.getByLabel("تذكّر هذا الجهاز 30 يومًا").uncheck();
  await p2.getByRole("button", { name: "تأكيد الدخول" }).click();
  await p2.waitForURL(/\/dashboard\/settings\/personal\?backupLeft=9/);
  await ctx.close();

  // the same backup code is refused in another browser (API)
  const c3 = await browser.newContext({ baseURL });
  const r3 = c3.request;
  const s1 = await (await r3.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).json();
  expect(s1.twoFactor).toBe("totp");
  expect((await r3.post("/api/auth/login/2fa", { data: { code: codes[0] } })).status()).toBe(401);
  // an authenticator code (the next step: the setup used the current one) with «remember this device»
  const ok = await r3.post("/api/auth/login/2fa", { data: { code: totp(secret, Date.now() + 30e3), remember: true } });
  expect(ok.ok(), await ok.text()).toBeTruthy();
  // remembered: the next sign-in on this browser skips the code step
  const s2 = await (await r3.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).json();
  expect(s2.ok).toBe(true);
  expect(s2.twoFactor).toBeUndefined();
  await c3.close();

  // the scanner never opens for the owner on a password alone
  const c4 = await browser.newContext({ baseURL });
  const sc = await c4.request.post("/api/scanner/login", { data: { email: o.email, password: PASSWORD } });
  expect(sc.status()).toBe(403);
  expect((await sc.json()).twoFactor).toBe(true);
  // a challenge without a code step expires with the account change below
  await c4.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } });

  // turning it off needs the password, ends other sessions, and the old challenge stops working
  await page.goto("/dashboard/settings/personal");
  await sec.getByRole("button", { name: "إيقاف التحقق بخطوتين" }).click();
  await sec.locator("#sec-pw").fill(PASSWORD);
  await sec.getByRole("button", { name: "إيقاف", exact: true }).click();
  await expect(sec.getByRole("status")).toContainText("تم إيقاف التحقق بخطوتين");
  const after = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  expect([after.twoFactor, after.totpSecret, after.backupCodes]).toEqual(["", "", "[]"]);
  const stale = await c4.request.post("/api/auth/login/2fa", { data: { code: totp(secret, Date.now() + 60e3) } });
  expect(stale.status()).toBe(401);
  expect((await stale.json()).restart).toBe(true);
  expect((await (await c4.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).json()).ok).toBe(true);
  await c4.close();
});

test("without Twilio the phone cannot be confirmed by SMS and nothing pretends to send", async ({ page }) => {
  await signUp(page.request, "twofa-sms");
  expect((await page.request.post("/api/account/phone-send")).status()).toBe(503);
  expect((await page.request.post("/api/account/sms-enable", { data: { password: PASSWORD } })).status()).toBe(400);
  // a cross-site POST is refused like every /api route
  expect((await page.request.post("/api/account/totp-start", { headers: { origin: "https://evil.example" } })).status()).toBe(403);
});
