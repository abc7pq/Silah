// Round 8, customer side: one browser push endpoint held by cards of two merchants, the card's change-token poll
// (GET /api/pass/{serial}/version) and the «التثبيت عبر رابط مشارك» toggle enforced on /api/issue.
// API-level, desktop project only. Throw-away owners (@silah.test) are deleted with everything they own.
import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const key = (n: number) => Array.from({ length: n }, (_, i) => B64[(i * 7 + n) % 64]).join("");
// a valid-looking subscription: loopback is accepted as a push service outside production (nothing real is contacted,
// the welcome push fails fast and only counts a failure on the row)
const subscription = (tag: string) => ({ endpoint: `https://127.0.0.1:9/sub/${tag}`, keys: { p256dh: key(87), auth: key(22) } });

async function card(req: APIRequestContext, data: Record<string, unknown> = {}) {
  const r = await req.post("/api/cards", { data: { name: "بطاقة القهوة", type: "stamp", design: { stampCount: 5 }, ...data } });
  const c = (await r.json()) as { id: string; slug: string };
  expect(c.slug, JSON.stringify(c)).toBeTruthy();
  return c;
}
async function issue(req: APIRequestContext, slug: string, data: Record<string, unknown>) {
  const r = await req.post(`/api/issue/${slug}`, { data: { dial: "+966", privacy: true, ...data } });
  return { status: r.status(), body: (await r.json()) as Record<string, unknown> };
}
const sub = (req: APIRequestContext, serial: string, tag: string) => req.post(`/api/pass/${serial}/subscribe`, { data: { subscription: subscription(tag) } });

test("one browser endpoint, cards of two merchants: both keep their subscription; opting out of one keeps the other", async ({ page }) => {
  // merchant A signs up in the test's own context, merchant B in a second one (one dashboard session per context)
  await signUp(page.request, "r8-push-a");
  const a = await card(page.request);
  const ownerB = await request.newContext({ baseURL: BASE });
  await signUp(ownerB, "r8-push-b", "ريم العتيبي", "مخبز الاختبار");
  const b = await card(ownerB, { name: "بطاقة المخبز" });
  // the customer's phone: one context = one browser, holding a card of each merchant
  const customer = await request.newContext({ baseURL: BASE });
  const p = phone();
  const ia = await issue(customer, a.slug, { phone: p });
  const ib = await issue(customer, b.slug, { phone: p });
  expect(ia.status, JSON.stringify(ia.body)).toBe(200);
  expect(ib.status, JSON.stringify(ib.body)).toBe(200);
  const sa = String(ia.body.serial);
  const sb = String(ib.body.serial);

  // the browser has ONE push endpoint per origin: the same subscription is sent for both cards
  expect((await sub(customer, sa, "shared")).status()).toBe(200);
  expect((await sub(customer, sb, "shared")).status()).toBe(200);
  const endpoint = subscription("shared").endpoint;
  const rows = await db.pushSubscription.findMany({ where: { endpoint }, select: { customerCardId: true } });
  const ccA = await db.customerCard.findUniqueOrThrow({ where: { code: sa } });
  const ccB = await db.customerCard.findUniqueOrThrow({ where: { code: sb } });
  // one row per card (before round 8 the second opt-in moved the single row to card B while A stayed «opted in»)
  expect(rows.map((r) => r.customerCardId).sort()).toEqual([ccA.id, ccB.id].sort());
  expect([ccA.pushOptIn, ccB.pushOptIn]).toEqual([true, true]);
  // subscribing the same device to the same card again is an update, never a second row
  expect((await sub(customer, sa, "shared")).status()).toBe(200);
  expect(await db.pushSubscription.count({ where: { customerCardId: ccA.id } })).toBe(1);

  // the customer turns notifications off on card A: card B keeps the device, and the browser must stay subscribed
  const del = await customer.delete(`/api/pass/${sa}/subscribe`, { data: { endpoint } });
  expect(del.status()).toBe(200);
  const out = (await del.json()) as { removed: number; keep: boolean; pushOptIn: boolean };
  expect(out).toMatchObject({ removed: 1, keep: true, pushOptIn: false });
  expect(await db.pushSubscription.count({ where: { customerCardId: ccA.id } })).toBe(0);
  expect(await db.pushSubscription.count({ where: { customerCardId: ccB.id } })).toBe(1);
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: ccA.id } })).pushOptIn).toBe(false);
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: ccB.id } })).pushOptIn).toBe(true);
  // and off on card B too: last card on this device → the browser may unsubscribe
  const del2 = (await (await customer.delete(`/api/pass/${sb}/subscribe`, { data: { endpoint } })).json()) as { keep: boolean; pushOptIn: boolean };
  expect(del2).toMatchObject({ keep: false, pushOptIn: false });
  await customer.dispose();
  await ownerB.dispose();
});

