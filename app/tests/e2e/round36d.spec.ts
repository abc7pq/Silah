// Round 36d (owner, 2026-12-20), on the :3101 test server. Throw-away owners (@silah.test) deleted afterwards.
//   • the join form asks one consent only; a fixed line says the offers are included; the join turns marketing on and
//     records it; a customer who turned the offers off themself stays off when they join another card
//   • the merchant's «إضافة عميل» box is pre-ticked
//   • the RFM editor is hidden: its URL redirects, no tab, no link on the dashboard section
//   • the legal pages say the new thing and carry the new policy version
import { test, expect } from "@playwright/test";
import { db, deleteCreated, signUp } from "./scanner-helpers";
import { POLICY_VERSION } from "../../src/lib/policyVersion";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || !!isMobile, "runs once, in the desktop project");

test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;

test("join: one consent box, the offers line, marketing on + recorded; an opt-out survives a re-join", async ({ page }) => {
  const o = await signUp(page.request, "r36d-join");
  const m = await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const a = (await (await page.request.post("/api/cards", { data: { name: "بطاقة الأختام", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "مشروب مجاني من اختيارك" } } })).json()) as { id: string; slug: string };
  const b = (await (await page.request.post("/api/cards", { data: { name: "بطاقة ثانية", type: "stamp", design: { stampCount: 8 }, info: { rewardDetails: "مشروب مجاني من اختيارك" } } })).json()) as { id: string; slug: string };
  for (const id of [a.id, b.id]) {
    const act = await page.request.post(`/api/cards/${id}/status`, { data: { status: "active" } });
    expect(act.ok(), await act.text()).toBeTruthy();
  }

  // the form: exactly one checkbox (the consent), no «اختياري» box, the fixed offers line
  const visitor = await page.context().browser()!.newContext();
  const vp = await visitor.newPage();
  await vp.goto(`/join/${a.slug}`);
  await expect(vp.locator("form input[type=checkbox]")).toHaveCount(1);
  await expect(vp.getByText("أرغب في استلام العروض")).toHaveCount(0);
  await expect(vp.getByText("(اختياري)")).toHaveCount(0);
  await expect(vp.getByTestId("offers-included")).toContainText("تشمل الموافقة استلام العروض والرسائل التسويقية");
  await expect(vp.getByTestId("offers-included")).toContainText("إيقافها في أي وقت");

  // the API: a body that says marketing:false still gets the offers (there is no box to untick)
  const p = phone();
  const r = await visitor.request.post(`/api/issue/${a.slug}`, { data: { phone: p, dial: "+966", privacy: true, marketing: false } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const issued = (await r.json()) as { id: string; serial: string };
  const cc = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  const cu = await db.customer.findUniqueOrThrow({ where: { id: cc.customerId } });
  expect(cu.marketing).toBe(true);
  const rows = await db.consentRecord.findMany({ where: { customerId: cu.id }, orderBy: { kind: "asc" } });
  expect(rows.map((x) => [x.kind, x.granted, x.source, x.version])).toEqual([
    ["marketing", true, "join_form", POLICY_VERSION],
    ["privacy", true, "join_form", POLICY_VERSION],
    ["terms", true, "join_form", POLICY_VERSION],
  ]);
  // the merchant can message them at once (the manual push used to refuse «لم يوافق»)
  const guard = await db.customer.findUniqueOrThrow({ where: { id: cu.id }, select: { marketing: true } });
  expect(guard.marketing).toBe(true);

  // the customer turns the offers off on the card page, then joins the merchant's other card from the same device
  await vp.goto(`/app/${issued.serial}/details`);
  const sw = vp.getByTestId("marketing-toggle");
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  expect((await db.customer.findUniqueOrThrow({ where: { id: cu.id } })).marketing).toBe(false);
  const r2 = await visitor.request.post(`/api/issue/${b.slug}`, { data: { phone: p, dial: "+966", privacy: true } });
  expect(r2.ok(), await r2.text()).toBeTruthy();
  expect((await db.customer.findUniqueOrThrow({ where: { id: cu.id } })).marketing).toBe(false);
  const last = await db.consentRecord.findFirst({ where: { customerId: cu.id, kind: "marketing" }, orderBy: { createdAt: "desc" } });
  expect(last).toMatchObject({ granted: false, source: "card_details" });
  // a known customer whose offers are off with NO withdrawal row (an import, legacy data) joins a third card from their
  // device: the join turns the offers on and records exactly one more granted row
  const c3 = (await (await page.request.post("/api/cards", { data: { name: "بطاقة ثالثة", type: "stamp", design: { stampCount: 6 }, info: { rewardDetails: "مشروب مجاني من اختيارك" } } })).json()) as { id: string; slug: string };
  expect((await page.request.post(`/api/cards/${c3.id}/status`, { data: { status: "active" } })).ok()).toBeTruthy();
  await db.consentRecord.deleteMany({ where: { customerId: cu.id, kind: "marketing" } });
  await db.customer.update({ where: { id: cu.id }, data: { marketing: false } });
  const r3 = await visitor.request.post(`/api/issue/${c3.slug}`, { data: { phone: p, dial: "+966", privacy: true } });
  expect(r3.ok(), await r3.text()).toBeTruthy();
  expect((await db.customer.findUniqueOrThrow({ where: { id: cu.id } })).marketing).toBe(true);
  expect(await db.consentRecord.findMany({ where: { customerId: cu.id, kind: "marketing" } })).toHaveLength(1);
  await visitor.close();

  // the merchant's add-customer form: pre-ticked
  await page.goto("/dashboard/customers");
  await page.getByRole("button", { name: "إضافة عملاء" }).click();
  await expect(page.locator('input[name="marketing"]')).toBeChecked();
  expect(m.id).toBeTruthy();
});

test("the consent box cannot be hidden (round 40, COPY-4): one checkbox, the offers line, a join without it refused, a join with it recorded; an unticked «إضافة عملاء» is a recorded withdrawal", async ({ page }) => {
  const o = await signUp(page.request, "r36d-nobox");
  const m = await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const a = (await (await page.request.post("/api/cards", { data: { name: "بطاقة بلا خانة", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "مشروب مجاني من اختيارك" }, settings: { privacyPolicy: false } } })).json()) as { id: string; slug: string };
  expect((await page.request.post(`/api/cards/${a.id}/status`, { data: { status: "active" } })).ok()).toBeTruthy();
  const visitor = await page.context().browser()!.newContext();
  const vp = await visitor.newPage();
  await vp.goto(`/join/${a.slug}`);
  await expect(vp.locator("form input[type=checkbox]")).toHaveCount(1);
  await expect(vp.getByTestId("offers-included")).toContainText("تشمل الموافقة");
  const p = phone();
  const refused = await visitor.request.post(`/api/issue/${a.slug}`, { data: { phone: p, dial: "+966", privacy: false } });
  expect(refused.status()).toBe(400);
  expect(String(((await refused.json()) as { error?: string }).error)).toContain("الموافقة");
  const r = await visitor.request.post(`/api/issue/${a.slug}`, { data: { phone: p, dial: "+966", privacy: true } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const cc = await db.customerCard.findUniqueOrThrow({ where: { id: ((await r.json()) as { id: string }).id } });
  const cu = await db.customer.findUniqueOrThrow({ where: { id: cc.customerId } });
  expect(cu.marketing).toBe(true);
  expect(await db.consentRecord.count({ where: { customerId: cu.id } })).toBeGreaterThan(0);
  await visitor.close();

  // the merchant adds a customer and unticks the box: marketing off AND a dashboard withdrawal row
  await page.goto("/dashboard/customers");
  await page.getByRole("button", { name: "إضافة عملاء" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#ac-name").fill("هند الدوسري");
  await dialog.locator("#ac-phone").fill(phone());
  await dialog.locator('input[name="marketing"]').uncheck();
  await dialog.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect.poll(async () => db.customer.count({ where: { merchantId: m.id, name: "هند الدوسري" } })).toBe(1);
  const hind = await db.customer.findFirstOrThrow({ where: { merchantId: m.id, name: "هند الدوسري" } });
  expect(hind.marketing).toBe(false);
  const row = await db.consentRecord.findFirst({ where: { customerId: hind.id, kind: "marketing" }, orderBy: { createdAt: "desc" } });
  expect(row).toMatchObject({ granted: false, source: "dashboard" });
});

test("the RFM editor is hidden: redirect, no tab, no dashboard link; the segments still show", async ({ page }) => {
  const o = await signUp(page.request, "r36d-rfm");
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  await page.goto("/dashboard/settings/rfm");
  await expect(page).toHaveURL(/\/dashboard\/settings\/?$/);
  await expect(page.getByRole("link", { name: "شرائح العملاء" })).toHaveCount(0);
  await page.goto("/dashboard/customers");
  await expect(page.getByRole("link", { name: /إعدادات شرائح RFM/ })).toHaveCount(0);
  await page.goto("/dashboard?full=1");
  await expect(page.getByRole("link", { name: "إعدادات الشرائح" })).toHaveCount(0);
});

test("the legal pages carry the bundled-consent wording and the new policy version", async ({ page }) => {
  expect(POLICY_VERSION).toBe("2026-12-20b");
  await page.goto("/privacy");
  await expect(page.locator("body")).toContainText("جزء مما توافق عليه عند إصدار البطاقة");
  await expect(page.locator("body")).toContainText(POLICY_VERSION);
  await page.goto("/terms");
  await expect(page.locator("body")).toContainText("تشمل هذه الموافقة استلام عروضك ورسائلك التسويقية على بطاقته");
  await expect(page.locator("body")).not.toContainText("موافقة مستقلة واختيارية");
});
