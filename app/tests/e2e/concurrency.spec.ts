// A1 (round 6 review): balance writes under concurrency. Every earlier test ran one operation at a time, so the
// read-modify-write race that double-redeemed rewards was never caught. These tests fire bursts of DISTINCT operations
// (different requestIds, unlike the double-tap test) at one card and check the balance against the transaction log.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { db, deleteCreated, signUp, stampCardWithCustomer } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

type Reply = { ok: boolean; busy?: boolean; duplicate?: boolean; error?: string; kind?: string; amount?: number };

async function burst(req: APIRequestContext, n: number, body: (i: number) => Record<string, unknown>) {
  const tag = Date.now().toString(36);
  const replies = await Promise.all(
    Array.from({ length: n }, (_, i) => req.post("/api/scanner/action", { data: { requestId: `conc${tag}_${i}_${Math.random().toString(36).slice(2, 8)}`, ...body(i) } })),
  );
  return Promise.all(
    replies.map(async (r) => {
      const text = await r.text();
      try {
        return { status: r.status(), ...(JSON.parse(text) as Reply) };
      } catch {
        // a non-JSON answer is itself a defect: keep the status and the first bytes so the assertion message shows them
        return { status: r.status(), ok: false, error: `non-JSON ${r.status()}: ${text.slice(0, 160)}` } as Reply & { status: number };
      }
    }),
  );
}

const card = (id: string) => db.customerCard.findUniqueOrThrow({ where: { id } });
const txs = (id: string) => db.transaction.findMany({ where: { customerCardId: id }, orderBy: { createdAt: "asc" } });

test("10 parallel adds on a 10-stamp card: exactly 10 stamps written, one reward, nothing lost", async ({ page }) => {
  await signUp(page.request, "conc-add");
  const { cc } = await stampCardWithCustomer(page.request, { stampCount: 10 });

  const out = await burst(page.request, 10, () => ({ id: cc.id, action: "add", qty: 1 }));
  // every operation either committed or was told the card was busy (never a silent loss, never a 500)
  // 200 done, 409 busy, 422 refused (e.g. no reward left; QA 2026-12-08: business refusals are no longer 200)
  expect(out.every((o) => [200, 409, 422].includes(o.status)), JSON.stringify(out)).toBeTruthy();
  const committed = out.filter((o) => o.ok && !o.duplicate);
  const busy = out.filter((o) => o.busy);
  expect(committed.length + busy.length, JSON.stringify(out)).toBe(10);

  const rows = await txs(cc.id);
  const after = await card(cc.id);
  // the log and the balance agree exactly with what the clients were told
  expect(rows.filter((t) => t.kind === "stamp")).toHaveLength(committed.length);
  const stamped = rows.reduce((s, t) => (t.kind === "stamp" ? s + t.amount : s), 0);
  expect(stamped).toBe(committed.length);
  expect(after.stamps + after.rewardsAvailable * 10).toBe(committed.length);
  // the design goal (in-process queue per card) is that a burst on one card never has to give up
  expect(busy, "some operations in a 10-burst gave up with CARD_BUSY").toHaveLength(0);
  expect(after.stamps).toBe(0);
  expect(after.rewardsAvailable).toBe(1);
  expect(after.version).toBe(10);
});

test("6 parallel redeems of a single reward: exactly one succeeds", async ({ page }) => {
  await signUp(page.request, "conc-redeem");
  const { cc } = await stampCardWithCustomer(page.request, { stampCount: 3 });
  // earn one reward sequentially
  for (let i = 0; i < 3; i++) expect(((await (await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, requestId: `seed${Date.now()}${i}` } })).json()) as Reply).ok).toBeTruthy();
  expect((await card(cc.id)).rewardsAvailable).toBe(1);

  const out = await burst(page.request, 6, () => ({ id: cc.id, action: "redeem", qty: 1 }));
  const redeemed = out.filter((o) => o.ok && o.kind === "redeem");
  expect(redeemed, JSON.stringify(out)).toHaveLength(1);
  // the five others were refused by the business rule, not by a crash
  for (const o of out.filter((o) => !o.ok)) expect(o.error, JSON.stringify(o)).toMatch(/لا توجد مكافآت متاحة|تغيّرت بعملية أخرى/);

  const after = await card(cc.id);
  expect(after.rewardsAvailable).toBe(0);
  expect(after.rewardsRedeemed).toBe(1);
  expect((await txs(cc.id)).filter((t) => t.kind === "redeem")).toHaveLength(1);
});

test("mixed burst (adds and redeems together) keeps stamps + 10·rewards equal to the stamps written minus 10·redeemed", async ({ page }) => {
  await signUp(page.request, "conc-mixed");
  const { cc } = await stampCardWithCustomer(page.request, { stampCount: 10 });
  // two rewards available first (20 stamps), then a storm of 12 adds + 8 redeems at once
  for (let i = 0; i < 20; i++) expect(((await (await page.request.post("/api/scanner/action", { data: { id: cc.id, action: "add", qty: 1, requestId: `seed${Date.now()}${i}` } })).json()) as Reply).ok).toBeTruthy();
  expect((await card(cc.id)).rewardsAvailable).toBe(2);

  const out = await burst(page.request, 20, (i) => ({ id: cc.id, action: i % 5 < 3 ? "add" : "redeem", qty: 1 }));
  // 200 done, 409 busy, 422 refused (e.g. no reward left; QA 2026-12-08: business refusals are no longer 200)
  expect(out.every((o) => [200, 409, 422].includes(o.status)), JSON.stringify(out)).toBeTruthy();

  const rows = await txs(cc.id);
  const after = await card(cc.id);
  const stamped = rows.filter((t) => t.kind === "stamp").reduce((s, t) => s + t.amount, 0);
  const redeemed = rows.filter((t) => t.kind === "redeem").length;
  // invariant: every stamp ever written is still accounted for, either on the card or inside a reward (earned, or redeemed)
  expect(after.stamps + 10 * (after.rewardsAvailable + after.rewardsRedeemed)).toBe(stamped);
  expect(after.rewardsRedeemed).toBe(redeemed);
  // the clients that were told "ok" match the log one to one
  expect(out.filter((o) => o.ok && o.kind === "stamp")).toHaveLength(rows.filter((t) => t.kind === "stamp").length - 20);
  expect(out.filter((o) => o.ok && o.kind === "redeem")).toHaveLength(redeemed);
  // never more redeems than rewards that existed at any moment (2 to start, plus one per 10 adds that landed before)
  expect(redeemed).toBeLessThanOrEqual(2 + Math.floor((stamped - 20) / 10));
});
