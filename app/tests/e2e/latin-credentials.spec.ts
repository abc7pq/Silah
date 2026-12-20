// Latin-only passwords and account e-mails (owner, 2026-12-20), on the :3101 test server. Throw-away owners (@silah.test)
// deleted afterwards. The rule lives in src/lib/latin.ts and is applied by every path that sets a password (sign-up, reset,
// the owner's settings, the staff form, /admin) and every path that takes an account e-mail (sign-up, forgot, staff, /admin edit).
import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "crypto";
import { db, deleteCreated, PASSWORD, signUp, uniqueEmail } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const ARABIC_PW = "قهوة-الصباح-7";
const LATIN_MSG = "كلمة المرور بالحروف الإنجليزية والأرقام والرموز فقط";

test("sign-up: an Arabic password or e-mail is refused by the API and flagged while typing in the form", async ({ page, request }) => {
  const email = uniqueEmail("latin");
  // the API: the same sentence as the form, and nothing is created
  const pw = await request.post("/api/auth/signup", { data: { name: "نورة", email, password: ARABIC_PW, companyName: "مقهى", businessType: "cafe", acceptTerms: true } });
  expect(pw.status()).toBe(400);
  const pj = (await pw.json()) as { error: string; field: string };
  expect(pj.field).toBe("password");
  expect(pj.error).toContain(LATIN_MSG);
  const em = await request.post("/api/auth/signup", { data: { name: "نورة", email: "نورة@silah.test", password: PASSWORD, companyName: "مقهى", businessType: "cafe", acceptTerms: true } });
  expect(em.status()).toBe(400);
  const ej = (await em.json()) as { error: string; field: string };
  expect(ej.field).toBe("email");
  expect(ej.error).toContain("بالحروف الإنجليزية");
  expect(await db.merchant.count({ where: { email: { in: [email, "نورة@silah.test"] } } })).toBe(0);
  // Arabic-Indic digits are not Latin either (a phone keyboard left in Arabic)
  const dg = await request.post("/api/auth/signup", { data: { name: "نورة", email, password: "Coffee٢٠٢٦!!", companyName: "مقهى", businessType: "cafe", acceptTerms: true } });
  expect(dg.status()).toBe(400);
  // a trailing space is refused with its own sentence
  const sp = await request.post("/api/auth/signup", { data: { name: "نورة", email, password: "Coffee-2026 ", companyName: "مقهى", businessType: "cafe", acceptTerms: true } });
  expect(sp.status()).toBe(400);
  expect(((await sp.json()) as { error: string }).error).toContain("مسافة");

  // the form: the hint names the rule, the error shows while typing (before submit) and clears when the text is Latin
  await page.goto("/signup");
  await expect(page.locator("#au-password")).toHaveAttribute("lang", "en");
  await expect(page.getByText("8 أحرف على الأقل، بحروف إنجليزية أو أرقام أو رموز")).toBeVisible();
  // the first fill retries until the client handler is attached (a cold dev server hydrates after «load»)
  await expect(async () => {
    await page.fill("#au-password", "قهوة");
    await expect(page.locator("#au-password-err")).toContainText(LATIN_MSG, { timeout: 1500 });
  }).toPass({ timeout: 20000 });
  await page.fill("#au-password", "Coffee-Morning-7");
  await expect(page.locator("#au-password-err")).toHaveCount(0);
  await page.fill("#au-email", "نورة@example.com");
  await expect(page.locator("#au-email-err")).toContainText("بالحروف الإنجليزية");
  await page.fill("#au-email", "noura@example.com");
  await expect(page.locator("#au-email-err")).toHaveCount(0);
  // the login form does not re-validate an existing address: the submit reaches the API (401), no client-side refusal
  await page.goto("/login");
  await page.fill("#au-email", "نورة@example.com");
  await page.fill("#au-password", PASSWORD);
  const [login] = await Promise.all([page.waitForResponse("**/api/auth/login"), page.locator("form button").last().click()]);
  expect(login.status()).toBe(401);
  await expect(page.locator("#au-email-err")).toHaveCount(0);
});

test("reset link, the owner's settings page and the staff form refuse an Arabic password with the same sentence", async ({ page }) => {
  const o = await signUp(page.request, "latin-paths");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  await db.merchant.update({ where: { id: m.id }, data: { onboarded: true } });

  // reset: API and form
  const raw = randomBytes(32).toString("base64url");
  await db.authToken.create({ data: { merchantId: m.id, kind: "reset", tokenHash: createHash("sha256").update(raw).digest("hex"), expiresAt: new Date(Date.now() + 30 * 60e3) } });
  const rs = await page.request.post("/api/auth/reset", { data: { token: raw, password: ARABIC_PW, password2: ARABIC_PW } });
  expect(rs.status()).toBe(400);
  expect(((await rs.json()) as { error: string }).error).toContain(LATIN_MSG);
  await page.goto(`/reset-password?token=${raw}`);
  await expect(async () => {
    await page.fill("#rp-password", "قهوة");
    await expect(page.locator("#rp-password-err")).toContainText(LATIN_MSG, { timeout: 1500 });
  }).toPass({ timeout: 20000 });
  // the token is still unused: the password did not change
  expect((await page.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();

  // the owner's settings page (a server form): the message under the heading, the old password still works
  await page.goto("/dashboard/settings/personal");
  await page.getByLabel("كلمة المرور الحالية").fill(PASSWORD);
  await page.getByLabel("كلمة المرور الجديدة").fill(ARABIC_PW);
  await page.getByLabel("تأكيد كلمة المرور").fill(ARABIC_PW);
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page).toHaveURL(/error=latin/);
  // Next's route announcer is a role=alert too: pick the page's own error box by its text
  await expect(page.getByRole("alert").filter({ hasText: "كلمة المرور" })).toContainText("بالحروف الإنجليزية");
  expect((await page.request.post("/api/auth/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();

  // the staff form: the error appears while typing and the save is refused
  await page.goto("/dashboard/managers");
  await page.getByRole("button", { name: /إضافة (أول )?موظف/ }).first().click();
  const dialog = page.getByRole("dialog");
  const alert = dialog.getByRole("alert");
  await page.fill("#m-name", "سعد العمري");
  await page.fill("#m-email", uniqueEmail("staff-latin"));
  await page.fill("#m-phone", "0551234567");
  await page.fill("#m-pw", ARABIC_PW);
  await expect(alert).toContainText(LATIN_MSG);
  // the live error clears as soon as the text is Latin again, and comes back with Arabic
  await page.fill("#m-pw", "Staff-pass-2026");
  await expect(alert).toHaveCount(0);
  await page.fill("#m-pw", ARABIC_PW);
  await expect(alert).toContainText(LATIN_MSG);
  await page.fill("#m-pw2", ARABIC_PW);
  await page.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect(alert).toContainText(LATIN_MSG);
  expect(await db.manager.count({ where: { merchantId: m.id } })).toBe(0);
  // an Arabic staff e-mail is refused too
  await page.fill("#m-pw", "Staff-pass-2026");
  await page.fill("#m-pw2", "Staff-pass-2026");
  await page.fill("#m-email", "سعد@silah.test");
  await expect(alert).toContainText("البريد الإلكتروني بالحروف الإنجليزية");
  await page.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect(alert).toContainText("البريد الإلكتروني بالحروف الإنجليزية");
  expect(await db.manager.count({ where: { merchantId: m.id } })).toBe(0);
});
