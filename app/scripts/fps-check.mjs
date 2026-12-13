// npm-less: node scripts/fps-check.mjs [url]. Frame timing of the landing page's motion (wallet stack, section reveals, background colour) with the CPU slowed 4x
// (a mid-range phone). Rule (owner, round 22): >= 24 fps, i.e. 95% of frames <= 41.7 ms.
import { chromium } from "playwright";
const url = process.argv[2] || "http://localhost:3000/";
const browser = await chromium.launch(process.env.E2E_CHANNEL === "chromium" ? {} : { channel: "chrome" });
for (const [label, viewport] of [["phone", { width: 375, height: 812 }], ["desktop", { width: 1440, height: 900 }]]) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const frames = await page.evaluate(async () => {
    const times = [];
    let run = true;
    const tick = (t) => { times.push(t); if (run) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const H = document.documentElement.scrollHeight;
    // a steady scroll through the whole page, like a thumb flick every 60 ms
    for (let y = 0; y < H; y += 120) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    // the FAQ accordion (height animation)
    const qs = [...document.querySelectorAll("#faq button[aria-controls]")].slice(0, 4);
    for (const q of qs) { q.click(); await new Promise((r) => setTimeout(r, 400)); }
    run = false;
    const d = [];
    for (let i = 1; i < times.length; i++) d.push(times[i] - times[i - 1]);
    return d;
  });
  frames.sort((a, b) => a - b);
  const p95 = frames[Math.floor(frames.length * 0.95)];
  const slow = frames.filter((f) => f > 41.7).length;
  console.log(JSON.stringify({ label, frames: frames.length, p50: +frames[Math.floor(frames.length / 2)].toFixed(1), p95: +p95.toFixed(1), fps95: +(1000 / p95).toFixed(1), over41ms: slow, pctOver: +((slow / frames.length) * 100).toFixed(1) }));
  await ctx.close();
}
await browser.close();
