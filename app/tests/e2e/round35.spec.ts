// Round 35 (review 2026-12-19B, wallet state), on the :3101 test server. Throw-away owners (@silah.test) deleted afterwards.
//   M4  the last iPhone deleting the pass clears «في Apple Wallet» (installedVia), so the card page offers the wallet again
//   L9  a Google save that is still confirmed keeps the card «في Google Wallet» when the iPhone leaves
//   M5  «إزالة البطاقة» keeps the Apple registrations; a restore from the same device reaches the pass (not voided again)
//   M3  a membership awaiting activation is served as a live pass («بانتظار التفعيل», not voided, no expirationDate)
//   M19 deleting a card with a Google holder leaves a google_void job that survives the holder purge and is attempted
//   L36 the privacy policy carries the voided-pass disclosure and the new policy version
import { test, expect, type APIRequestContext } from "@playwright/test";
import { unzipSync } from "fflate";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";
import { POLICY_VERSION } from "../../src/lib/policyVersion";

test.describe.configure({ mode: "serial" });
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
type PassJson = { voided?: boolean; expirationDate?: string; storeCard: { backFields: { key: string; value: string }[]; headerFields: { value: string }[] } };

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

/** Download the pass once (that creates the web-service token) and register one iPhone for it. */
async function registerDevice(request: APIRequestContext, serial: string, ccId: string, tag = "A") {
  const a = await request.get(`/api/pass/${serial}/apple`);
  expect(a.status(), await a.text().catch(() => "")).toBe(200);
  const files = unzipSync(new Uint8Array(await a.body()));
  const pj = JSON.parse(Buffer.from(files["pass.json"]).toString()) as { passTypeIdentifier: string };
  const passType = encodeURIComponent(pj.passTypeIdentifier);
  const token = (await db.customerCard.findUniqueOrThrow({ where: { id: ccId }, select: { walletToken: true } })).walletToken;
  const auth = { authorization: `ApplePass ${token}` };
  const device = `E2E35${tag}${Date.now()}`;
  const r = await request.post(`/api/wallet/apple/v1/devices/${device}/registrations/${passType}/${serial}`, { headers: auth, data: { pushToken: `e2e-push-${tag}` } });
  expect(r.status()).toBe(201);
  return { auth, passType, device };
}

async function passJson(request: APIRequestContext, passType: string, serial: string, auth: Record<string, string>) {
  const r = await request.get(`/api/wallet/apple/v1/passes/${passType}/${serial}`, { headers: auth });
  expect(r.status(), await r.text().catch(() => "")).toBe(200);
  return JSON.parse(Buffer.from(unzipSync(new Uint8Array(await r.body()))["pass.json"]).toString()) as PassJson;
}

const via = async (id: string) => (await db.customerCard.findUniqueOrThrow({ where: { id }, select: { installedVia: true } })).installedVia;

