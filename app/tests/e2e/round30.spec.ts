// Round 30: the larger group of the 2026-12-19 flow review (docs/PLAN-2026-12-REVIEW-LARGER.md): L5, L2, M2, L7, M6, M7.
// L8 (wallet wait) is a unit test (tests/unit/round30.test.ts).
import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { unzipSync } from "fflate";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
let seq = 0;
// the undo checks that an operation came from this device: its requestId starts with "<deviceId>_" (8–24 letters / digits)
const DEVICE = "r30device";
const rid = (t: string) => `${DEVICE}_${t}${Date.now()}${seq++}`;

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

test("L5: the kiosk records nothing on a points card; a stamp card still works", async ({ page }) => {
  await signUp(page.request, "r30-kiosk");
  const pts = await card(page.request, { name: "نقاط", type: "reward", design: {}, info: { rewardDetails: "هدية" } });
  const p = await issue(page.request, pts.slug, { phone: phone() });
  const r = await page.request.post("/api/scanner/action", { data: { id: p.id, action: "add", qty: 1, device: "kiosk", purchase: 50, requestId: rid("k1") } });
  expect(r.status()).toBe(403);
  expect((await r.json()).error).toContain("الكشك");
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: p.id } })).points).toBe(0);

  const { cc } = await stampCardWithCustomer(page.request, { stampCount: 5 });
  const ok = await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, device: "kiosk", requestId: rid("k2") } });
  expect(ok.status(), await ok.text()).toBe(200);
});

test("L2: a test card cannot be paused straight away, nor go back to test; the normal path works", async ({ page }) => {
  await signUp(page.request, "r30-status");
  const c = await card(page.request, { name: "أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } });
  const post = (status: string) => page.request.post(`/api/cards/${c.id}/status`, { data: { status } });
  expect((await post("paused")).status()).toBe(400);
  expect((await db.card.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("inactive");
  expect((await post("active")).status()).toBe(200);
  expect((await post("inactive")).status()).toBe(400);
  expect((await post("paused")).status()).toBe(200);
  expect((await post("active")).status()).toBe(200);
  expect((await db.card.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("active");
});

test("M2: the card type is fixed once a card was issued (the builder shows it locked)", async ({ page }) => {
  const o = await signUp(page.request, "r30-type");
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const base = { name: "أختام", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } };
  const empty = await card(page.request, { ...base, type: "stamp" });
  // no customer yet: the type can still change
  expect((await page.request.put(`/api/cards/${empty.id}`, { data: { ...base, type: "reward" } })).status()).toBe(200);
  expect((await db.card.findUniqueOrThrow({ where: { id: empty.id } })).type).toBe("reward");

  const c = await card(page.request, { ...base, type: "stamp" });
  await issue(page.request, c.slug, { phone: phone() }); // a test card counts (owner)
  const r = await page.request.put(`/api/cards/${c.id}`, { data: { ...base, type: "reward" } });
  expect(r.status()).toBe(409);
  expect((await r.json()).code).toBe("type_locked");
  expect((await db.card.findUniqueOrThrow({ where: { id: c.id } })).type).toBe("stamp");

  await page.goto(`/dashboard/cards/${c.id}/edit?step=type`);
  await expect(page.getByTestId("type-hint")).toContainText("لا يمكن تغيير نوع البطاقة");
  await expect(page.locator('[data-type="reward"]')).toBeDisabled();
  await expect(page.locator('[data-type="stamp"]')).toHaveAttribute("aria-checked", "true");
});

test("L7: a first visit that paid the referral rewards cannot be undone; a plain visit can", async ({ page }) => {
  await signUp(page.request, "r30-undo");
  const c = await card(page.request, {
    name: "بطاقة الإحالة", type: "stamp", design: { stampCount: 8 },
    info: { rewardDetails: "مشروب مجاني", referral: { enabled: true, referrer: 2, newcomer: 1, trigger: "first_visit" } },
  });
  const referrer = await issue(page.request, c.slug, { phone: phone() });
  const friendCtx = await request.newContext({ baseURL: BASE });
  const friend = await issue(friendCtx, c.slug, { phone: phone(), ref: referrer.refCode });
  await friendCtx.dispose();
  expect(friend.referredById).toBe(referrer.id);

  const deviceId = DEVICE;
  const first = await (await page.request.post("/api/scanner/action", { data: { id: friend.id, action: "add", qty: 1, requestId: rid("v1") } })).json();
  expect(first.ok, JSON.stringify(first)).toBeTruthy();
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: referrer.id } })).stamps).toBe(2);
  const rv = await page.request.post("/api/scanner/reverse", { data: { txId: first.txId, deviceId } });
  expect(rv.status()).toBe(409);
  expect((await rv.json()).error).toContain("مكافأة إحالة");
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: referrer.id } })).stamps).toBe(2);
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: friend.id } })).stamps).toBe(2);

  // the referrer's own plain visit is undone as before
  const plain = await (await page.request.post("/api/scanner/action", { data: { id: referrer.id, action: "add", qty: 1, requestId: rid("v2") } })).json();
  expect(plain.ok, JSON.stringify(plain)).toBeTruthy();
  const back = await page.request.post("/api/scanner/reverse", { data: { txId: plain.txId, deviceId } });
  expect(back.status(), await back.text()).toBe(200);
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: referrer.id } })).stamps).toBe(2);
});

