// Round 29: the small items of the 2026-12-19 flow review (docs/REVIEW-2026-12-19-FLOWS.md: L1, L9, L11, L12, L14, L16).
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { test, expect, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
/** sha256 like lib/subscriptions codeHash (that module is server-only) */
const codeHash = (body: string) => createHash("sha256").update(`silah-code:${body}`).digest("hex");
const tick = (merchantId: string) => {
  const r = spawnSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/tick-merchant.ts", merchantId], { cwd: process.cwd(), encoding: "utf8", shell: true, timeout: 90_000 });
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}`.slice(-2000) };
};
async function owner(page: Page, tag: string) {
  const o = await signUp(page.request, tag);
  // a fresh owner gets the welcome dialog first (not what these tests are about)
  return db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
}

test("L1: adding a customer on a paused card issues nothing and says the card is paused", async ({ page }) => {
  await owner(page, "r29-paused");
  const c = await page.request.post("/api/cards", { data: { name: "بطاقة موقوفة", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "قهوة" } } });
  const card = (await c.json()) as { id: string };
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  await page.goto("/dashboard/customers");
  await page.getByRole("button", { name: "إضافة عملاء" }).click();
  await page.locator("#ac-name").fill("عميل");
  await page.locator("#ac-phone").fill(phone());
  // since round 32 the picker shows the paused card as «موقوفة مؤقتًا» and does not let it be chosen (the server refusal
  // from round 29 stays behind it)
  const opt = page.locator(`#ac-card option[value="${card.id}"]`);
  await expect(opt).toBeDisabled();
  await expect(opt).toHaveText(/موقوفة مؤقتًا/);
  await page.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect(page.getByText("تمت إضافة")).toBeVisible();
  expect(await db.customerCard.count({ where: { cardId: card.id } })).toBe(0);
});

test("L11: a share link on a card that refuses shared installs says so before the form; L16: a campaign link's stamps replace the card's", async ({ page }) => {
  await owner(page, "r29-share");
  const c = await page.request.post("/api/cards", {
    data: { name: "بطاقة أختام", type: "stamp", design: { stampCount: 10 }, info: { rewardDetails: "قهوة" }, settings: { welcomeStamps: 1, installViaLink: false, utmLinks: [{ source: "ig", welcomeStamps: 3, expiryDays: 0 }, { source: "tw", welcomeStamps: -1, expiryDays: 0 }] } },
  });
  const card = (await c.json()) as { id: string; slug: string };
  const issue = async (source?: string) => {
    const r = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true, ...(source ? { utm: { source } } : {}) } });
    const j = (await r.json()) as { id: string };
    expect(j.id, JSON.stringify(j)).toBeTruthy();
    return (await db.customerCard.findUniqueOrThrow({ where: { id: j.id } })).stamps;
  };
  expect(await issue()).toBe(1); // the card's own welcome stamps
  expect(await issue("ig")).toBe(3); // the link's 3 replace the card's 1 (it was 4)
  expect(await issue("tw")).toBe(1); // «افتراضي البطاقة»

  const refCode = (await db.customerCard.findFirstOrThrow({ where: { cardId: card.id }, select: { refCode: true } })).refCode;
  await page.goto(`/join/${card.slug}?ref=${refCode}`);
  await expect(page.getByRole("alert")).toContainText("رابط مشاركة");
  await expect(page.getByText("دعاك")).toHaveCount(0);
  await expect(page.locator("form")).toHaveCount(0);
  // the shop's own link still opens the form
  await page.goto(`/join/${card.slug}`);
  await expect(page.locator("form").first()).toBeVisible();
  await expect(page.getByText("رابط مشاركة")).toHaveCount(0);
});

test("L16: two Apple registrations of one device at the same moment: no 500", async ({ page }) => {
  await owner(page, "r29-apple");
  const { cc } = await stampCardWithCustomer(page.request);
  const a = await page.request.get(`/api/pass/${cc.serial}/apple`);
  expect(a.status()).toBe(200);
  const pj = JSON.parse(Buffer.from(unzipSync(new Uint8Array(await a.body()))["pass.json"]).toString()) as { passTypeIdentifier: string };
  const token = (await db.customerCard.findUniqueOrThrow({ where: { id: cc.id }, select: { walletToken: true } })).walletToken;
  const url = `/api/wallet/apple/v1/devices/E2ER29${Date.now()}/registrations/${encodeURIComponent(pj.passTypeIdentifier)}/${cc.serial}`;
  const both = await Promise.all([0, 1, 2].map(() => page.request.post(url, { headers: { authorization: `ApplePass ${token}` }, data: { pushToken: "e2e-push-token" } })));
  const codes = both.map((r) => r.status()).sort();
  expect(codes.every((s) => s === 200 || s === 201), codes.join(",")).toBeTruthy();
  expect(await db.appleDeviceRegistration.count({ where: { customerCardId: cc.id } })).toBe(1);
});

