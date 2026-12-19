// Round 27: fixes from the 2026-12-19 flow review (docs/REVIEW-2026-12-19-FLOWS.md).
import { test, expect } from "@playwright/test";
import bcrypt from "bcryptjs";
import { totp } from "../../src/lib/totp";
import { db, deleteCreated, PASSWORD, signUp, uniqueEmail } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;
const ar = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x660 + Number(d)));

test("M9: the authenticator is confirmed with a code typed in Arabic digits", async ({ page }) => {
  const o = await signUp(page.request, "r27-totp");
  const start = await page.request.post("/api/account/totp-start");
  expect(start.ok(), await start.text()).toBeTruthy();
  const secret = ((await start.json()) as { secret: string }).secret.replace(/\s/g, "");
  const r = await page.request.post("/api/account/totp-confirm", { data: { code: ar(totp(secret)), password: PASSWORD } });
  expect(r.ok(), await r.text()).toBeTruthy();
  expect((await db.merchant.findUniqueOrThrow({ where: { email: o.email } })).twoFactor).toBe("totp");
});

test("M1: a campaign link's validity does not grant a membership that self-joins do not get", async ({ page }) => {
  await signUp(page.request, "r27-utm");
  const make = async (selfJoinValue: boolean) => {
    const c = await page.request.post("/api/cards", {
      data: { name: `عضوية ${selfJoinValue}`, type: "membership", design: {}, info: { rewardDetails: "خصم للأعضاء" }, settings: { selfJoinValue, membershipDays: 30, utmLinks: [{ source: "ig", welcomeStamps: 0, expiryDays: 60 }] } },
    });
    const card = (await c.json()) as { id: string; slug: string };
    const i = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true, utm: { source: "ig" } } });
    const issued = (await i.json()) as { id: string };
    expect(issued.id, JSON.stringify(issued)).toBeTruthy();
    return (await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } })).expiresAt;
  };
  const day = 864e5;
  const notGranted = await make(false);
  expect(notGranted && +notGranted <= Date.now() + 60_000, String(notGranted)).toBeTruthy(); // «بانتظار التفعيل»
  const granted = await make(true);
  expect(granted && +granted > Date.now() + 59 * day && +granted < Date.now() + 61 * day, String(granted)).toBeTruthy(); // the link's 60 days
});

test("M4: staff with «إضافة» only cannot use a coupon; L3: an empty card save is refused; L10: removing bumps the version", async ({ page }) => {
  const o = await signUp(page.request, "r27-coupon");
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const c = await page.request.post("/api/cards", { data: { name: "قسيمة", type: "coupon", design: {}, info: { rewardDetails: "خصم 20%" }, settings: { couponValue: "خصم 20%" } } });
  const card = (await c.json()) as { id: string; slug: string };
  const i = await page.request.post(`/api/issue/${card.slug}`, { data: { phone: phone(), name: "سارة", dial: "+966", privacy: true } });
  const issued = (await i.json()) as { id: string; serial: string };
  expect(issued.id, JSON.stringify(issued)).toBeTruthy();

  // L3 (owner session): an empty PUT keeps the card as it was
  const put = await page.request.put(`/api/cards/${card.id}`);
  expect(put.status()).toBe(400);
  expect((await db.card.findUniqueOrThrow({ where: { id: card.id } })).name).toBe("قسيمة");

  const email = uniqueEmail("r27-mgr");
  await db.manager.create({ data: { merchantId: m.id, name: "خالد", email, phone: "0500000000", passwordHash: await bcrypt.hash(PASSWORD, 10), permissions: JSON.stringify(["earn"]) } });
  expect((await page.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  const use = await page.request.post("/api/scanner/action", { data: { id: issued.id, action: "add", requestId: `r27c_${Date.now().toString(36)}` } });
  expect(use.status(), await use.text()).toBe(403);
  expect(((await use.json()) as { denied?: string }).denied).toBe("redeem");
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  expect(row.used).toBe(false);

  // L10: the customer removes the card: status and version move together
  const rm = await page.request.post(`/api/pass/${issued.serial}/remove`);
  expect(rm.ok(), await rm.text()).toBeTruthy();
  const after = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  expect(after.status).toBe("removed");
  expect(after.version).toBe(row.version + 1);
});
