// Apple Wallet / Google Wallet against the running dev server (dev credentials from .env.local are enough):
// the signed .pkpass, the Google save link, the Apple web-service cycle (register → updated-since → pass → 304 →
// sync → 200 → unregister), the public strip image, the Google callback's forgery checks, and the buttons on the
// card page and the dashboard wallets page. API-level, so it runs in the desktop project only:
//   npx playwright test tests/e2e/wallet.spec.ts --project=desktop --trace off
// Creates a throw-away owner (@silah.test) and deletes it afterwards.
import { test, expect } from "@playwright/test";
import { createHash } from "crypto";
import { unzipSync } from "fflate";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "API-level checks run once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

test("pkpass, Google save link, Apple web service cycle, callback, buttons", async ({ page }) => {
  const request = page.request; // shares the browser context's cookies (the `request` fixture is isolated)
  const owner = await signUp(request, "wallet");
  // a fresh owner gets the onboarding dialog first (not what this test is about): mark it done
  await db.merchant.update({ where: { email: owner.email }, data: { onboarded: true } });
  const { card, cc } = await stampCardWithCustomer(request, { stampCount: 5 });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });

  // ---- Apple: a signed .pkpass whose manifest matches every file ----
  const a = await request.get(`/api/pass/${cc.serial}/apple`);
  expect(a.status(), await a.text().catch(() => "")).toBe(200);
  expect(a.headers()["content-type"]).toContain("application/vnd.apple.pkpass");
  const files = unzipSync(new Uint8Array(await a.body()));
  for (const n of ["pass.json", "manifest.json", "signature", "icon.png", "logo@2x.png", "strip@3x.png"]) expect(Object.keys(files), n).toContain(n);
  const manifest = JSON.parse(Buffer.from(files["manifest.json"]).toString()) as Record<string, string>;
  for (const [n, h] of Object.entries(manifest)) expect(createHash("sha1").update(Buffer.from(files[n])).digest("hex"), n).toBe(h);
  const pj = JSON.parse(Buffer.from(files["pass.json"]).toString());
  expect(pj.serialNumber).toBe(row.code);
  // the barcode carries the scan code since round 17C (the serial is the bearer key and stays out of it)
  expect(row.scanCode).toMatch(/^[A-Z2-9]{12}$/);
  expect(pj.barcodes[0].message).toBe(row.scanCode);
  expect(pj.webServiceURL).toMatch(/\/api\/wallet\/apple$/);
  expect(pj.storeCard.headerFields[0].value).toBe("0 من 5");

  // ---- Google: save link + public strip image ----
  const gj = await request.get(`/api/pass/${cc.serial}/google?json=1`);
  expect(gj.status()).toBe(200);
  const g = (await gj.json()) as { url: string };
  expect(g.url.startsWith("https://pay.google.com/gp/v/save/")).toBeTruthy();
  const strip = await request.get(`/api/wallet/img/${card.id}/strip.png?serial=${encodeURIComponent(row.code)}`);
  expect(strip.status()).toBe(200);
  expect(strip.headers()["content-type"]).toContain("image/png");
  // unchanged image → 304 on revalidation (Google and proxies re-fetch by ETag)
  const etag = strip.headers()["etag"];
  expect(etag).toMatch(/^"/);
  expect((await request.get(`/api/wallet/img/${card.id}/strip.png?serial=${encodeURIComponent(row.code)}`, { headers: { "if-none-match": etag } })).status()).toBe(304);

  // ---- Apple web service ----
  const passType = encodeURIComponent(pj.passTypeIdentifier as string);
  const token = (await db.customerCard.findUniqueOrThrow({ where: { id: cc.id }, select: { walletToken: true } })).walletToken;
  expect(token.length).toBeGreaterThanOrEqual(16);
  const auth = { authorization: `ApplePass ${token}` };
  const device = `E2E${Date.now()}`;
  const reg = `/api/wallet/apple/v1/devices/${device}/registrations/${passType}`;
  expect((await request.post(`${reg}/${row.code}`, { headers: auth, data: { pushToken: "e2e-push-token" } })).status()).toBe(201);
  expect((await request.post(`${reg}/${row.code}`, { headers: auth, data: { pushToken: "e2e-push-token" } })).status()).toBe(200);
  expect((await request.post(`${reg}/${row.code}`, { headers: { authorization: "ApplePass wrong" }, data: { pushToken: "x" } })).status()).toBe(401);
  const since = await request.get(`${reg}?passesUpdatedSince=0`);
  expect(since.status()).toBe(200);
  expect(((await since.json()) as { serialNumbers: string[] }).serialNumbers).toContain(row.code);
  const passUrl = `/api/wallet/apple/v1/passes/${passType}/${row.code}`;
  const p1 = await request.get(passUrl, { headers: auth });
  expect(p1.status()).toBe(200);
  const lastModified = p1.headers()["last-modified"];
  expect(lastModified).toBeTruthy();
  expect((await request.get(passUrl, { headers: { ...auth, "if-modified-since": lastModified } })).status()).toBe(304);
  // the first registration is the proof of an Apple install
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } })).installedVia).toBe("apple");

  // manual sync from the dashboard (merchant cookie): the pass version moves, so the conditional GET is 200 again
  // (a sync with a message is a consent-checked test push since round 31: tests/e2e/round31.spec.ts)
  await new Promise((r) => setTimeout(r, 1100)); // Last-Modified has whole-second resolution
  const sync = await request.post("/api/wallet/admin", { data: { serial: cc.serial } });
  expect(sync.status(), await sync.text()).toBe(200);
  const report = (await sync.json()) as { report: { apple?: { sent: number; failed: number } } };
  expect(report.report.apple, "APNs was attempted for the registered device").toBeTruthy();
  expect((await request.get(passUrl, { headers: { ...auth, "if-modified-since": lastModified } })).status()).toBe(200);
  expect((await request.delete(`${reg}/${row.code}`, { headers: auth })).status()).toBe(200);
  expect(await db.appleDeviceRegistration.count({ where: { customerCardId: cc.id } })).toBe(0);
  // round 35 (M4): the only iPhone unregistered, so the card is no longer «في Apple Wallet»
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } })).installedVia).toBe("");

  // Wallet's device log: a message naming the serial lands in the card's operations log
  expect((await request.post("/api/wallet/apple/v1/log", { data: { logs: [`[e2e] Get pass task (pass type ${pj.passTypeIdentifier}, serial number ${row.code}; device E2E) encountered error: Server response was malformed`, "unrelated line"] } })).status()).toBe(200);
  expect(await db.walletSyncLog.count({ where: { customerCardId: cc.id, action: "device-log" } })).toBe(1);

  // readiness checklist (offline): same list as `npm run wallet:preflight`
  const pf = await request.post("/api/wallet/admin", { data: { op: "preflight" } });
  expect(pf.status()).toBe(200);
  const pfj = (await pf.json()) as { items: { id: string; group: string; state: string }[]; ready: { apple: boolean; google: boolean }; live: boolean };
  expect(pfj.live).toBe(false);
  expect(pfj.items.map((i) => i.group)).toEqual(expect.arrayContaining(["apple", "google", "origin"]));
  expect(pfj.items.find((i) => i.id === "apple-chain")?.state).toBe("ok");
  expect(pfj.items.find((i) => i.id === "apple-issuer")?.state, "dev chain is flagged").toBe("warn");

  // ---- Google callback: forgeries never change the card ----
  expect((await request.post("/api/wallet/google/callback", { data: {} })).status()).toBe(400);
  const forged = await request.post("/api/wallet/google/callback", {
    data: { protocolVersion: "ECv2SigningOnly", signature: "AA==", intermediateSigningKey: { signedKey: "{}", signatures: ["AA=="] }, signedMessage: JSON.stringify({ objectId: "1.x", classId: "1.c", eventType: "save", expTimeMillis: Date.now() + 60_000, nonce: "e2e" }) },
  });
  expect([401, 503], "bad signature (401), or Google's key server unreachable (503)").toContain(forged.status());
  // the forgery changed nothing: still «» after the unregister above (round 35), never «google»
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } })).installedVia).toBe("");

  // ---- UI: both buttons on the card page (desktop), status cards on the dashboard page ----
  await page.goto(`/app/${cc.serial}`);
  await expect(page.locator('[data-wallet="apple"]')).toBeVisible();
  await expect(page.locator('[data-wallet="google"]')).toBeVisible();
  await page.goto("/dashboard/settings/wallets");
  await expect(page.locator('[data-wallet-status="apple"]')).toContainText(/مفعّل|شهادة تجريبية/);
  await expect(page.locator('[data-wallet-status="google"]')).toContainText(/مفعّل|مفتاح تجريبي/);
  // the readiness checks and the install command are for WALLET_ADMIN_EMAILS only (QA 2026-12-08 R4); a merchant sees the badges
  await expect(page.locator("[data-wallet-preflight]")).toHaveCount(0);
  await expect(page.getByText("wallet:install")).toHaveCount(0);
});
