// Round 5 dashboard polish: number fields show Latin digits and accept Arabic-Indic / Persian digits (WebKit renders
// <input type=number> with «٨» under ar-SA), every empty dashboard chart offers one next action, the ROI banner closes.
//   npx playwright test tests/e2e/dashboard-polish.spec.ts --project=desktop --project=iphone15-webkit --project=pixel7 --trace off
// Uses throw-away owners (@silah.test) that are deleted afterwards; the demo merchant is not touched.
import { test, expect, type Page } from "@playwright/test";
import { signUp, deleteCreated } from "./scanner-helpers";

/** A fresh owner gets the «عرّفنا على نشاطك» dialog on the first dashboard page: skip it. */
async function skipOnboarding(page: Page, back: string) {
  const skip = page.getByRole("button", { name: "تخطي", exact: true });
  // the dialog mounts after hydration: give it a moment to appear
  if (await skip.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false)) {
    await skip.click();
    await expect(page.locator('[aria-labelledby="onb-title"]')).toHaveCount(0);
    // skipping lands on the templates page: go back to the page under test
    await page.goto(back);
    await page.waitForLoadState("networkidle");
  }
}

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test("number fields: Latin digits in every engine, «١٢٣» / «۴۵» typed are saved as 123 / 45", async ({ page }) => {
  await signUp(page.request, "digits");
  await page.goto("/dashboard/settings/rfm");
  await page.waitForLoadState("networkidle");
  await skipOnboarding(page, "/dashboard/settings/rfm");
  const to = page.locator("#rfm-0-fTo");
  await expect(to).toHaveAttribute("type", "text");
  await expect(to).toHaveAttribute("inputmode", "numeric");
  expect(await to.inputValue()).toMatch(/^[0-9]+$/);
  await to.fill("");
  await to.pressSequentially("١٢٣");
  await expect(to).toHaveValue("123");
  const from = page.locator("#rfm-0-fFrom");
  await from.fill("");
  await from.pressSequentially("۴۵x");
  await expect(from).toHaveValue("45");
  // the server action posts to the same URL: wait for its response before reloading
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/dashboard/settings/rfm")),
    page.getByRole("button", { name: "حفظ كل الشرائح" }).click(),
  ]);
  await page.goto("/dashboard/settings/rfm");
  await expect(page.locator("#rfm-0-fTo")).toHaveValue("123");
  await expect(page.locator("#rfm-0-fFrom")).toHaveValue("45");
});

test("empty dashboard: each empty chart has one action, the ROI banner closes for the session", async ({ page }) => {
  await signUp(page.request, "empty");
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await skipOnboarding(page, "/dashboard");
  // round 22: a merchant with fewer than 10 visits gets the short home; «اعرض التقارير الآن» shows every report
  await expect(page.getByTestId("fresh-start")).toBeVisible();
  await expect(page.getByTestId("roi-banner")).toHaveCount(0);
  await page.getByTestId("fresh-full").click();
  await expect(page).toHaveURL(/full=1/);
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
  // hero line chart: no card yet → «أنشئ بطاقتك الأولى»
  await expect(page.getByTestId("hero-empty-action")).toHaveAttribute("href", "/dashboard/cards/new");
  const empties = page.locator("[data-testid=chart-empty]");
  const n = await empties.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) {
    const actions = empties.nth(i).locator("a, button");
    expect(await actions.count(), `empty chart #${i} has one action`).toBe(1);
  }
  const banner = page.getByTestId("roi-banner");
  await expect(banner).toBeVisible();
  // a click that lands before hydration does nothing: retry until the banner is gone
  await expect(async () => {
    if (await banner.count()) await page.getByTestId("roi-banner-close").click({ timeout: 2000 });
    await expect(banner).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await page.reload();
  await expect(page.locator('section[aria-label="ملخص الفترة"]')).toBeVisible();
  await expect(page.getByTestId("roi-banner")).toHaveCount(0);
});
