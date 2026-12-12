// Wallet pass lifecycle against the running dev server (dev credentials from .env.local are enough): the Apple web
// service refuses malformed device ids / push tokens, deleting a card voids its passes in wallets first, and the
// scheduler re-syncs a pass whose stamps expired (stamp life). API-level, so it runs in the desktop project only:
//   npx playwright test tests/e2e/wallet-lifecycle.spec.ts --project=desktop --trace off
// Creates throw-away owners (@silah.test) and deletes them afterwards.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { unzipSync } from "fflate";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

/** Download the pass once (that creates the web-service token) and register one iPhone for it. */
async function registerDevice(request: APIRequestContext, serial: string, ccId: string) {
  const a = await request.get(`/api/pass/${serial}/apple`);
  expect(a.status(), await a.text().catch(() => "")).toBe(200);
  const files = unzipSync(new Uint8Array(await a.body()));
  const pj = JSON.parse(Buffer.from(files["pass.json"]).toString()) as { passTypeIdentifier: string };
  const passType = encodeURIComponent(pj.passTypeIdentifier);
  const token = (await db.customerCard.findUniqueOrThrow({ where: { id: ccId }, select: { walletToken: true } })).walletToken;
  const auth = { authorization: `ApplePass ${token}` };
  const device = `E2EL${Date.now()}`;
  const r = await request.post(`/api/wallet/apple/v1/devices/${device}/registrations/${passType}/${serial}`, { headers: auth, data: { pushToken: "e2e-push-token" } });
  expect(r.status()).toBe(201);
  return { auth, passType, device };
}

test("the Apple web service refuses malformed device ids and push tokens", async ({ page }) => {
  const request = page.request;
  await signUp(request, "wlife-reg");
  const { cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  const { auth, passType } = await registerDevice(request, cc.serial, cc.id);
  const base = "/api/wallet/apple/v1/devices";
  const fresh = () => `E2EOK${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  expect((await request.post(`${base}/bad%20device%21/registrations/${passType}/${cc.serial}`, { headers: auth, data: { pushToken: "ok-token" } })).status()).toBe(400);
  expect((await request.post(`${base}/${fresh()}/registrations/${passType}/${cc.serial}`, { headers: auth, data: { pushToken: "has spaces" } })).status()).toBe(400);
  expect((await request.post(`${base}/${fresh()}/registrations/${passType}/${cc.serial}`, { headers: auth, data: { pushToken: "x".repeat(300) } })).status()).toBe(400);
  expect((await request.post(`${base}/${fresh()}/registrations/${passType}/${cc.serial}`, { headers: auth, data: {} })).status()).toBe(400);
  expect((await request.delete(`${base}/bad%20device/registrations/${passType}/${cc.serial}`, { headers: auth })).status()).toBe(400);
  // nothing above was stored; the valid registration is still the only one
  expect(await db.appleDeviceRegistration.count({ where: { customerCardId: cc.id } })).toBe(1);
});

test("deleting a card voids its passes in wallets first", async ({ page }) => {
  const request = page.request;
  await signUp(request, "wlife-del");
  const { card, cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  const { auth, passType, device } = await registerDevice(request, cc.serial, cc.id);
  // the card is still inactive (test mode), so the delete only needs the confirm count
  const del = await request.delete(`/api/cards/${card.id}?confirm=1`);
  expect(del.status(), await del.text()).toBe(200);
  const j = (await del.json()) as { ok: boolean; deletedCustomerCards: number; voidedPasses: number };
  expect(j.deletedCustomerCards).toBe(1);
  expect(j.voidedPasses, "the registered pass was voided before the rows went").toBe(1);
  expect(await db.customerCard.findUnique({ where: { id: cc.id } })).toBeNull();
  expect((await request.get(`/api/pass/${cc.serial}/apple`)).status()).toBe(404);
  // round 17C: the iPhone that asks after the delete still gets the pass, marked void, without the customer's name
  const list = await request.get(`/api/wallet/apple/v1/devices/${device}/registrations/${passType}?passesUpdatedSince=0`);
  expect(list.status()).toBe(200);
  expect(((await list.json()) as { serialNumbers: string[] }).serialNumbers).toContain(cc.serial);
  const voided = await request.get(`/api/wallet/apple/v1/passes/${passType}/${cc.serial}`, { headers: auth });
  expect(voided.status()).toBe(200);
  const vj = JSON.parse(Buffer.from(unzipSync(new Uint8Array(await voided.body()))["pass.json"]).toString()) as { voided?: boolean };
  expect(vj.voided).toBe(true);
  // removing it from the phone forgets the device, and with no device left the record goes
  expect((await request.delete(`/api/wallet/apple/v1/devices/${device}/registrations/${passType}/${cc.serial}`, { headers: auth })).status()).toBe(200);
  expect(await db.voidedPass.count({ where: { serial: cc.serial } })).toBe(0);
});

test("the scheduler re-syncs a wallet pass whose stamps expired", async ({ page }) => {
  const request = page.request;
  await signUp(request, "wlife-life");
  const { card, cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  const row = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  // stamp life 1 day; one stamp earned 2 days ago; the pass was last synced 3 days ago, when that stamp was still valid
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...(JSON.parse(row.settings || "{}") as object), stampLifeDays: 1 }) } });
  await registerDevice(request, cc.serial, cc.id);
  const day = 864e5;
  await db.transaction.create({
    data: { merchantId: row.merchantId, customerCardId: cc.id, kind: "stamp", amount: 1, balance: 1, device: "scanner", test: true, createdAt: new Date(Date.now() - 2 * day) },
  });
  await db.customerCard.update({ where: { id: cc.id }, data: { stamps: 1, walletUpdatedAt: new Date(Date.now() - 3 * day) } });

  const t1 = await request.post("/api/scheduler/tick", { data: {} });
  expect(t1.status(), await t1.text()).toBe(200);
  expect(((await t1.json()) as { result: { stampRefresh: number } }).result.stampRefresh).toBe(1);
  const after = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id }, select: { walletUpdatedAt: true } });
  expect(after.walletUpdatedAt.getTime(), "the pass version moved forward").toBeGreaterThan(Date.now() - 60_000);

  // nothing else expired since that sync: the next tick leaves the pass alone
  const t2 = await request.post("/api/scheduler/tick", { data: {} });
  expect(((await t2.json()) as { result: { stampRefresh: number } }).result.stampRefresh).toBe(0);
});
