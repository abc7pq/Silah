// Round 6 account security: terms at sign-up, lockout per e-mail + client, session versioning, password reset,
// security headers. Throw-away owners (@silah.test) only, deleted afterwards.
import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "crypto";
import { db, deleteCreated, PASSWORD, signUp, uniqueEmail } from "./scanner-helpers";
import { POLICY_VERSION } from "../../src/lib/policyVersion";

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test("sign-up: Arabic inline validation, Terms + privacy must be accepted and are recorded", async ({ page }) => {
  await page.goto("/signup");
  await page.locator("form button").last().click();
  await expect(page.locator("#su-name-err")).toHaveText("أدخل اسمك");
  await expect(page.locator("#au-email-err")).toHaveText("أدخل البريد الإلكتروني");
  await expect(page.locator("#su-terms-err")).toContainText("الموافقة على شروط الاستخدام");
  await expect(page.locator("#su-terms")).not.toBeChecked();
  await expect(page.locator('form a[href="/terms"]')).toBeVisible();
  await expect(page.locator('form a[href="/privacy"]')).toBeVisible();
  const email = uniqueEmail("terms");
  await page.fill("#su-name", "نورة");
  await page.fill("#su-company", "مقهى الاختبار");
  await page.fill("#au-email", email);
  await page.fill("#au-password", PASSWORD);
  await page.check("#su-terms");
  await page.locator("form button").last().click();
  await page.waitForURL(/\/dashboard/);
  const m = await db.merchant.findUniqueOrThrow({ where: { email } });
  await db.merchant.delete({ where: { id: m.id } });
  expect(m.termsAcceptedAt).not.toBeNull();
  expect(m.termsVersion).toBe(POLICY_VERSION);
  // the API refuses a sign-up without acceptance
  const r = await page.request.post("/api/auth/signup", { data: { name: "x", email: uniqueEmail("noterms"), password: PASSWORD, companyName: "x" } });
  expect(r.status()).toBe(400);
});

test("lockout is per e-mail + client: an attacker elsewhere cannot lock the owner out", async ({ playwright }) => {
  const req = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const o = await signUp(req, "lockclient");
  // per-run client addresses: the per-address counters live in the dev server's memory for 15 minutes, so fixed
  // addresses saturate (every attempt 429) when the suite runs several times against one long-lived server
  const n = 1 + (Date.now() % 250);
  const attacker = `203.0.113.${n}`, owner = `198.51.100.${n}`, burstClient = `192.0.2.${n}`;
  const login = (password: string, ip: string) => req.post("/api/auth/login", { data: { email: o.email, password }, headers: { "x-forwarded-for": ip } });
  const st: number[] = [];
  for (let i = 0; i < 5; i++) st.push((await login("wrong", attacker)).status());
  expect(st).toEqual([401, 401, 401, 401, 429]);
  expect((await login(PASSWORD, attacker)).status()).toBe(429);
  expect((await login(PASSWORD, owner)).status()).toBe(200);
  // parallel guesses from one client: never more than 5 passwords are checked
  const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => login(i === 7 ? PASSWORD : `bad-${i}`, burstClient).then((r) => r.status())));
  expect(burst.filter((s) => s !== 429).length).toBeLessThanOrEqual(5);
  await req.dispose();
});

