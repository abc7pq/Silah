// Round 22: the owner's design rules, checked on every public page and the main dashboard pages, at 320, 375 and 1440 px:
// nothing scrolls sideways, button text never wraps, no thin weight on small text, every interactive element shows a focus
// ring, open dialogs fit the screen, and shareable pages carry a title and a preview image.
// A throw-away owner (@silah.test) is created for the dashboard pages and deleted afterwards.
import { test, expect, type Page } from "@playwright/test";
import { signUp, deleteCreated } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const PUBLIC = ["/", "/signup", "/login", "/forgot-password", "/privacy", "/terms", "/data-protection", "/join/demo-stamp"];
const DASH = [
  "/dashboard",
  "/dashboard?full=1",
  "/dashboard/cards",
  "/dashboard/cards/templates",
  "/dashboard/cards/new?template=ind-cafe",
  "/dashboard/customers",
  "/dashboard/messages/push",
  "/dashboard/locations",
  "/dashboard/managers",
  "/dashboard/settings",
  "/dashboard/settings/personal",
  "/scanner",
];
const WIDTHS = [320, 375, 1440];

/** Everything the page breaks, as readable strings (empty = all rules hold). */
async function audit(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const vis = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0;
    };
    const name = (el: Element) => `${el.tagName.toLowerCase()}「${(el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)}」`;
    // 1. nothing scrolls sideways
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`sideways scroll: page ${document.documentElement.scrollWidth}px wide in a ${window.innerWidth}px window`);
    // 2. button text stays on one line (lines = distinct line boxes of the button's own text)
    for (const el of document.querySelectorAll(".btn, .chip, .bd, a.lp-btn, button.lp-btn")) {
      if (!vis(el)) continue;
      const tops: number[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const rect of r.getClientRects()) if (rect.width > 1 && !tops.some((t) => Math.abs(t - rect.top) < rect.height / 2)) tops.push(rect.top);
      }
      if (tops.length > 1) out.push(`button text wraps (${tops.length} lines): ${name(el)}`);
    }
    // 2b. ...and is never cut off (nowrap text wider than its button: the device tabs, 2026-12-14)
    for (const el of document.querySelectorAll("button, a.btn, .chip, a.lp-btn")) {
      // text only: an icon button or a switch may draw a larger touch area on purpose (e.g. the builder's toggles)
      if (!vis(el) || !el.textContent?.trim()) continue;
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "auto") out.push(`button text cut off (${el.scrollWidth}px in ${el.clientWidth}px): ${name(el)}`);
    }
    // 3. no thin weight on small text
    for (const el of document.querySelectorAll("body *")) {
      if (!vis(el) || ![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())) continue;
      const cs = getComputedStyle(el);
      if (parseFloat(cs.fontSize) < 16 && Number(cs.fontWeight) < 400) out.push(`thin small text (${cs.fontSize}, ${cs.fontWeight}): ${name(el)}`);
    }
    // 4b. every visible button has an accessible name (QA 2026-12-20 SIL-11: nameless progress bars in the tour)
    for (const b of document.querySelectorAll("button")) {
      if (!vis(b) || b.closest('[aria-hidden="true"]')) continue;
      const label = b.getAttribute("aria-label") || b.getAttribute("title") || (b.textContent || "").trim() || b.querySelector("img[alt]")?.getAttribute("alt") || "";
      const byId = b.getAttribute("aria-labelledby");
      const byFor = b.id ? document.querySelector(`label[for="${CSS.escape(b.id)}"]`)?.textContent?.trim() : "";
      if (!label && !byFor && !(byId && document.getElementById(byId)?.textContent?.trim())) out.push(`button without a name: ${name(b)} (class ${b.className.toString().slice(0, 40)})`);
    }
    // 5. dialogs fit the screen
    for (const d of document.querySelectorAll('[role="dialog"]')) {
      if (!vis(d)) continue;
      const r = d.getBoundingClientRect();
      if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`dialog wider than the screen (${Math.round(r.width)}px): ${name(d)}`);
    }
    return out;
  });
}

/** 4. Tab through the first interactive elements: each must show a ring (outline or box-shadow). */
async function focusAudit(page: Page, steps = 18) {
  const out: string[] = [];
  await page.locator("body").focus();
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      // nextjs-portal: the development error overlay (not in a production build)
      if (!el || el === document.body || el.tagName.toLowerCase() === "nextjs-portal") return null;
      const cs = getComputedStyle(el);
      const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== "none");
      return ring ? "" : `${el.tagName.toLowerCase()}「${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40)}」`;
    });
    if (r) out.push(`no focus ring: ${r}`);
  }
  return out;
}

async function settle(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  // landing reveals: scroll through once so every block is in its final state
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
}

for (const w of WIDTHS) {
  test(`public pages at ${w}px follow the design rules`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: w < 768 ? 812 : 900 });
    const problems: string[] = [];
    for (const path of PUBLIC) {
      await settle(page, path);
      for (const p of await audit(page)) problems.push(`${path}: ${p}`);
      if (w === 375) for (const p of await focusAudit(page)) problems.push(`${path}: ${p}`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
}

test("shareable pages carry a title and a preview image", async ({ page }) => {
  for (const path of ["/", "/signup", "/join/demo-stamp"]) {
    await page.goto(path);
    const og = await page.evaluate(() => ({
      title: document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? "",
      image: document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? "",
    }));
    expect(og.title, path).not.toBe("");
    expect(og.image, path).not.toBe("");
    if (path !== "/") expect(og.title, `${path} has its own preview title`).not.toBe("صِلة — بطاقات الولاء الرقمية");
  }
  // the merchant's join link: the shop's name and the card logo image
  await page.goto("/join/demo-stamp");
  const img = await page.evaluate(() => document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? "");
  expect(img).toContain("/og/card/demo-stamp");
  const r = await page.request.get(new URL(img).pathname);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("image/png");
});

for (const w of WIDTHS) {
  test(`dashboard pages at ${w}px follow the design rules`, async ({ page }) => {
    await signUp(page.request, `rules${w}`);
    await page.setViewportSize({ width: w, height: w < 768 ? 812 : 900 });
    // first dashboard page: the welcome dialog (it must fit too), then skip it
    await page.goto("/dashboard");
    const skip = page.getByRole("button", { name: "تخطي", exact: true });
    if (await skip.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false)) {
      expect(await audit(page)).toEqual([]);
      await skip.click();
      await expect(page.locator('[aria-labelledby="onb-title"]')).toHaveCount(0);
    }
    const problems: string[] = [];
    for (const path of DASH) {
      await settle(page, path);
      for (const p of await audit(page)) problems.push(`${path}: ${p}`);
      if (w === 375 && (path === "/dashboard" || path === "/dashboard/customers" || path === "/scanner")) for (const p of await focusAudit(page, 12)) problems.push(`${path}: ${p}`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
}
