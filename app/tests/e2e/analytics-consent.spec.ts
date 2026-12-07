// Consent-gated measurement tags on the customer pages (round 6, part B). Throw-away owners (@silah.test) only.
import { test, expect, type Page } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";
import { consentKey, parseConsent, validAnalyticsIds } from "../../src/lib/analytics";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const GA = "G-E2E12345";
const META = "123456789012345";

/** The tags must never reach the vendors from the test run: abort every third-party request and remember what was tried. */
async function blockVendors(page: Page) {
  const tried: string[] = [];
  await page.route(/googletagmanager\.com|connect\.facebook\.net|analytics\.tiktok\.com/, (route) => {
    tried.push(route.request().url());
    return route.abort();
  });
  return tried;
}

const loadedTags = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLScriptElement>("script[data-analytics]")].map((s) => `${s.dataset.analytics}:${s.src}`));

async function ownerWithCard(page: Page, analytics: Record<string, string>) {
  const o = await signUp(page.request, "analytics");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const r = await page.request.post("/api/cards", { data: { name: "بطاقة القهوة", type: "stamp", design: { stampCount: 5 }, settings: { analytics } } });
  const card = (await r.json()) as { id: string; slug: string };
  expect(card.slug, JSON.stringify(card)).toBeTruthy();
  return { m, card };
}

test("only well-formed ids reach the page; the stored choice is parsed strictly", () => {
  // a stored GTM id is never handed to the page: a container can run its owner's own JavaScript on silah.win
  expect(validAnalyticsIds({ ga: "g-abc123", gtm: "GTM-ABC12", metaPixel: "123456789012345", tiktok: "cabcdefghij1234" })).toEqual({
    ga: "G-ABC123",
    metaPixel: "123456789012345",
    tiktok: "CABCDEFGHIJ1234",
  });
  expect(validAnalyticsIds({ gtm: "GTM-ABC12" })).toEqual({});
  expect(validAnalyticsIds({ ga: "G-<script>", gtm: "UA-1234", metaPixel: "12ab", tiktok: "short" })).toEqual({});
  expect(validAnalyticsIds(undefined)).toEqual({});
  expect(parseConsent('{"v":1,"choice":"accept","at":1,"providers":["ga","bogus"]}')).toEqual({ v: 1, choice: "accept", at: 1, providers: ["ga"] });
  expect(parseConsent('{"v":0,"choice":"accept","providers":[]}')).toBeNull();
  expect(parseConsent("nope")).toBeNull();
});

test("a card without ids shows no banner and loads nothing", async ({ page }) => {
  const { card } = await ownerWithCard(page, {});
  const tried = await blockVendors(page);
  await page.goto(`/join/${card.slug}`);
  await expect(page.getByRole("heading", { name: "بطاقة القهوة" }).or(page.locator("h1"))).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator("[data-consent-banner]")).toHaveCount(0);
  expect(await loadedTags(page)).toEqual([]);
  expect(tried).toEqual([]);
});

