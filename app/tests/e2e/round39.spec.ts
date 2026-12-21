// Round 39 (2026-12-21): fixes from the workflow verification, the parts that need the server.
//  - SCN-1: «زيارة واحدة في اليوم» on a gift card limits the SPEND, not the top-up (it used to be the other way round).
//  - DASH-2: the dashboard «شرائح العملاء» chart counts people, like the customers list, not cards.
// API-level, desktop project only. Throw-away owners (@silah.test) are deleted after.
import { spawnSync } from "node:child_process";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");
test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
let seq = 0;
const rid = (t: string) => `r39_${t}_${Date.now()}_${seq++}`;

async function card(req: APIRequestContext, data: Record<string, unknown>) {
  const r = await req.post("/api/cards", { data });
  const c = (await r.json()) as { id: string; slug: string };
  expect(c.slug, JSON.stringify(c)).toBeTruthy();
  return c;
}
async function issue(req: APIRequestContext, slug: string, data: Record<string, unknown>) {
  const r = await req.post(`/api/issue/${slug}`, { data: { dial: "+966", privacy: true, ...data } });
  const body = (await r.json()) as Record<string, unknown>;
  expect(r.status(), JSON.stringify(body)).toBe(200);
  return db.customerCard.findUniqueOrThrow({ where: { code: String(body.serial) } });
}
async function scan(req: APIRequestContext, id: string, data: Record<string, unknown>) {
  const r = await req.post("/api/scanner/action", { data: { id, requestId: rid("scan"), ...data } });
  return (await r.json()) as { ok?: boolean; error?: string };
}
const row = (id: string) => db.customerCard.findUniqueOrThrow({ where: { id } });

test("SCN-1: a gift card with «زيارة واحدة في اليوم» lets the merchant top up after a spend and refuses a second spend", async ({ page }) => {
  await signUp(page.request, "r39-gift");
  const c = await card(page.request, {
    name: "هدية مرة في اليوم",
    type: "gift",
    info: { rewardDetails: "رصيد هدية" },
    settings: { giftBalance: 100, selfJoinValue: true, oncePerDay: true },
  });
  const g = await issue(page.request, c.slug, { phone: phone() });
  expect(g.balance).toBe(100);

  // the spend is the visit
  expect((await scan(page.request, g.id, { action: "redeem", purchase: 30 })).ok).toBeTruthy();
  expect((await row(g.id)).balance).toBe(70);
  // a top-up the same day is not a visit: allowed (it used to be refused)
  const topup = await scan(page.request, g.id, { action: "add", purchase: 50 });
  expect(topup.ok, JSON.stringify(topup)).toBeTruthy();
  expect((await row(g.id)).balance).toBe(120);
  // a second spend the same Riyadh day is the one thing the setting limits (it used to pass)
  const again = await scan(page.request, g.id, { action: "redeem", purchase: 10 });
  expect(again.ok).toBeFalsy();
  expect(String(again.error)).toContain("زيارة واحدة في اليوم");
  // the sentence names the step that is limited (the spend) and says the top-up stays open
  expect(String(again.error)).toContain("الخصم من الرصيد");
  expect((await row(g.id)).balance).toBe(120);
});

test("DASH-2: the segments chart counts a customer with two cards once", async ({ page }) => {
  const o = await signUp(page.request, "r39-rfm");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const first = await stampCardWithCustomer(page.request, { name: "بطاقة أولى" });
  // the same person joins a second card of the same merchant (same phone → the same Customer row)
  const c2 = await card(page.request, { name: "بطاقة ثانية", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } });
  const second = await issue(page.request, c2.slug, { phone: first.phone });
  const firstRow = await row(first.cc.id);
  expect(second.customerId).toBe(firstRow.customerId);
  // one visit on each card: per card both are «مبتدئ»-ish rows; per person it is one customer
  expect((await scan(page.request, first.cc.id, { action: "add", qty: 1 })).ok).toBeTruthy();
  expect((await scan(page.request, second.id, { action: "add", qty: 1 })).ok).toBeTruthy();

  const r = spawnSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/stats-probe.ts", m.id], { cwd: process.cwd(), encoding: "utf8", shell: true, timeout: 90_000 });
  const line = /RFM (\[.*\])/.exec(r.stdout);
  expect(line, `${r.stdout}\n${r.stderr}`.slice(-1500)).toBeTruthy();
  const rfm = JSON.parse(line![1]) as { label: string; value: number }[];
  const total = rfm.reduce((s, x) => s + x.value, 0);
  expect(total, JSON.stringify(rfm)).toBe(1);
});
