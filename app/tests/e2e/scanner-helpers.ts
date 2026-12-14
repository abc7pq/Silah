// Shared helpers for the scanner e2e specs: throw-away owners (@silah.test) that are deleted afterwards.
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { newPrismaClient } from "../../src/lib/prisma";

export const db = newPrismaClient();
export const PASSWORD = "Test1234!";
const created = new Set<string>();

export function uniqueEmail(tag: string) {
  // lower case: sign-up stores e-mails lower-cased, so a mixed-case tag would make lookups and the cleanup miss the row
  return `e2e-${tag.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1e5)}@silah.test`;
}

/** Sign up a fresh owner through the real API (the browser context gets the dashboard session cookie). */
export async function signUp(req: APIRequestContext, tag: string, name = "نورة الحربي", companyName = "مقهى الاختبار") {
  const email = uniqueEmail(tag);
  const r = await req.post("/api/auth/signup", { data: { name, email, password: PASSWORD, companyName, businessType: "cafe", acceptTerms: true } });
  expect(r.ok(), await r.text()).toBeTruthy();
  created.add(email);
  return { email, name, companyName };
}

/** A stamp card (created inactive = test mode) and one customer card on it. */
export async function stampCardWithCustomer(req: APIRequestContext, opts: { name?: string; stampCount?: number; phone?: string; customer?: string } = {}) {
  const c = await req.post("/api/cards", { data: { name: opts.name ?? "بطاقة أختام", type: "stamp", design: { stampCount: opts.stampCount ?? 3 }, info: { rewardDetails: "مشروب مجاني من اختيارك" } } });
  const card = (await c.json()) as { id: string; slug: string; status: string };
  const phone = opts.phone ?? `05${Math.floor(10000000 + Math.random() * 89999999)}`;
  const i = await req.post(`/api/issue/${card.slug}`, { data: { phone, name: opts.customer ?? "سارة", dial: "+966", privacy: true } });
  const issued = (await i.json()) as { id: string; serial: string };
  expect(issued.id, JSON.stringify(issued)).toBeTruthy();
  // the default join form only asks for the phone: set the customer's name directly
  const row = await db.customerCard.findUniqueOrThrow({ where: { id: issued.id } });
  await db.customer.update({ where: { id: row.customerId }, data: { name: opts.customer ?? "سارة" } });
  return { card, phone, cc: issued };
}

export async function deleteCreated() {
  if (created.size) await db.merchant.deleteMany({ where: { email: { in: [...created] } } });
  const left = await db.merchant.count({ where: { email: { in: [...created] } } });
  created.clear();
  await db.$disconnect();
  return left;
}

export async function expectScannerHome(page: Page, name: string) {
  await expect(page.getByTestId("scanner-user")).toHaveText(name);
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
}

export async function expectScannerLogin(page: Page) {
  await expect(page.locator('input[name="password"]')).toBeVisible();
  await expect(page.getByTestId("scanner-user")).toHaveCount(0);
}