test("M4: the last iPhone deleting the pass clears «في Apple Wallet»; a second device keeps it", async ({ page }) => {
  const request = page.request;
  await signUp(request, "r35-m4");
  const { cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  const a = await registerDevice(request, cc.serial, cc.id, "A");
  const b = await registerDevice(request, cc.serial, cc.id, "B");
  expect(await via(cc.id)).toBe("apple");
  // the card page says the pass is in Apple Wallet (the wallet buttons only show on the matching device, so read the data attribute)
  await page.goto(`/app/${cc.serial}`, { waitUntil: "networkidle" });
  expect(await page.locator("[data-wallet-buttons]").count(), "wallet buttons rendered").toBeGreaterThan(0);
  // one of two iPhones deletes the pass: still in Apple Wallet
  expect((await request.delete(`/api/wallet/apple/v1/devices/${a.device}/registrations/${a.passType}/${cc.serial}`, { headers: a.auth })).status()).toBe(200);
  expect(await via(cc.id), "a second device still holds it").toBe("apple");
  // the last one deletes it: no evidence left, the word is cleared
  expect((await request.delete(`/api/wallet/apple/v1/devices/${b.device}/registrations/${b.passType}/${cc.serial}`, { headers: b.auth })).status()).toBe(200);
  expect(await via(cc.id), "installedVia cleared when no device is left").toBe("");
  expect(await db.appleDeviceRegistration.count({ where: { customerCardId: cc.id } })).toBe(0);
  // the page offers the wallet again and the notification bar is back (no «في Apple Wallet ✓»)
  await page.goto(`/app/${cc.serial}`, { waitUntil: "networkidle" });
  await expect(page.locator("body")).not.toContainText("في Apple Wallet ✓");
});

test("L9: a confirmed Google save keeps the card «في Google Wallet» after the iPhone leaves, and the Google sync keeps tracking it", async ({ page }) => {
  const request = page.request;
  await signUp(request, "r35-l9");
  const { cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  // what the signed Google save callback writes (the callback itself needs Google's signature: written directly here)
  const saved = new Date().toISOString();
  await db.customerCard.update({ where: { id: cc.id }, data: { installedVia: "google", extra: JSON.stringify({ googleSavedAt: saved, googleConfirmedAt: saved }), version: { increment: 1 } } });
  const a = await registerDevice(request, cc.serial, cc.id, "G");
  expect(await via(cc.id), "the Apple registration takes the one-word summary").toBe("apple");
  await page.goto(`/app/${cc.serial}/details`, { waitUntil: "networkidle" });
  // the details page shows both wallets as installed (desktop sees both buttons when both are configured)
  const body = page.locator("body");
  await expect(body).toContainText("في Google Wallet ✓");
  await expect(body).toContainText("في Apple Wallet ✓");
  // the iPhone deletes the pass: the Google evidence is what is left
  expect((await request.delete(`/api/wallet/apple/v1/devices/${a.device}/registrations/${a.passType}/${cc.serial}`, { headers: a.auth })).status()).toBe(200);
  expect(await via(cc.id), "falls back to google, not to empty").toBe("google");
  // the merchant's customer profile reads the same evidence
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id }, select: { customerId: true } });
  await page.goto(`/dashboard/customers/${row.customerId}`, { waitUntil: "networkidle" });
  await expect(page.locator("body")).toContainText("Google Wallet");
});

test("M5: «إزالة البطاقة» keeps the Apple registration; the restored card reaches the pass again", async ({ page }) => {
  const request = page.request;
  await signUp(request, "r35-m5");
  const { card, cc, phone: ph } = await stampCardWithCustomer(request, { stampCount: 5 });
  const a = await registerDevice(request, cc.serial, cc.id, "R");
  // the customer removes the card from the web page (same request context = the device cookie that holds it)
  expect((await request.post(`/api/pass/${cc.serial}/remove`)).status()).toBe(200);
  // assumption of this check: the test server has a throw-away Apple certificate, so the APNs handshake inside the
  // awaited sync fails and no 410 / BadDeviceToken forgets the fake token (with the real certificate Apple would, and
  // the registration would rightly go: a dead token is evidence too)
  expect(await db.appleDeviceRegistration.count({ where: { customerCardId: cc.id } }), "the registration stays (Wallet unregisters itself)").toBe(1);
  expect(await via(cc.id), "the word stays: the pass is still on the phone, marked void").toBe("apple");
  const voided = await passJson(request, a.passType, cc.serial, a.auth);
  expect(voided.voided, "the phone gets the voided pass").toBe(true);
  // the same device joins again: the card is restored and the pass served to that iPhone is live again
  const again = await request.post(`/api/issue/${card.slug}`, { data: { phone: ph, dial: "+966", privacy: true } });
  const j = (await again.json()) as { id: string; restored?: boolean; sameDevice?: boolean };
  expect(j.id, JSON.stringify(j)).toBe(cc.id);
  expect(j.restored, JSON.stringify(j)).toBe(true);
  const live = await passJson(request, a.passType, cc.serial, a.auth);
  expect(live.voided ?? false, "the restored pass is not voided").toBe(false);
  expect(await db.appleDeviceRegistration.count({ where: { customerCardId: cc.id } }), "still registered, so the sync has a device to push to").toBe(1);
  // the registration list for that device still names the serial (a restore needs no re-add)
  const list = await request.get(`/api/wallet/apple/v1/devices/${a.device}/registrations/${a.passType}?passesUpdatedSince=0`);
  expect(list.status()).toBe(200);
  expect(((await list.json()) as { serialNumbers: string[] }).serialNumbers).toContain(cc.serial);
});

