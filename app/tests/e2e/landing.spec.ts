// Round 21: the landing page reworked (docs/PLAN-2026-12-LANDING.md, approved 2026-12-14). Shorter page, the five tools
// with their text visible, steps as five lines, trust lines under the price, the free first card offered in two places
// (no floating bar on phones), «فريق سعودي» and no city named, structured data. Read-only: nothing is submitted.
import { test, expect, type Page } from "@playwright/test";

const top = (page: Page, sel: string) => page.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().top + window.scrollY));

test("desktop: content, buttons and structured data", async ({ page }) => {
  await page.goto("/");
  const body = await page.locator("body").innerText();
  expect(body).not.toContain("الرياض");
  expect(body).not.toContain("خبرائنا");
  expect(body).toContain("فريق سعودي");

  // header menu: four section links, no «عرض تجريبي» / «المنتج»
  const nav = page.getByRole("navigation", { name: "القائمة الرئيسية" });
  for (const l of ["البطاقات", "المزايا", "الأسعار", "الأسئلة"]) await expect(nav.getByRole("link", { name: l })).toBeVisible();
  await expect(nav).not.toContainText("عرض تجريبي");
  await expect(nav).not.toContainText("المنتج");

  // the tools: text visible, no «+» to open details; the steps: five lines
  await expect(page.getByRole("button", { name: "عرض التفاصيل" })).toHaveCount(0);
  await expect(page.locator("#tools")).toContainText("مجانية وبلا حدود");
  await expect(page.getByTestId("steps").locator("li")).toHaveCount(5);
  await expect(page.locator("#trust")).toHaveCount(0);

  // trust lines under the price card
  const trust = page.getByTestId("trust-lines");
  await expect(trust).toContainText("فريق سعودي يساعدك في الإعداد");
  await expect(trust).toContainText("تلغيه متى شئت");

  // FAQ: the real way to subscribe, no promise to call every trial
  const faq = await page.locator("#faq").innerText();
  expect(faq).not.toContain("قبل نهاية التجربة نتواصل معك");

  // structured data: Organization (with the support address) + FAQPage built from the same questions
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(blocks).toHaveLength(1);
  const data = JSON.parse(blocks[0]) as { "@type": string; email?: string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[];
  const org = data.find((d) => d["@type"] === "Organization");
  expect(org?.email).toBe("support@silah.win");
  const faqLd = data.find((d) => d["@type"] === "FAQPage");
  const questions = await page.locator("#faq button[aria-controls]").allInnerTexts();
  expect(faqLd?.mainEntity?.map((q) => q.name)).toEqual(questions.map((q) => q.trim()));
  expect(faqLd?.mainEntity?.at(-1)?.acceptedAnswer.text).toContain("الإعدادات ← الاشتراك");

  // «جرّبها على جوالك» opens a card to try; «اترك رقمك ونتصل بك» opens the call-back form
  await page.getByRole("button", { name: /جرّبها على جوالك/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "اترك رقمك ونتصل بك" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").locator('input[name="phone"]')).toBeVisible();
  await page.keyboard.press("Escape");

  // a card type flips to its details and back
  await page.getByRole("button", { name: "عرض تفاصيل الأختام" }).click();
  await expect(page.locator("#types")).toContainText("ختم مع كل زيارة أو مبلغ شراء تحدده");
  await page.getByRole("button", { name: "إغلاق تفاصيل الأختام" }).click();

  // shorter page: at 1280×800 the prices start in the 8th screen (6,054 px on 2026-12-14; 8,800 px at 1440×900 before)
  expect(await top(page, "#pricing")).toBeLessThan(8 * 800);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("short page, swipeable card types, no floating offer bar", async ({ page }) => {
    await page.goto("/");
    // the eight types sit in one horizontal row that scrolls
    const row = page.getByTestId("types-row");
    const [scrollW, clientW] = await row.evaluate((e) => [e.scrollWidth, e.clientWidth]);
    expect(scrollW).toBeGreaterThan(clientW * 3);
    // the page itself never scrolls sideways
    const [docW, vw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(docW).toBeLessThanOrEqual(vw);
    // no fixed bar at the bottom offering the free card (it covered the content)
    await page.mouse.wheel(0, 4000);
    await expect(page.getByText("احصل على بطاقتك الأولى مجهّزة")).toHaveCount(0);
    // was 22 screens with the prices in the 15th; now ~12 with the prices before the 9th
    expect(await top(page, "#pricing")).toBeLessThan(8 * 812);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(12 * 812);
  });
});