test("a password change ends the account's other sessions", async ({ browser, baseURL }) => {
  const a = await browser.newContext({ baseURL });
  const b = await browser.newContext({ baseURL });
  const pa = await a.newPage();
  const pb = await b.newPage();
  const o = await signUp(pa.request, "sessver");
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  expect((await pb.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();
  await pa.goto("/dashboard/settings/personal");
  await pa.fill('input[name="current"]', PASSWORD);
  await pa.fill('input[name="password"]', "Changed-pass1");
  await pa.fill('input[name="password2"]', "Changed-pass1");
  await pa.getByRole("button", { name: "حفظ" }).first().click();
  await pa.waitForURL(/saved=1/);
  await pa.waitForLoadState("networkidle");
  await pb.goto("/dashboard");
  await expect(pb).toHaveURL(/\/login/);
  // the browser that changed the password keeps its (re-issued) session
  expect((await pa.request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(200);
  await a.close();
  await b.close();
});

test("password reset: generic answer, single-use hashed token, new password, old sessions end", async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL });
  const op = await other.newPage();
  const o = await signUp(op.request, "reset");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  // same answer for a registered and an unknown e-mail
  const known = await (await page.request.post("/api/auth/forgot", { data: { email: o.email } })).json();
  const unknown = await (await page.request.post("/api/auth/forgot", { data: { email: uniqueEmail("nobody") } })).json();
  expect(known.message).toBe(unknown.message);
  // round 16: the request only alerts the owner (no e-mail provider); the owner's /admin link carries a token like this
  // one (the raw value is never stored, only its hash)
  const raw = randomBytes(32).toString("base64url");
  await db.authToken.create({ data: { merchantId: m.id, kind: "reset", tokenHash: createHash("sha256").update(raw).digest("hex"), expiresAt: new Date(Date.now() + 30 * 60e3) } });
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "نسيت كلمة المرور؟" })).toHaveAttribute("href", "/forgot-password");
  await page.goto(`/reset-password?token=${raw}`);
  await page.fill("#rp-password", "Reset-pass1");
  await page.fill("#rp-password2", "Reset-pass1");
  await page.locator("form button").click();
  await page.waitForURL(/\/dashboard/);
  await op.goto("/dashboard");
  await expect(op).toHaveURL(/\/login/);
  expect((await page.request.post("/api/auth/reset", { data: { token: raw, password: "Another-pass1" } })).status()).toBe(400);
  await page.goto(`/reset-password?token=${raw}`);
  await expect(page.getByTestId("reset-invalid")).toBeVisible();
  expect((await op.request.post("/api/auth/login", { data: { email: o.email, password: "Reset-pass1" } })).ok()).toBeTruthy();
  await other.close();
});

test("round 18: sign-up logs a confirmation e-mail without its link; the link confirms once", async ({ page }) => {
  const o = await signUp(page.request, "verify");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  expect(m.emailVerifiedAt).toBeNull();
  // the e-mail is sent after the answer: wait for its OutboxLog row (log-only here: no SENDGRID_API_KEY on test servers)
  await expect.poll(async () => (await db.outboxLog.findFirst({ where: { merchantId: m.id, source: "auth:verify" } }))?.status ?? "", { timeout: 15_000 }).toBe("logged");
  const row = await db.outboxLog.findFirstOrThrow({ where: { merchantId: m.id, source: "auth:verify" } });
  expect(row.channel).toBe("email");
  expect(row.to).toBe(o.email);
  expect(row.body).not.toContain("token=");
  expect(await db.authToken.count({ where: { merchantId: m.id, kind: "verify", usedAt: null } })).toBe(1);
  // without e-mail delivery nothing asks the merchant to confirm (the link was never sent)
  await page.goto("/dashboard");
  await expect(page.getByTestId("confirm-email-strip")).toHaveCount(0);
  expect((await page.request.post("/api/auth/verify/resend")).status()).toBe(503);
  // the real link carries a raw token whose hash is stored; the test makes its own the same way
  const raw = randomBytes(32).toString("base64url");
  await db.authToken.create({ data: { merchantId: m.id, kind: "verify", tokenHash: createHash("sha256").update(raw).digest("hex"), expiresAt: new Date(Date.now() + 3600e3) } });
  expect((await page.request.post("/api/auth/verify", { data: { token: "nope" } })).status()).toBe(400);
  await page.goto(`/verify-email?token=${raw}`);
  await expect(page.getByTestId("verify-ok")).toBeVisible();
  expect((await db.merchant.findUniqueOrThrow({ where: { id: m.id } })).emailVerifiedAt).not.toBeNull();
  // a second click on the same link is not an error for the reader
  const again = await (await page.request.post("/api/auth/verify", { data: { token: raw } })).json();
  expect(again.already).toBe(true);
});

test("security headers and the cross-site Origin check", async ({ request }) => {
  const r = await request.get("/login");
  const h = r.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["permissions-policy"]).toContain("camera=(self)");
  const x = await request.post("/api/auth/login", { data: { email: "a@b.co", password: "x" }, headers: { origin: "https://evil.example" } });
  expect(x.status()).toBe(403);
});
