// Brand v2 review screenshots → ../docs/rounds/review-brand-v2/*.png (run from app/: npx tsx scripts/shoot-brand-v2.ts)
// TypeScript since Prisma 7 (round 24): the generated client is TypeScript and cannot be require()d from a .cjs file.
// Uses the running dev server (E2E_BASE_URL or :3000) and the seeded demo merchant (demo@silah.sa).
import { chromium, devices, type BrowserContext, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";
import { newPrismaClient } from "../src/lib/prisma";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const OUT = path.join(__dirname, "..", "..", "docs", "rounds", "review-brand-v2");
fs.mkdirSync(path.join(OUT, "_top"), { recursive: true });
const only = process.argv.slice(2);
const want = (n: string) => !only.length || only.some((o) => n.includes(o));

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  // walk down the page so scroll-reveal sections (IntersectionObserver) render before a full-page shot
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += Math.round(innerHeight * 0.6)) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    scrollTo(0, 0);
  }).catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForTimeout(600);
}

async function fontReport(page: Page, label: string) {
  const r = await page.evaluate(() => ({
    body: getComputedStyle(document.body).fontFamily,
    h1: document.querySelector("h1,h2") ? getComputedStyle(document.querySelector("h1,h2")!).fontFamily : null,
    readexLoaded: [...document.fonts].some((f) => /Readex/i.test(f.family) && f.status === "loaded"),
  }));
  console.log(`[font] ${label}: body=${r.body} | heading=${r.h1} | readexLoaded=${r.readexLoaded}`);
}

async function login(page: Page) {
  const r = await page.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@silah.sa", password: "Demo1234!" } });
  if (!r.ok()) throw new Error(`login ${r.status()} ${await r.text()}`);
}

(async () => {
  const db = newPrismaClient();
  const merchant = await db.merchant.findUnique({ where: { email: "demo@silah.sa" } });
  if (!merchant) throw new Error("demo@silah.sa not found: this script needs the seeded demo merchant (a dev database)");
  const card = await db.card.findFirst({ where: { merchantId: merchant.id, type: "stamp" }, orderBy: { createdAt: "asc" } });
  if (!card) throw new Error("the demo merchant has no stamp card");
  const cc = await db.customerCard.findFirst({ where: { cardId: card.id }, orderBy: { createdAt: "asc" } });
  await db.$disconnect();
  console.log(`card ${card.id} (${card.name}) serial ${cc && cc.code}`);

  const browser = await chromium.launch({ channel: "chrome" });
  const desk = await browser.newContext({ viewport: { width: 1536, height: 900 }, locale: "ar-SA", timezoneId: "Asia/Riyadh" });
  const mob = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 375, height: 812 }, locale: "ar-SA", timezoneId: "Asia/Riyadh" });
  const shot = async (ctx: BrowserContext, name: string, url: string, opts: { seq?: boolean; full?: boolean; before?: (p: Page) => Promise<void> } = {}) => {
    if (!want(name)) return;
    const page = await ctx.newPage();
    const resp = await page.goto(BASE + url, { waitUntil: "domcontentloaded" });
    await settle(page);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }); // the dev-tools badge covers the logo
    if (opts.before) await opts.before(page);
    await fontReport(page, name);
    if (opts.seq) {
      // the landing body colour follows the section in the middle of the viewport: settled viewport shots read truer
      fs.mkdirSync(path.join(OUT, "_seq"), { recursive: true });
      const total = await page.evaluate(() => document.body.scrollHeight);
      const vh = page.viewportSize()!.height;
      for (let y = 0, i = 0; y < total; y += Math.round(vh * 0.85), i++) {
        await page.evaluate((yy: number) => scrollTo(0, yy), y);
        await page.waitForTimeout(1400);
        await page.screenshot({ path: path.join(OUT, "_seq", `${name}-${String(i).padStart(2, "0")}.png`) });
      }
      await page.evaluate(() => scrollTo(0, 0));
    }
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: opts.full !== false });
    await page.screenshot({ path: path.join(OUT, "_top", `${name}.png`) });
    console.log(`shot ${name} (${resp && resp.status()})`);
    await page.close();
  };

  await shot(desk, "01-landing-1536", "/", { seq: true });
  await shot(mob, "02-landing-375", "/", { seq: true });
  // the «صُمّمت لمقاهي…» trust section alone, at four widths
  for (const w of [1536, 1280, 768, 375]) {
    const name = `landing-saudi-section-v2-${w}`;
    if (!want(name)) continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: "ar-SA", timezoneId: "Asia/Riyadh", deviceScaleFactor: w === 375 ? 2 : 1 });
    const page = await ctx.newPage();
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await settle(page);
    const sec = page.locator("#trust");
    await sec.scrollIntoViewIfNeeded();
    await page.evaluate(() => { const r = document.querySelector("#trust")!.getBoundingClientRect(); scrollBy(0, r.top + r.height / 2 - innerHeight / 2); });
    await page.waitForTimeout(2200);
    // sticky header, lead bar and the dev indicator would cover the section in an element shot
    await page.addStyleTag({ content: "header, nextjs-portal, [class*=\"fixed\"], [class*=\"sticky\"] { visibility: hidden !important; }" });
    await sec.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`shot ${name}`);
    await ctx.close();
  }
  await shot(desk, "03-login", "/login");
  await shot(mob, "03b-login-375", "/login");
  await login(await desk.newPage());
  await login(await mob.newPage());
  await shot(desk, "04-dashboard-home", "/dashboard");
  await shot(desk, "05-builder-design", `/dashboard/cards/${card.id}/edit?step=design`);
  await shot(desk, "06-customers", "/dashboard/customers");
  await shot(mob, "07-scanner-mobile", "/scanner");
  if (cc) await shot(mob, "08-customer-card-mobile", `/app/${cc.code}`);
  await shot(desk, "09-404", "/this-page-does-not-exist");
  await shot(mob, "09b-404-375", "/this-page-does-not-exist");
  await shot(mob, "10-dashboard-375", "/dashboard");

  // pass images (Apple strip/logo use the same renderers)
  for (const [name, q] of [["11-pass-strip", `strip.png${cc ? `?serial=${cc.code}` : ""}`], ["12-pass-logo", "logo.png"], ["13-pass-icon", "icon.png"]]) {
    if (!want(name)) continue;
    const r = await desk.request.get(`${BASE}/api/wallet/img/${card.id}/${q}`);
    fs.writeFileSync(path.join(OUT, `${name}.png`), await r.body());
    console.log(`img ${name} ${r.status()} ${r.headers()["content-type"]}`);
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
