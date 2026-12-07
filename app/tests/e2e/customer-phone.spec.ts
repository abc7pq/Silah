// The customer on a real phone: join -> push opt-in -> PWA card -> details, plus the full-screen barcode, the
// home-screen install guide, the PWA head tags and the offline card. Runs on iPhone 15 (WebKit) and Pixel 7 (Chrome):
//   npx playwright test tests/e2e/customer-phone.spec.ts --project=iphone15-webkit --project=pixel7 --trace off
// Self-contained (round 11): a throw-away owner (@silah.test) with the seed's coffee stamp card — same template, same
// join-form fields (name, e-mail, birthday) — and one customer card on it, all deleted afterwards with the merchant.
// It used to borrow the demo merchant's `alrukn-stamps` card and a seeded customer, which production does not have.
import { test, expect, type Page } from "@playwright/test";
import { getTemplate } from "../../src/config/templates";
import { db, deleteCreated, signUp } from "./scanner-helpers";

let SLUG = "";
/** serial of a customer card on that card: stable content for the layout checks */
let DEMO = "";
test.beforeAll(async ({ playwright }, info) => {
  const req = await playwright.request.newContext({ baseURL: info.project.use.baseURL });
  const o = await signUp(req, "phone", "نورة الحربي", "قهوة الرُّكن");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const coffee = getTemplate("coffee-stamps")!.build("قهوة الرُّكن");
  coffee.info.companyName = "قهوة الرُّكن";
  SLUG = `e2e-phone-${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
  await db.card.create({
    data: {
      merchantId: m.id,
      slug: SLUG,
      name: "بطاقة أختام الرُّكن",
      type: "stamp",
      status: "active",
      design: JSON.stringify(coffee.design),
      settings: JSON.stringify({ ...coffee.settings, oncePerDay: false }),
      info: JSON.stringify(coffee.info),
      formFields: JSON.stringify(coffee.formFields),
    },
  });
  const i = await req.post(`/api/issue/${SLUG}`, {
    data: { phone: `05${Math.floor(10000000 + Math.random() * 89999999)}`, name: "سارة العتيبي", dial: "+966", privacy: true },
  });
  const issued = (await i.json()) as { serial?: string };
  expect(issued.serial, JSON.stringify(issued)).toBeTruthy();
  DEMO = issued.serial!;
  // a few stamps, like a real card in use (the header shows "N من 10")
  await db.customerCard.update({ where: { code: DEMO }, data: { stamps: 7 } });
  await req.dispose();
});
const NAME = "اختبار ج4 e2e";
// dev-only noise (HMR socket, React DevTools banner), and WebKit reporting a same-origin request that the test's own
// navigation cancelled (live refresh / "seen" ping) as "… due to access control checks"
const NOISE = /webpack-hmr|_next\/hmr|React DevTools|Download the React|due to access control checks/;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && !NOISE.test(m.text()) && errors.push(m.text()));
  page.on("pageerror", (e) => !NOISE.test(e.message) && errors.push("pageerror: " + e.message));
  return errors;
}

async function noHorizontalOverflow(page: Page) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o, "horizontal overflow (px)").toBeLessThanOrEqual(0);
}

test.afterAll(async () => {
  // the merchant takes its card, customers, transactions and outbox rows with it (onDelete: Cascade)
  expect(await deleteCreated()).toBe(0);
});

test("join -> push -> card -> details: phone-friendly fields, no overflow, no console errors", async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto(`/join/${SLUG}`);
  await noHorizontalOverflow(page);

  // no iOS auto-zoom: every text field and the country picker are ≥ 16px
  const sizes = await page.locator("form input:not([type=checkbox]):not([type=file]), form select").evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  const tel = page.locator("input[type=tel]");
  await expect(tel).toHaveAttribute("inputmode", "tel");
  await expect(tel).toHaveAttribute("autocomplete", "tel");
  await expect(page.locator("#f-name")).toHaveAttribute("autocomplete", "name");
  const email = page.locator("input[type=email]");
  if (await email.count()) await expect(email).toHaveAttribute("autocomplete", "email");
  const dob = page.locator('input[aria-label*="اليوم"]');
  if (await dob.count()) {
    await expect(dob).toHaveAttribute("inputmode", "numeric");
    await expect(dob).toHaveAttribute("pattern", "[0-9]*");
  }

  // wait for hydration (React handlers attached) before typing
  await expect.poll(() => tel.evaluate((e) => Object.keys(e).some((k) => k.startsWith("__reactProps")))).toBe(true);
  // autofilled international number: the country code moves to the picker; Arabic-Indic digits are accepted
  await tel.fill("+966 5" + "٠١٢٣٤٥٦٧".slice(0, 8));
  await expect(page.locator('select[aria-label="رمز الدولة"]')).toHaveValue("+966");
  expect((await tel.inputValue()).replace(/\s/g, "")).toMatch(/^5\d{8}$/);
  await tel.fill("5" + String(Math.floor(10000000 + Math.random() * 89999999)));
  await page.locator("#f-name").fill(`${NAME} ${info.project.name}`);
  await page.locator("input[type=checkbox][required]").check();
  await page.locator("form button[type=submit]").click();

  await page.waitForURL(/\/app\/[\d-]+\/push/);
  await expect(page.getByRole("heading", { name: "تفعيل الإشعارات؟" })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.getByRole("button", { name: "لا شكرًا" }).click();

  await page.waitForURL(/\/app\/\d{6}-\d{3}-\d{3}(\?|$)/);
  await expect(page.locator("[data-pass-barcode]")).toBeVisible();
  // let the card's own background requests (/seen) finish: leaving mid-request makes WebKit report a cancelled fetch
  await page.waitForLoadState("networkidle");
  await noHorizontalOverflow(page);

  // the demo card: stable content for the layout checks
  await page.goto(`/app/${DEMO}`);
  await noHorizontalOverflow(page);
  // explicit direction on the "9 من 10" style header value (Safari mis-ordered dir=auto)
  const dirs = await page.locator("[data-pass-barcode]").locator("xpath=..").locator("bdi[dir]").evaluateAll((els) => els.map((e) => e.getAttribute("dir")));
  expect(dirs).not.toContain("auto");
  // scanning comfort: the code spans ≥ 70% of the card's width
  const pct = await page.evaluate(() => {
    const card = document.querySelector("[data-pass-barcode]")!.parentElement!.getBoundingClientRect().width;
    const code = document.querySelector("[data-pass-barcode] img, [data-pass-barcode] svg[data-barcode]")!.getBoundingClientRect().width;
    return code / card;
  });
  expect(pct).toBeGreaterThanOrEqual(0.7);

  await page.getByRole("link", { name: "التفاصيل" }).click();
  await page.waitForURL(/\/details$/);
  await expect(page.locator("[data-updated]")).toContainText("آخر تحديث");
  await noHorizontalOverflow(page);

  expect(errors, errors.join("\n")).toEqual([]);
});

test("barcode zoom: full screen on white, Escape, focus trap, landscape, wake lock", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone-only: landscape rotation and wake lock");
  await page.goto(`/app/${DEMO}`);
  const open = page.locator("[data-zoom-barcode]");
  await open.click();
  const dlg = page.locator("[data-barcode-zoom]");
  await expect(dlg).toBeVisible();
  expect(await dlg.evaluate((d) => getComputedStyle(d).backgroundColor)).toBe("rgb(255, 255, 255)");
  await expect(dlg).toContainText(DEMO);
  const w = await dlg.locator("[data-zoom-code] img, [data-zoom-code] svg").first().evaluate((e) => e.getBoundingClientRect().width / innerWidth);
  expect(w).toBeGreaterThan(0.8);
  // focus stays inside, Escape closes and returns focus to the button
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  // wake lock: "on" where supported, otherwise skipped silently
  expect(["on", "off", "unsupported"]).toContain(await dlg.getAttribute("data-wake"));
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(open).toBeFocused();

  // landscape: the whole code fits on screen
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.height, height: vp.width });
  await open.click();
  const box = await page.locator("[data-zoom-code] img, [data-zoom-code] svg").first().boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.width);
  await page.getByRole("button", { name: "إغلاق" }).click();
  await expect(page.locator("[data-barcode-zoom]")).toHaveCount(0);
});

test("home-screen install: per-platform guide, head tags and manifest", async ({ page, request, isMobile }, info) => {
  test.skip(!isMobile, "phone-only: the install guide is for iPhone / Android");
  const ios = info.project.name.includes("webkit") || info.project.name.includes("iphone");
  await page.goto(`/app/${DEMO}`);
  const head = await page.evaluate(() => ({
    manifest: document.querySelector('link[rel="manifest"]')?.getAttribute("href"),
    apple: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"),
    capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute("content"),
    status: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute("content"),
    theme: document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    viewport: document.querySelector('meta[name="viewport"]')?.getAttribute("content"),
    splash: document.querySelectorAll('link[rel="apple-touch-startup-image"]').length,
  }));
  expect(head.manifest).toBe(`/app/${DEMO}/manifest.webmanifest`);
  expect(head.apple).toBe("/apple-touch-icon.png");
  expect(head.capable).toBe("yes");
  expect(head.status).toBe("black-translucent");
  expect(head.theme).toBe("#061A1D"); // brand v2 deep teal (was #0B0F17)
  expect(head.viewport).toContain("viewport-fit=cover");
  expect(head.splash).toBeGreaterThan(0);

  const icon = await request.get(head.apple!);
  expect(icon.headers()["content-type"]).toContain("image/png");
  const m = await (await request.get(head.manifest!)).json();
  expect(m.start_url).toBe(`/app/${DEMO}`);
  expect(m.display).toBe("standalone");
  expect(m.background_color).toBe("#061A1D");
  expect(m.icons.some((i: { sizes: string; type: string }) => i.sizes === "512x512" && i.type === "image/png")).toBe(true);

  await page.goto(`/app/${DEMO}/details`);
  await page.getByRole("button", { name: "دليل التثبيت" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  if (ios) {
    await expect(sheet.locator('[data-guide="ios"]')).toBeVisible();
    await expect(sheet.locator("[data-ios-share-glyph]")).toBeVisible();
    await expect(sheet).toContainText("إضافة إلى الشاشة الرئيسية");
    await expect(sheet).not.toContainText("⋮");
  } else {
    await expect(sheet.locator('[data-guide="android"]')).toBeVisible();
    await expect(sheet).toContainText("⋮");
  }
});

test("offline: the card opens from the cache with its barcode and «آخر تحديث منذ …»", async ({ page, context }) => {
  await page.goto(`/app/${DEMO}`);
  // the service worker registers and the page caches itself once loaded
  await expect
    .poll(() => page.evaluate(async () => { if (!("caches" in window)) return 0; const c = await caches.open("silah-card-v1"); return (await c.match(location.pathname)) ? (await c.keys()).length : 0; }), { timeout: 15_000 })
    .toBeGreaterThan(3);
  await context.setOffline(true);
  // still open when the network drops: the note explains the data's age
  await expect(page.locator("[data-cache-note]")).toContainText("آخر تحديث");
  await expect(page.locator("[data-pass-barcode] img, [data-pass-barcode] svg[data-barcode]")).toBeVisible();
  // reopened with no network: served by the service worker
  const hasSW = await page.evaluate(async () => "serviceWorker" in navigator && !!(await navigator.serviceWorker.getRegistration("/")));
  if (hasSW) {
    await page.reload();
    await expect(page.locator("[data-pass-barcode] img, [data-pass-barcode] svg[data-barcode]")).toBeVisible();
  }
  await context.setOffline(false);
});
