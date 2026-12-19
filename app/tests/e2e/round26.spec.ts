// Round 26: limits under simultaneous requests, and card writes to different cards running side by side.
import { test, expect } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

const phone = () => `05${Math.floor(10000000 + Math.random() * 89999999)}`;

test("6 dashboard adds at once on a card limited to 3: exactly 3 cards issued", async ({ page }) => {
  const o = await signUp(page.request, "r26-limit");
  // a fresh owner gets the welcome dialog first (not what this test is about): mark it done
  await db.merchant.update({ where: { email: o.email }, data: { onboarded: true } });
  const c =await page.request.post("/api/cards", {
    data: { name: "بطاقة محدودة", type: "stamp", design: { stampCount: 5 }, info: { rewardDetails: "مشروب مجاني" }, settings: { maxCards: 3 } },
  });
  const card = (await c.json()) as { id: string };
  expect(card.id, JSON.stringify(card)).toBeTruthy();
  expect((await db.card.findUniqueOrThrow({ where: { id: card.id } })).settings).toContain('"maxCards":3');

  // one add through the real modal, to capture the server action call (its id and headers) ...
  await page.goto("/dashboard/customers");
  await page.getByRole("button", { name: "إضافة عملاء" }).click();
  await page.locator("#ac-name").fill("عميل أول");
  const first = phone();
  await page.locator("#ac-phone").fill(first);
  await page.locator("#ac-card").selectOption(card.id);
  const [req] = await Promise.all([
    page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]),
    page.getByRole("button", { name: "إضافة", exact: true }).click(),
  ]);
  await expect(page.getByText("تمت إضافة")).toBeVisible();
  const body = req.postData() ?? "";
  expect(body).toContain(first);
  const h = req.headers();
  const headers: Record<string, string> = { "next-action": h["next-action"], accept: h["accept"] ?? "text/x-component", "content-type": h["content-type"] ?? "text/plain;charset=UTF-8" };
  if (h["next-router-state-tree"]) headers["next-router-state-tree"] = h["next-router-state-tree"];

  // ... then the same call six times at once, each for a new customer. One card is already issued; the limit is 3
  const replies = await Promise.all(
    Array.from({ length: 6 }, () => page.request.post(req.url(), { headers, data: body.replace(first, phone()) })),
  );
  expect(replies.every((r) => r.status() === 200), replies.map((r) => r.status()).join(",")).toBeTruthy();
  expect(await db.customerCard.count({ where: { cardId: card.id } })).toBe(3);
});

test("12 stamps at once on 4 different cards: every stamp written, none told the card is busy", async ({ page }) => {
  await signUp(page.request, "r26-slots");
  const ccs: { id: string }[] = [];
  for (let i = 0; i < 4; i++) ccs.push((await stampCardWithCustomer(page.request, { stampCount: 10, name: `بطاقة ${i + 1}` })).cc);
  const tag = Date.now().toString(36);
  const replies = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      page.request.post("/api/scanner/action", { data: { requestId: `r26${tag}_${i}`, id: ccs[i % 4].id, action: "add", qty: 1 } }),
    ),
  );
  const out = await Promise.all(replies.map(async (r) => ({ status: r.status(), ...((await r.json()) as { ok?: boolean; busy?: boolean }) })));
  expect(out.every((o) => o.status === 200 && o.ok && !o.busy), JSON.stringify(out)).toBeTruthy();
  for (const cc of ccs) {
    const row = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
    expect(row.stamps).toBe(3);
    expect(row.version).toBe(3);
    expect(await db.transaction.count({ where: { customerCardId: cc.id, kind: "stamp" } })).toBe(3);
  }
});
