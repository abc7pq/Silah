// Per-account password lockout (owner login + scanner login): 5 wrong passwords in 15 minutes lock password sign-in for
// that e-mail for 15 minutes; tries left are shown from the 3rd failure on. Throw-away owners (@silah.test) only.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { deleteCreated, PASSWORD, signUp, uniqueEmail } from "./scanner-helpers";

const LOCKED = "تم إيقاف تسجيل الدخول مؤقتًا بعد عدة محاولات خاطئة. حاول مجددًا بعد 15 دقيقة.";

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function attempt(req: APIRequestContext, path: string, email: string, password: string) {
  const r = await req.post(path, { data: { email, password } });
  return { status: r.status(), body: (await r.json().catch(() => ({}))) as { error?: string; ok?: boolean; remaining?: number } };
}

for (const path of ["/api/auth/login", "/api/scanner/login"]) {
  test(`${path}: warns from the 3rd failure and locks after the 5th, even for the right password`, async ({ playwright }) => {
    const req = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    const o = await signUp(req, "lock");
    const base = path.includes("scanner") ? "بيانات الدخول غير صحيحة أو الحساب موقوف" : "البريد أو كلمة المرور غير صحيحة";
    const r1 = await attempt(req, path, o.email, "wrong-1");
    expect(r1.status).toBe(401);
    expect(r1.body.error).toBe(base);
    expect((await attempt(req, path, o.email, "wrong-2")).body.error).toBe(base);
    const r3 = await attempt(req, path, o.email, "wrong-3");
    expect(r3.status).toBe(401);
    expect(r3.body.error).toBe(`${base}. تبقّت لك محاولتان قبل إيقاف تسجيل الدخول مؤقتًا لمدة 15 دقيقة.`);
    expect((await attempt(req, path, o.email, "wrong-4")).body.error).toContain("تبقّت لك محاولة واحدة");
    const r5 = await attempt(req, path, o.email, "wrong-5");
    expect(r5.status).toBe(429);
    expect(r5.body.error).toBe(LOCKED);
    const ok = await attempt(req, path, o.email, PASSWORD);
    expect(ok.status, "the right password is refused while locked").toBe(429);
    expect(ok.body.error).toBe(LOCKED);
    await req.dispose();
  });
}

test("a correct password clears the count; the lock is shared by the owner and scanner logins", async ({ playwright }) => {
  const req = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const o = await signUp(req, "lockshare");
  for (let i = 0; i < 4; i++) await attempt(req, "/api/auth/login", o.email, "nope");
  expect((await attempt(req, "/api/auth/login", o.email, PASSWORD)).status).toBe(200);
  // counted from zero again: two failures, no warning yet
  expect((await attempt(req, "/api/auth/login", o.email, "nope")).body.error).toBe("البريد أو كلمة المرور غير صحيحة");
  expect((await attempt(req, "/api/scanner/login", o.email, "nope")).body.error).toBe("بيانات الدخول غير صحيحة أو الحساب موقوف");
  // the scanner failure counted toward the same lock
  expect((await attempt(req, "/api/auth/login", o.email, "nope")).body.error).toContain("تبقّت لك محاولتان");
  await attempt(req, "/api/scanner/login", o.email, "nope");
  expect((await attempt(req, "/api/scanner/login", o.email, "nope")).status).toBe(429);
  expect((await attempt(req, "/api/auth/login", o.email, PASSWORD)).status).toBe(429);
  await req.dispose();
});

test("the owner login form shows the tries left and the lock message", async ({ page }) => {
  const email = uniqueEmail("lockui"); // no such account: the answers are the same, so they reveal nothing
  for (let i = 0; i < 2; i++) await attempt(page.request, "/api/auth/login", email, "nope");
  await page.goto("/login");
  await page.fill("#au-email", email);
  await page.fill("#au-password", "nope");
  await page.locator("form button").last().click();
  await expect(page.getByText("تبقّت لك محاولتان قبل إيقاف تسجيل الدخول مؤقتًا لمدة 15 دقيقة.")).toBeVisible();
  await page.locator("form button").last().click();
  await expect(page.getByText("تبقّت لك محاولة واحدة")).toBeVisible();
  await page.locator("form button").last().click();
  await expect(page.getByText(LOCKED)).toBeVisible();
});

test("the scanner login form shows the lock message", async ({ page }) => {
  const email = uniqueEmail("lockscan");
  for (let i = 0; i < 4; i++) await attempt(page.request, "/api/scanner/login", email, "nope");
  await page.context().clearCookies();
  await page.goto("/scanner");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', "nope");
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByText(LOCKED)).toBeVisible();
});
