// Round 34b (QA 2026-12-20 quick group), on the :3101 test server. Throw-away owners (@silah.test) deleted afterwards.
//   SIL-05 the logout redirects (merchant, scanner) name the public origin, never the listen address (localhost:3000)
//   SIL-08 «اعرض التقارير الآن» survives a period change
//   SIL-03 a referral link opened on the device that holds the inviter's card says the referral will not count
//   SIL-06 «تفعيل» in the builder accepts an empty card-level company name like the card list does
import { test, expect, type Page } from "@playwright/test";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

async function skipOnboarding(page: Page, back: string) {
  const skip = page.getByRole("button", { name: "تخطي", exact: true });
  if (await skip.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false)) {
    await skip.click();
    await expect(page.locator('[aria-labelledby="onb-title"]')).toHaveCount(0);
    await page.goto(back);
    await page.waitForLoadState("networkidle");
  }
}

test("SIL-05: merchant and scanner logout redirect to the public origin, not the server's listen address", async ({ page }) => {
  const o = await signUp(page.request, "r34b-out");
  // the merchant session: the redirect target is read without following it (a test browser on the same machine would
  // happily follow http://localhost:3101, which is exactly how this bug stayed invisible)
  const r = await page.request.post("/api/auth/logout", { maxRedirects: 0 });
  expect(r.status()).toBe(303);
  const loc = r.headers()["location"] ?? "";
  expect(loc, loc).toBe(`${BASE}/login`);
  // the staff / kiosk scanner
  expect((await page.request.post("/api/scanner/login", { data: { email: o.email, password: PASSWORD } })).ok()).toBeTruthy();
  const s = await page.request.post("/api/scanner/logout", { maxRedirects: 0 });
  expect(s.status()).toBe(303);
  expect(s.headers()["location"] ?? "").toBe(`${BASE}/scanner`);
});

test("SIL-08: «اعرض التقارير الآن» stays in force when the period changes", async ({ page }) => {
  await signUp(page.request, "r34b-full");
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await skipOnboarding(page, "/dashboard");
  await expect(page.getByTestId("fresh-start")).toBeVisible();
  await page.getByTestId("fresh-full").click();
  await expect(page).toHaveURL(/full=1/);
  const periods = page.getByRole("navigation", { name: "الفترة" });
  await expect(periods).toBeVisible();
  await periods.getByRole("link", { name: "7 أيام" }).click();
  await expect(page).toHaveURL(/period=7d/);
  await expect(page).toHaveURL(/full=1/);
  // the gate did not come back and the period chips are still there
  await expect(page.getByTestId("fresh-start")).toHaveCount(0);
  await expect(periods).toBeVisible();
  await expect(periods.getByRole("link", { name: "7 أيام" })).toHaveAttribute("aria-current", "page");
});

test("SIL-03: a referral link opened where the inviter's card lives says the referral will not count; another device gets the promise", async ({ page, browser }) => {
  await signUp(page.request, "r34b-ref");
  const { card, cc } = await stampCardWithCustomer(page.request);
  // PUT replaces the whole config: send the card again with referrals on
  const up = await page.request.put(`/api/cards/${card.id}`, {
    data: { name: "بطاقة أختام", type: "stamp", design: { stampCount: 3 }, info: { rewardDetails: "مشروب مجاني من اختيارك", referral: { enabled: true, referrer: 1, newcomer: 1, trigger: "first_visit" } } },
  });
  expect(up.ok(), await up.text()).toBeTruthy();
  // this browser context issued the inviter's card (device cookie): the old-style ?ref=<serial> link is accepted and
  // redirected to the refCode form, and the page must not promise a bonus the server will not pay
  await page.goto(`/join/${card.slug}?ref=${cc.serial}`);
  await expect(page.getByTestId("self-referral")).toBeVisible();
  await expect(page.getByText(/دعاك/)).toHaveCount(0);
  // a friend's phone (fresh context, no device cookie) sees the invitation and the promised stamp
  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await friend.goto(`/join/${card.slug}?ref=${cc.serial}`);
  await expect(friend.getByText(/دعاك/)).toBeVisible();
  await expect(friend.getByText(/بعد أول زيارة/)).toBeVisible();
  await expect(friend.getByTestId("self-referral")).toHaveCount(0);
  await friend.close();
  // trigger «عند إصدار البطاقة»: the same device must not preview a gift the issue route will not write
  const up2 = await page.request.put(`/api/cards/${card.id}`, {
    data: { name: "بطاقة أختام", type: "stamp", design: { stampCount: 3 }, info: { rewardDetails: "مشروب مجاني من اختيارك", referral: { enabled: true, referrer: 1, newcomer: 1, trigger: "issue" } } },
  });
  expect(up2.ok(), await up2.text()).toBeTruthy();
  await page.goto(`/join/${card.slug}?ref=${cc.serial}`);
  await expect(page.getByTestId("self-referral")).toBeVisible();
  await expect(page.getByText("هديتك عند الانضمام")).toHaveCount(0);
  const friend2 = await ctx.newPage();
  await friend2.goto(`/join/${card.slug}?ref=${cc.serial}`);
  await expect(friend2.getByText("هديتك عند الانضمام")).toBeVisible();
  await ctx.close();
});

test("SIL-06: the builder activates a card whose own company name is empty (the merchant's name stands in), like the card list", async ({ page }) => {
  await signUp(page.request, "r34b-act");
  const c = await page.request.post("/api/cards", { data: { name: "بطاقة بلا اسم نشاط", type: "stamp", design: { stampCount: 5 }, info: { companyName: "", howToEarn: "ختم مع كل قهوة", rewardDetails: "قهوة مجانية" } } });
  const card = (await c.json()) as { id: string; status: string };
  expect(card.id, JSON.stringify(card)).toBeTruthy();
  const stored = await db.card.findUniqueOrThrow({ where: { id: card.id }, select: { info: true } });
  expect((JSON.parse(stored.info) as { companyName?: string }).companyName ?? "").toBe("");
  await page.goto(`/dashboard/cards/${card.id}/edit`);
  await page.waitForLoadState("networkidle");
  await skipOnboarding(page, `/dashboard/cards/${card.id}/edit`);
  await page.getByTestId("activate").click();
  await expect(page.getByTestId("toast-ok")).toContainText("تم تفعيل البطاقة");
  await expect(page.getByTestId("toast-warn")).toHaveCount(0);
  await expect.poll(async () => (await db.card.findUniqueOrThrow({ where: { id: card.id } })).status).toBe("active");
});
