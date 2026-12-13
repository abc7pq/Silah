// Round 22: a new merchant's first minutes (docs/PLAN-2026-12-ROUND22.md). Short home until 10 visits, the scanner in the
// phone's bottom bar, a template opens the builder on «التصميم», the advanced settings are folded (and open by themselves
// on an error), the «بطاقتك جاهزة» dialog fits a 375px screen, and sign-up no longer promises a call.
// Throw-away owners (@silah.test), deleted afterwards.
import { test, expect, type Page } from "@playwright/test";
import { signUp, deleteCreated } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function skipWelcome(page: Page) {
  const skip = page.getByRole("button", { name: "تخطي", exact: true });
  if (await skip.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false)) {
    // sign-up already gave the name: the welcome does not ask for it again (the helper's type id "cafe" is not a
    // stored type, so the type question may still show; with a stored type the title is «أين يقع نشاطك؟»)
    await expect(page.locator("#onb-company")).toHaveCount(0);
    await skip.click();
    await expect(page.locator('[aria-labelledby="onb-title"]')).toHaveCount(0);
  }
}

test("sign-up: no promise to call, perks on phones", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/signup");
  const body = await page.locator("body").innerText();
  expect(body).not.toContain("لنتواصل معك قبل نهاية التجربة");
  await expect(page.getByTestId("auth-perks")).toBeVisible();
  await page.getByRole("button", { name: "ابدأ تجربتك المجانية" }).click();
  await expect(page.getByText("يجب الموافقة على شروط الاستخدام وسياسة الخصوصية")).toBeVisible();
});

test("phone: short home, scanner in the bottom bar, «المزيد» holds locations, staff and settings", async ({ page }) => {
  await signUp(page.request, "newm-home");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/dashboard");
  await skipWelcome(page);
  await page.goto("/dashboard");
  await expect(page.getByTestId("fresh-start")).toBeVisible();
  await expect(page.getByTestId("weekly-summary")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(3 * 812);
  const bar = page.getByTestId("bottom-bar");
  await expect(bar.getByTestId("bar-scanner")).toHaveAttribute("href", "/scanner");
  await expect(bar.getByRole("link")).toHaveCount(5); // home, cards, scanner, customers, messages (+ the «المزيد» button)
  // keyboard, not a click: on the dev test server Next's own overlay button sits over the bar's corner
  await bar.getByTestId("bar-more-button").focus();
  await page.keyboard.press("Enter");
  const more = page.getByTestId("bar-more");
  for (const l of ["المواقع", "الموظفون", "الإعدادات"]) await expect(more.getByRole("link", { name: l })).toBeVisible();
  await more.getByRole("link", { name: "الإعدادات" }).click();
  await expect(page).toHaveURL(/\/dashboard\/settings$/);
  await expect(page.getByTestId("bar-more")).toHaveCount(0);
  // the full reports are one click away
  await page.goto("/dashboard?full=1");
  await expect(page.getByTestId("fresh-start")).toHaveCount(0);
  await expect(page.locator('section[aria-label="ملخص الفترة"]')).toBeVisible();
});

test("builder: a template opens on «التصميم», advanced settings are folded, the ready dialog fits a phone", async ({ page }) => {
  await signUp(page.request, "newm-build");
  await page.goto("/dashboard");
  await skipWelcome(page);
  await page.goto("/dashboard/cards/new?template=ind-cafe");
  await expect(page.locator("h1.h1").first()).toHaveText("التصميم");
  // design → info (the draft is created here) → settings
  await page.getByRole("button", { name: "متابعة", exact: true }).click();
  await expect(page).toHaveURL(/\/edit\?step=info/);
  await page.getByRole("button", { name: "متابعة", exact: true }).click();
  await expect(page).toHaveURL(/\/edit\?step=settings/);
  await expect(page.getByTestId("adv-toggle")).toBeVisible();
  await expect(page.getByTestId("adv-settings")).toHaveCount(0);
  // an error inside the folded part opens it by itself
  await page.getByTestId("adv-toggle").click();
  const utm = page.locator("#utm-src-0");
  await utm.fill("");
  await page.getByTestId("adv-toggle").click();
  await expect(page.getByTestId("adv-settings")).toHaveCount(0);
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("adv-settings")).toBeVisible();
  await utm.fill("instagram");
  // saved without touching anything else: the ready dialog, on a phone, inside the screen
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByTestId("finish").click();
  const dlg = page.getByTestId("preview-modal");
  await expect(dlg).toBeVisible();
  const box = await dlg.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 375, JSON.stringify(box)).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("messages: no variable code in the example, the delivery detail is folded", async ({ page }) => {
  await signUp(page.request, "newm-msg");
  await page.goto("/dashboard");
  await skipWelcome(page);
  await page.request.post("/api/cards", { data: { name: "بطاقة", type: "stamp", design: { stampCount: 6 }, info: { rewardDetails: "قهوة" } } });
  await page.goto("/dashboard/messages/push");
  // nothing the merchant reads (text or tooltips) shows the variable code
  expect(await page.locator("body").innerText()).not.toContain("{customerFirstName}");
  expect(await page.locator("[title*=\"{\"]").count()).toBe(0);
  await expect(page.getByRole("heading", { name: "الإشعارات المرسلة" })).toBeVisible();
  const panel = page.getByTestId("outbox-panel");
  await expect(panel).not.toHaveAttribute("open", "");
});