test("M6: a removed card stays removed when its pass registers on an iPhone", async ({ page }) => {
  await signUp(page.request, "r30-apple");
  const { cc } = await stampCardWithCustomer(page.request);
  const a = await page.request.get(`/api/pass/${cc.serial}/apple`);
  expect(a.status()).toBe(200);
  const pj = JSON.parse(Buffer.from(unzipSync(new Uint8Array(await a.body()))["pass.json"]).toString()) as { passTypeIdentifier: string };
  await db.customerCard.update({ where: { id: cc.id }, data: { status: "removed", installedVia: "" } });
  const token = (await db.customerCard.findUniqueOrThrow({ where: { id: cc.id }, select: { walletToken: true } })).walletToken;
  const r = await page.request.post(`/api/wallet/apple/v1/devices/E2ER30${Date.now()}/registrations/${encodeURIComponent(pj.passTypeIdentifier)}/${cc.serial}`, {
    headers: { authorization: `ApplePass ${token}` },
    data: { pushToken: "e2e-push-token" },
  });
  expect([200, 201]).toContain(r.status());
  const after = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  expect(after.status).toBe("removed");
});

test("M7: a join whose answer was lost: the retry with the same key gets the same card; another key gets the privacy answer", async ({ page }) => {
  await signUp(page.request, "r30-join");
  const c = await card(page.request, { name: "أختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } });
  const tel = phone();
  const key = `r30key${Date.now()}abcdefghijkl`;
  // the customer's phone, a fresh browser with no cookies
  const phoneCtx = await request.newContext({ baseURL: BASE });
  const body = { phone: tel, name: "سارة", dial: "+966", privacy: true };
  const first = await phoneCtx.post(`/api/issue/${c.slug}`, { data: { ...body, joinKey: key } });
  const j1 = (await first.json()) as { serial: string };
  expect(first.status(), JSON.stringify(j1)).toBe(200);
  await phoneCtx.dispose();

  // the answer (and its cookie) never arrived: a new context = no device cookie
  const retryCtx = await request.newContext({ baseURL: BASE });
  const again = await retryCtx.post(`/api/issue/${c.slug}`, { data: { ...body, joinKey: key } });
  const j2 = (await again.json()) as { serial: string; retried?: boolean };
  expect(again.status(), JSON.stringify(j2)).toBe(200);
  expect(j2.serial).toBe(j1.serial);
  expect(j2.retried).toBe(true);
  expect(again.headers()["set-cookie"] ?? "").toContain(j1.serial); // this device holds the card again
  await retryCtx.dispose();

  // someone else typing the same number with another key learns nothing
  const otherCtx = await request.newContext({ baseURL: BASE });
  const other = await otherCtx.post(`/api/issue/${c.slug}`, { data: { ...body, joinKey: `${key}zz` } });
  const j3 = (await other.json()) as { serial?: string; duplicate?: boolean };
  expect(other.status()).toBe(409);
  expect(j3.serial).toBeUndefined();
  expect(j3.duplicate).toBe(true);
  await otherCtx.dispose();
  expect(await db.customerCard.count({ where: { cardId: c.id } })).toBe(1);
});