test("nothing loads before the choice; «رفض» is remembered; «موافق» loads the tags and counts one sign-up", async ({ page }) => {
  const { m, card } = await ownerWithCard(page, { ga: GA, metaPixel: META, tiktok: "bad id" });
  const tried = await blockVendors(page);

  // 1. first visit: banner, no scripts, no vendor request
  await page.goto(`/join/${card.slug}`);
  const banner = page.locator("[data-consent-banner]");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Google Analytics");
  await expect(banner).toContainText("Meta Pixel");
  await expect(banner).not.toContainText("TikTok"); // the malformed id was dropped on the server
  expect(await loadedTags(page)).toEqual([]);
  expect(await page.evaluate(() => typeof (window as unknown as { gtag?: unknown }).gtag)).toBe("undefined");
  expect(tried).toEqual([]);

  // 2. reject: remembered, still nothing on reload
  await page.locator("[data-consent-reject]").click();
  await expect(banner).toHaveCount(0);
  const stored = parseConsent(await page.evaluate((k) => localStorage.getItem(k), consentKey(m.id)));
  expect(stored?.choice).toBe("reject");
  expect(stored?.providers).toEqual(["ga", "metaPixel"]);
  await page.reload();
  await page.waitForTimeout(800);
  await expect(banner).toHaveCount(0);
  expect(await loadedTags(page)).toEqual([]);
  expect(tried).toEqual([]);

  // 3. accept: both tags load from the validated ids, the choice sticks
  await page.evaluate((k) => localStorage.removeItem(k), consentKey(m.id));
  await page.reload();
  await expect(banner).toBeVisible();
  await page.locator("[data-consent-accept]").click();
  await expect(banner).toHaveCount(0);
  await expect.poll(() => loadedTags(page)).toEqual([`ga:https://www.googletagmanager.com/gtag/js?id=${GA}`, "metaPixel:https://connect.facebook.net/en_US/fbevents.js"]);
  expect(await page.evaluate(() => (window as unknown as { dataLayer: unknown[][] }).dataLayer.some((a) => a[0] === "config" && a[1] === "G-E2E12345"))).toBeTruthy();
  expect(await page.evaluate(() => typeof (window as unknown as { fbq?: unknown }).fbq)).toBe("function");
  expect(tried.some((u) => u.includes("gtag/js"))).toBeTruthy();
  // the issue page is where Meta / TikTok count the registration: JoinForm calls this hook before it leaves
  expect(await page.evaluate(() => typeof (window as unknown as { __silahSignup?: unknown }).__silahSignup)).toBe("function");
  await page.evaluate(() => (window as unknown as { __silahSignup: () => void }).__silahSignup());
  expect(await page.evaluate(() => ((window as unknown as { fbq: { queue: unknown[][] } }).fbq.queue ?? []).filter((a) => a[0] === "track" && a[1] === "CompleteRegistration").length)).toBe(1);
  await page.reload();
  await page.waitForTimeout(800);
  await expect(banner).toHaveCount(0);
  await expect.poll(() => loadedTags(page)).toHaveLength(2);

  // 4. the card page right after an issue, consent not given yet: the first-view toast strips ?new=1 from the URL,
  //    a later «موافق» still counts one GA4 sign_up for the serial; the next visit none. Only GA4 loads there (the URL
  //    holds the serial) and it reports /app/card, never the real URL; Meta is not loaded on the card page at all.
  const issued = (await (await page.request.post(`/api/issue/${card.slug}`, { data: { phone: `05${Math.floor(10000000 + Math.random() * 89999999)}`, dial: "+966", privacy: true } })).json()) as { serial: string };
  expect(issued.serial).toBeTruthy();
  const signups = () =>
    page.evaluate(() => {
      const w = window as unknown as { dataLayer?: unknown[][]; fbq?: { queue?: unknown[][] } };
      return { ga: (w.dataLayer ?? []).filter((a) => a[0] === "event" && a[1] === "sign_up").length, meta: (w.fbq?.queue ?? []).filter((a) => a[0] === "track" && a[1] === "CompleteRegistration").length };
    });
  await page.evaluate((k) => localStorage.removeItem(k), consentKey(m.id));
  await page.goto(`/app/${issued.serial}?new=1`);
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Google Analytics");
  await expect(banner).not.toContainText("Meta Pixel");
  await expect.poll(() => page.evaluate(() => location.search)).toBe("");
  expect(await loadedTags(page)).toEqual([]);
  await page.locator("[data-consent-accept]").click();
  await expect.poll(() => loadedTags(page)).toEqual([`ga:https://www.googletagmanager.com/gtag/js?id=${GA}`]);
  const cfgArgs = await page.evaluate(() => JSON.stringify((window as unknown as { dataLayer: unknown[][] }).dataLayer.find((a) => a[0] === "config")));
  expect(cfgArgs).toContain('"page_path":"/app/card"');
  expect(cfgArgs).not.toContain(issued.serial);
  expect(await signups()).toEqual({ ga: 1, meta: 0 });
  await page.reload();
  await expect.poll(() => loadedTags(page)).toHaveLength(1);
  await expect(banner).toHaveCount(0);
  expect(await signups()).toEqual({ ga: 0, meta: 0 });

  // 5. a new provider on the card re-asks (the earlier choice did not cover it); a stored GTM id is never offered or
  // loaded (a container runs its owner's own JavaScript on the platform's origin — removed in round 11)
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...JSON.parse((await db.card.findUniqueOrThrow({ where: { id: card.id } })).settings), analytics: { ga: GA, metaPixel: META, tiktok: "CE2E99TIKTOK", gtm: "GTM-E2E99" } }) } });
  await page.goto(`/join/${card.slug}`);
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("TikTok Pixel");
  await expect(banner).not.toContainText("Google Tag Manager");
  expect(await loadedTags(page)).toEqual([]);
});

test("the card page keeps the «رفض» of the issue page and a removed card never loads tags", async ({ page }) => {
  const { m, card } = await ownerWithCard(page, { ga: "G-E2E77" });
  const tried = await blockVendors(page);
  await page.goto(`/join/${card.slug}`);
  await page.locator("[data-consent-reject]").click();
  const issued = (await (await page.request.post(`/api/issue/${card.slug}`, { data: { phone: `05${Math.floor(10000000 + Math.random() * 89999999)}`, dial: "+966", privacy: true } })).json()) as { id: string; serial: string };
  await page.goto(`/app/${issued.serial}?new=1`);
  await page.waitForTimeout(800);
  await expect(page.locator("[data-consent-banner]")).toHaveCount(0);
  expect(await loadedTags(page)).toEqual([]);
  // accept, then remove the card: the removed-card page carries no tags even with consent given
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, choice: "accept", at: Date.now(), providers: ["ga"] })), consentKey(m.id));
  await db.customerCard.update({ where: { id: issued.id }, data: { status: "removed" } });
  await page.goto(`/app/${issued.serial}`);
  await page.waitForTimeout(800);
  expect(await loadedTags(page)).toEqual([]);
  expect(tried).toEqual([]);
});