test("GET /api/pass/{serial}/version: a stable token that moves after a scanner stamp; unknown serial → 404", async ({ page }) => {
  await signUp(page.request, "r8-version");
  const c = await card(page.request);
  const { status, body } = await issue(page.request, c.slug, { phone: phone() });
  expect(status, JSON.stringify(body)).toBe(200);
  const serial = String(body.serial);
  const read = async () => {
    const r = await page.request.get(`/api/pass/${serial}/version`);
    expect(r.status()).toBe(200);
    expect(r.headers()["cache-control"]).toContain("no-store");
    const j = (await r.json()) as { v?: unknown };
    expect(typeof j.v).toBe("string");
    expect(String(j.v).length).toBeGreaterThan(0);
    return String(j.v);
  };
  const v0 = await read();
  expect(await read()).toBe(v0); // nothing happened: same token (the page does not re-render)
  // the owner's dashboard session also works the scanner: one stamp
  const scan = await page.request.post("/api/scanner/action", { data: { id: String(body.id), action: "add", qty: 1, requestId: `r8v_${Date.now()}` } });
  expect(((await scan.json()) as { ok?: boolean }).ok, await scan.text()).toBeTruthy();
  expect(await read()).not.toBe(v0);
  // unknown / malformed serials
  expect((await page.request.get("/api/pass/000000-000-000/version")).status()).toBe(404);
  expect((await page.request.get("/api/pass/%25/version")).status()).toBe(404);
});

test("installViaLink off: a join through a share link (ref) is a 403; the merchant's own link and the default card still work", async ({ page }) => {
  await signUp(page.request, "r8-share");
  const off = await card(page.request, { name: "بطاقة بلا مشاركة", settings: { installViaLink: false } });
  const dflt = await card(page.request, { name: "بطاقة عادية" });
  const row = await db.card.findUniqueOrThrow({ where: { id: off.id } });
  expect((JSON.parse(row.settings) as { installViaLink?: boolean }).installViaLink).toBe(false);

  // the merchant's own join link (no ref) is unaffected
  const first = await issue(page.request, off.slug, { phone: phone() });
  expect(first.status, JSON.stringify(first.body)).toBe(200);
  const referrer = await db.customerCard.findUniqueOrThrow({ where: { code: String(first.body.serial) } });
  expect(referrer.refCode).toBeTruthy();
  // a friend opening that customer's share link: refused, and nothing is issued
  const friend = await request.newContext({ baseURL: BASE });
  const before = await db.customerCard.count({ where: { cardId: off.id } });
  const refused = await issue(friend, off.slug, { phone: phone(), ref: referrer.refCode });
  expect(refused.status).toBe(403);
  expect(String(refused.body.error)).toBe("المشاركة بالرابط غير مفعّلة لهذه البطاقة");
  expect(await db.customerCard.count({ where: { cardId: off.id } })).toBe(before);
  // an empty ref (the plain link rendered with "?ref=") is not a share link
  expect((await issue(friend, off.slug, { phone: phone(), ref: "" })).status).toBe(200);

  // default card (installViaLink unset = on): the share link joins as before
  const d1 = await issue(page.request, dflt.slug, { phone: phone() });
  expect(d1.status, JSON.stringify(d1.body)).toBe(200);
  const dRef = await db.customerCard.findUniqueOrThrow({ where: { code: String(d1.body.serial) } });
  const ok = await issue(friend, dflt.slug, { phone: phone(), ref: dRef.refCode });
  expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  expect((await db.customerCard.findUniqueOrThrow({ where: { code: String(ok.body.serial) } })).referredById).toBe(dRef.id);
  await friend.dispose();
});