test("L16: «إرسال الآن» clicked twice sends the message once", async ({ page }) => {
  const m = await owner(page, "r29-twice");
  const { card, cc } = await stampCardWithCustomer(page.request);
  await db.card.update({ where: { id: card.id }, data: { status: "active" } });
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { marketing: true } });

  await page.goto("/dashboard/messages/push");
  await page.locator("#push-card").selectOption(card.id);
  await page.locator("#push-text").fill("رسالة مرة واحدة");
  await page.getByTestId("push-send").click();
  const [req] = await Promise.all([
    page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]),
    page.getByRole("button", { name: "إرسال الآن", exact: true }).click(),
  ]);
  await expect(page.getByText("بدأ إرسال الإشعار")).toBeVisible();
  const h = req.headers();
  const headers: Record<string, string> = { "next-action": h["next-action"], accept: h["accept"] ?? "text/x-component", "content-type": h["content-type"] ?? "text/plain;charset=UTF-8" };
  if (h["next-router-state-tree"]) headers["next-router-state-tree"] = h["next-router-state-tree"];
  // the same call twice more at once (a double click): still one message
  const again = await Promise.all([0, 1].map(() => page.request.post(req.url(), { headers, data: req.postData() ?? "" })));
  expect(again.every((r) => r.status() === 200), again.map((r) => r.status()).join(",")).toBeTruthy();
  expect(await db.pushMessage.count({ where: { merchantId: m.id, message: "رسالة مرة واحدة" } })).toBe(1);
});

test("L16: a code redeemed on an account with no end date keeps it without an end", async ({ page }) => {
  const m = await owner(page, "r29-noend");
  await db.merchant.update({ where: { id: m.id }, data: { trial: false, paidUntil: null } });
  const body = `R${Date.now().toString(36).toUpperCase().replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, "7")}`.padEnd(8, "7").slice(0, 8);
  await db.activationCode.create({ data: { codeHash: codeHash(body), tail: body.slice(-4), plan: "full", months: 3, merchantId: m.id, expiresAt: new Date(Date.now() + 864e5) } });
  try {
    await page.goto("/dashboard/settings");
    await page.locator("#act-code").fill(body);
    await page.getByTestId("code-send").click();
    // the success line itself (the settings page already says «بلا تاريخ انتهاء» for such an account: waiting for those
    // words alone passed before the code was redeemed, and the cleanup then deleted it mid-redeem)
    const ok = page.getByTestId("code-form").getByRole("status");
    await expect(ok).toContainText("تم تفعيل اشتراكك");
    await expect(ok).toContainText("بلا تاريخ انتهاء");
    expect((await db.activationCode.findUniqueOrThrow({ where: { codeHash: codeHash(body) } })).usedBy).toBe(m.id);
    const after = await db.merchant.findUniqueOrThrow({ where: { id: m.id } });
    expect([after.trial, after.paidUntil]).toEqual([false, null]);
  } finally {
    await db.activationCode.deleteMany({ where: { codeHash: codeHash(body) } });
  }
});

test("L9: a promotion push due while the account is suspended waits instead of being lost", async ({ page }) => {
  const m = await owner(page, "r29-promo");
  await db.merchant.update({ where: { id: m.id }, data: { suspendedAt: new Date(), suspendReason: "اختبار" } });
  const at = new Date(Date.now() - 60_000).toISOString();
  const job = await db.scheduledJob.create({ data: { merchantId: m.id, kind: "promotion_push", runAt: new Date(at), dedupeKey: `r29:promo:${m.id}`, payload: JSON.stringify({ promotionId: "none", which: "start", at }) } });
  const r = tick(m.id);
  expect(r.ok, r.out).toBeTruthy();
  const j = await db.scheduledJob.findUniqueOrThrow({ where: { id: job.id } });
  expect(j.status).toBe("pending");
  expect(j.attempts).toBe(0);
  expect(+j.runAt).toBeGreaterThan(Date.now() + 30 * 60e3);
});