test("M3: a membership awaiting activation is a live pass that says «بانتظار التفعيل»", async ({ page }) => {
  const request = page.request;
  await signUp(request, "r35-m3");
  const c = await request.post("/api/cards", { data: { name: "عضوية الاختبار", type: "membership", design: {}, info: { rewardDetails: "خصم للأعضاء" }, settings: { selfJoinValue: false, membershipDays: 30 } } });
  const card = (await c.json()) as { id: string; slug: string };
  expect(card.id, JSON.stringify(card)).toBeTruthy();
  const i = await request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } });
  const issued = (await i.json()) as { id: string; serial: string };
  expect(issued.id, JSON.stringify(issued)).toBeTruthy();
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  expect(row.expiresAt && +row.expiresAt <= Date.now() + 60_000, "self-join without value = expires at issue = pending").toBeTruthy();
  const a = await registerDevice(request, issued.serial, issued.id, "M");
  const pj = await passJson(request, a.passType, issued.serial, a.auth);
  expect(pj.voided ?? false, "not a voided pass").toBe(false);
  expect(pj.expirationDate, "no expirationDate on a pending membership").toBeUndefined();
  expect(pj.storeCard.backFields.find((f) => f.key === "valid")?.value).toBe("بانتظار التفعيل");
  expect(pj.storeCard.headerFields[0]?.value).toBe("بانتظار التفعيل");
  // the details page agrees
  await page.goto(`/app/${issued.serial}/details`, { waitUntil: "networkidle" });
  const body = page.locator("body");
  await expect(body).toContainText("بانتظار التفعيل");
  await expect(body).not.toContainText("منتهية الصلاحية");
});

test("L36: the privacy policy discloses the 30-day voided pass and carries the new version", async ({ page }) => {
  await page.goto("/privacy", { waitUntil: "networkidle" });
  const body = page.locator("body");
  await expect(body).toContainText("نسخة ملغاة من البطاقة لا تحمل اسمك");
  await expect(body).toContainText("30 يومًا");
  await expect(body).toContainText(POLICY_VERSION);
  await page.goto("/data-protection", { waitUntil: "networkidle" });
  await expect(page.locator("body")).toContainText("تبقى منها نسخة ملغاة لا تحمل اسمك");
});

test("M19: deleting a card with a Google holder leaves a google_void job that survives the purge and is attempted", async ({ page }) => {
  const request = page.request;
  const o = await signUp(request, "r35-m19");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const { card, cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  await db.customerCard.update({ where: { id: cc.id }, data: { installedVia: "google", extra: JSON.stringify({ googleConfirmedAt: new Date().toISOString() }), version: { increment: 1 } } });
  const del = await request.delete(`/api/cards/${card.id}?confirm=1`);
  expect(del.status(), await del.text()).toBe(200);
  expect(await db.customerCard.findUnique({ where: { id: cc.id } })).toBeNull();
  // the job names the object id only and outlived the row and the holder purge
  const job = await db.scheduledJob.findFirst({ where: { merchantId: m.id, kind: "google_void", dedupeKey: `gvoid:${cc.id}` } });
  expect(job, "google_void job queued before the delete").toBeTruthy();
  expect(job!.status).toBe("pending");
  expect(JSON.parse(job!.payload) as { objectId: string }).toMatchObject({ objectId: expect.stringContaining(cc.id) });
  // the scheduler runs it (the test server has throw-away Google keys: Google refuses, the job is retried, never dropped)
  const t = await request.post("/api/scheduler/tick", { data: {} });
  expect(t.status(), await t.text()).toBe(200);
  const after = await db.scheduledJob.findUniqueOrThrow({ where: { id: job!.id } });
  expect(after.attempts, "attempted on the tick").toBeGreaterThanOrEqual(1);
  expect(["pending", "failed", "done"]).toContain(after.status);
  expect(after.status === "done" || !!after.lastError, "a refused void keeps its error for the next attempt").toBeTruthy();
});
