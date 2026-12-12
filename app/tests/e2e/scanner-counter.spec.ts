// Round 4 — the scanner at a busy counter: continuous scan (one tap after the scan, green confirmation, camera again),
// one big button (stepper behind «كمية أخرى»), sound + vibration with a remembered mute, the offline outbox
// (context.setOffline → exactly one transaction), clear Arabic problems with a next step, and «آخر العمليات» with a
// 2-minute «تراجع» that writes a reverse operation (history kept, counters net zero).
import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, deleteCreated, PASSWORD, signUp, stampCardWithCustomer, uniqueEmail } from "./scanner-helpers";

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  expect(await deleteCreated()).toBe(0);
});

/** Records navigator.vibrate patterns and WebAudio oscillator frequencies (feature-detected in the app). */
async function recordFeedback(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __fx: string[]; webkitAudioContext?: typeof AudioContext };
    w.__fx = [];
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: (p: unknown) => (w.__fx.push(`vib:${JSON.stringify(p)}`), true) });
    const AC = window.AudioContext || w.webkitAudioContext;
    // this Playwright WebKit build ships without WebAudio (real iPhone Safari has it): tones are then not checked
    if (!AC) return void w.__fx.push("noaudio");
    const orig = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function (this: AudioContext) {
      const o = orig.call(this);
      const start = o.start.bind(o);
      o.start = (t?: number) => {
        w.__fx.push(`tone:${Math.round(o.frequency.value)}`);
        start(t);
      };
      return o;
    };
  });
}
const fx = async (page: Page) => (await page.evaluate(() => (window as unknown as { __fx: string[] }).__fx.splice(0))).filter((x) => x !== "noaudio");
const hasAudio = (page: Page) => page.evaluate(() => !!(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext));

/** Feed a decoded code through the camera's own handler (CameraOverlay listens to "silah:scan"). */
async function scan(page: Page, code: string) {
  await expect(page.getByTestId("camera")).toBeVisible();
  await page.evaluate((c) => window.dispatchEvent(new CustomEvent("silah:scan", { detail: c })), code);
}

async function activeStampCard(req: APIRequestContext, opts: Parameters<typeof stampCardWithCustomer>[1] = {}) {
  const r = await stampCardWithCustomer(req, { stampCount: 10, ...opts });
  expect((await req.post(`/api/cards/${r.card.id}/status`, { data: { status: "active" } })).ok()).toBeTruthy();
  const cc = await db.customerCard.findUniqueOrThrow({ where: { id: r.cc.id } });
  return { ...r, serial: cc.code };
}
const stampTx = (ccId: string) => db.transaction.findMany({ where: { customerCardId: ccId, kind: "stamp" } });

async function openCamera(page: Page) {
  await page.goto("/scanner");
  await tapScan(page);
}
/** Card screen «رجوع» (dispatched: the dev-only Next indicator sits over that corner). */
async function closeCard(page: Page) {
  await page.getByRole("dialog", { name: "سارة" }).getByRole("button", { name: "رجوع" }).dispatchEvent("click");
  await expect(page.getByTestId("card-customer")).toHaveCount(0);
}
/** «مسح» — retried while the dev build is still hydrating (a tap before hydration does nothing). */
async function tapScan(page: Page) {
  await expect(async () => {
    if (!(await page.getByTestId("camera").isVisible())) await page.getByRole("button", { name: "مسح", exact: true }).click({ timeout: 2000 });
    await expect(page.getByTestId("camera")).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
}

test("continuous scan: one tap after the scan, green confirmation with name + count, camera again; sounds, vibration, mute", async ({ page }) => {
  await recordFeedback(page);
  await signUp(page.request, "cont");
  const { serial, cc } = await activeStampCard(page.request);
  const t0 = Date.now();
  await openCamera(page);
  await scan(page, serial);
  await expect(page.getByTestId("card-customer")).toHaveText("سارة");
  const btn = page.getByTestId("action-submit");
  await expect(btn).toHaveText("أضف ختمًا");
  expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  // the quantity stepper is folded away; the optional purchase amount sits under the button (round 17C) and is empty
  await expect(page.getByTestId("qty")).toHaveCount(0);
  await expect(page.getByTestId("inline-amount")).toHaveValue("");
  expect((await fx(page)).filter((x) => x.startsWith("vib"))).toContain("vib:60"); // the scan itself
  await btn.click();
  await expect(page.getByTestId("flash-title")).toHaveText("تمت إضافة ختم");
  await expect(page.getByTestId("flash-sub")).toHaveText("سارة · 1 من 10");
  expect(Date.now() - t0).toBeLessThan(3000 + 2500); // generous for a cold dev compile; measured ≈1–2 s
  const ok = await fx(page);
  expect(ok).toContain("vib:60");
  const audio = await hasAudio(page);
  if (audio) expect(ok).toEqual(expect.arrayContaining(["tone:988", "tone:1319"]));
  // ~1.5 s later the camera is back by itself
  await expect(page.getByTestId("flash")).toHaveCount(0, { timeout: 4000 });
  await expect(page.getByTestId("camera")).toBeVisible();
  expect(await stampTx(cc.id)).toHaveLength(1);

  // error: unknown code → low tone + double vibration
  await scan(page, "000000-000-001");
  await expect(page.getByTestId("problem")).toContainText("لم نجد بطاقة بهذا الرمز");
  const bad = await fx(page);
  expect(bad).toContain("vib:[90,70,90]");
  if (audio) expect(bad).toContain("tone:196");
  await page.getByRole("button", { name: "امسح مجددًا" }).click();
  await expect(page.getByTestId("problem")).toHaveCount(0);
  await page.getByRole("button", { name: "إغلاق الكاميرا" }).click();

  // mute toggle on the home screen, remembered on this device
  const mute = page.getByTestId("mute");
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByTestId("mute")).toHaveAttribute("aria-pressed", "true");
  await tapScan(page);
  await fx(page);
  await scan(page, "000000-000-002");
  await expect(page.getByTestId("problem")).toBeVisible();
  const muted = await fx(page);
  expect(muted).toContain("vib:[90,70,90]");
  expect(muted.filter((x) => x.startsWith("tone"))).toEqual([]);
});

test("one big button; quantity only behind «كمية أخرى»; turning continuous scan off shows the result screen", async ({ page }) => {
  await signUp(page.request, "qty");
  const { serial, cc } = await activeStampCard(page.request);
  await page.goto("/scanner");
  const sw = page.getByRole("switch", { name: /مسح متواصل/ });
  await expect(sw).toBeChecked();
  await page.getByText("مسح متواصل", { exact: true }).click();
  await expect(sw).not.toBeChecked();
  await tapScan(page);
  await scan(page, serial);
  await page.getByTestId("more-qty").click();
  await expect(page.getByTestId("qty")).toHaveText("1");
  await page.getByRole("button", { name: "زيادة" }).click();
  await page.getByRole("button", { name: "زيادة" }).click();
  await expect(page.getByTestId("action-submit")).toHaveText("أضف 3 أختام");
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("result")).toBeVisible();
  await expect(page.getByTestId("new-balance")).toContainText("3");
  expect((await stampTx(cc.id)).reduce((s, t) => s + t.amount, 0)).toBe(3);
});

test("offline: the add is queued with its requestId, sent when back online — exactly one transaction", async ({ page, context }) => {
  await signUp(page.request, "off");
  const { serial, cc } = await activeStampCard(page.request);
  await openCamera(page);
  await scan(page, serial);
  await expect(page.getByTestId("card-customer")).toBeVisible();
  await context.setOffline(true);
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("flash")).toHaveAttribute("data-tone", "pending");
  await expect(page.getByTestId("flash-title")).toHaveText("سيُرسل عند عودة الاتصال");
  await page.getByTestId("flash").click();
  await page.getByRole("button", { name: "إغلاق الكاميرا" }).click();
  await expect(page.getByTestId("outbox")).toContainText("سيُرسل عند عودة الاتصال");
  await expect(page.getByTestId("outbox-count")).toContainText("عملية واحدة معلّقة");
  await expect(page.getByTestId("recent-pending")).toContainText("سارة");
  // the queue is kept per signed-in user: "silah.scanner.queue:<user key>"
  const queued = await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith("silah.scanner.queue:"));
    return JSON.parse((k && localStorage.getItem(k)) || "[]");
  });
  expect(queued).toHaveLength(1);
  expect(queued[0].requestId).toMatch(/^[a-z0-9]{12}_/);
  expect(await stampTx(cc.id)).toHaveLength(0);
  await context.setOffline(false);
  await expect(page.getByTestId("outbox")).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId("toast")).toContainText("أُرسلت العملية المعلّقة");
  const txs = await stampTx(cc.id);
  expect(txs).toHaveLength(1);
  expect(txs[0].requestId).toBe(queued[0].requestId);
  // a later duplicate resend of the same requestId (e.g. a second tab) never stamps again
  const again = await (await page.request.post("/api/scanner/action", { data: queued[0].body })).json();
  expect(again.duplicate).toBe(true);
  expect(await stampTx(cc.id)).toHaveLength(1);
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } })).stamps).toBe(1);
});

test("problems say what happened and what to do: other business, not a loyalty code, unknown, paused, expired, daily limit", async ({ page, browser }) => {
  // a card of ANOTHER business
  const otherCtx = await browser.newContext();
  await signUp(otherCtx.request, "other");
  const other = await activeStampCard(otherCtx.request);
  await otherCtx.close();

  await signUp(page.request, "prob");
  const { serial, cc, card } = await activeStampCard(page.request);
  await openCamera(page);
  const problem = page.getByTestId("problem");

  await scan(page, other.serial);
  await expect(problem).toHaveAttribute("data-reason", "other_business");
  await expect(problem).toContainText("هذه البطاقة تابعة لنشاط تجاري آخر");
  await expect(problem).toContainText("اطلب من العميل فتح بطاقة متجرك");
  await page.getByRole("button", { name: "امسح مجددًا" }).click();

  await scan(page, "https://pay.example.com/qr?amount=25");
  await expect(problem).toHaveAttribute("data-reason", "not_silah");
  await expect(problem).toContainText("هذا الرمز ليس بطاقة ولاء");
  // second action: search instead
  await problem.getByRole("button", { name: "البحث عن عميل" }).click();
  await expect(page.getByRole("dialog", { name: "البحث عن عميل" })).toBeVisible();
  await page.getByRole("button", { name: "إلغاء" }).click();

  // paused program: the owner resumes it in one tap and can add right away
  await db.card.update({ where: { id: card.id }, data: { status: "paused" } });
  await openCamera(page);
  await scan(page, serial);
  await expect(page.getByTestId("card-block")).toContainText("البرنامج موقوف مؤقتًا");
  await page.getByTestId("resume-card").click();
  await expect(page.getByRole("status").filter({ hasText: "تم استئناف البرنامج" })).toBeVisible();
  await expect(page.getByTestId("action-submit")).toBeEnabled();
  await closeCard(page);

  // once a day: already stamped today → said before the tap, add disabled, redeem offered when available
  const row = await db.card.findUniqueOrThrow({ where: { id: card.id } });
  const settings = JSON.parse(row.settings || "{}");
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...settings, oncePerDay: true }) } });
  await db.customerCard.update({ where: { id: cc.id }, data: { lastVisitAt: new Date(), rewardsAvailable: 1 } });
  await scan(page, serial);
  await expect(page.getByTestId("daily-block")).toContainText("سُجّلت زيارة لهذه البطاقة اليوم");
  await expect(page.getByTestId("daily-block")).toContainText("بعد منتصف الليل بتوقيت الرياض");
  await expect(page.getByRole("button", { name: /غير متاح/ })).toBeDisabled();
  await page.getByTestId("go-redeem").click();
  await expect(page.getByTestId("action-submit")).toHaveText("صرف المكافأة");
  await closeCard(page);

  // daily stamp limit reached
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...settings, oncePerDay: false, maxPerDay: 1 }) } });
  await db.transaction.create({ data: { merchantId: row.merchantId, customerCardId: cc.id, kind: "stamp", amount: 1, device: "scanner" } });
  await scan(page, serial);
  await expect(page.getByTestId("daily-block")).toContainText("بلغت البطاقة الحد اليومي (ختم واحد)");
  await closeCard(page);

  // expired card: the owner gets one button to the customer file
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...settings, maxPerDay: 0 }) } });
  await db.customerCard.update({ where: { id: cc.id }, data: { expiresAt: new Date(Date.now() - 864e5) } });
  await scan(page, serial);
  await expect(page.getByTestId("card-block")).toContainText("انتهت صلاحية البطاقة");
  await expect(page.getByTestId("open-customer")).toHaveAttribute("href", /\/dashboard\/customers\//);
  await closeCard(page);

  // expired stamps: explained, adding still works
  await db.customerCard.update({ where: { id: cc.id }, data: { expiresAt: null, stamps: 2 } });
  await db.card.update({ where: { id: card.id }, data: { settings: JSON.stringify({ ...settings, stampLifeDays: 30 }) } });
  await db.transaction.deleteMany({ where: { customerCardId: cc.id, kind: "stamp" } });
  await db.transaction.create({ data: { merchantId: row.merchantId, customerCardId: cc.id, kind: "stamp", amount: 2, createdAt: new Date(Date.now() - 40 * 864e5) } });
  await scan(page, serial);
  await expect(page.getByTestId("expired-stamps")).toContainText("انتهت صلاحية ختمين");
  await expect(page.getByTestId("action-submit")).toBeEnabled();
});

test("«آخر العمليات»: this device's operations, «تراجع» for 2 minutes with a confirm step — reverse row, balance back, counters net zero", async ({ page, browser }) => {
  const o = await signUp(page.request, "undo");
  const { serial, cc } = await activeStampCard(page.request);
  await openCamera(page);
  await scan(page, serial);
  await page.getByTestId("action-submit").click();
  await expect(page.getByTestId("flash-sub")).toHaveText("سارة · 1 من 10");
  await page.getByTestId("flash").click();
  await page.getByRole("button", { name: "إغلاق الكاميرا" }).click();
  await page.reload(); // server counters
  await expect(page.getByTestId("scans-today")).toHaveText("1");
  const item = page.getByTestId("recent-item").first();
  await expect(item).toContainText("سارة");
  await expect(item).toContainText("أضاف ختمًا واحدًا");
  // confirm step: cancelling changes nothing
  await item.getByTestId("undo").click();
  await expect(page.getByTestId("undo-dialog")).toContainText("سيُلغى «أضاف ختمًا واحدًا» لـ سارة");
  await page.getByTestId("undo-dialog").getByRole("button", { name: "إلغاء" }).click();
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } })).stamps).toBe(1);
  await item.getByTestId("undo").click();
  await page.getByTestId("undo-confirm").click();
  await expect(page.getByTestId("toast")).toContainText("تم التراجع عن «أضاف ختمًا واحدًا»");
  await expect(item).toHaveAttribute("data-undone", "1");
  await expect(item).toContainText("تم التراجع");
  await expect(item.getByTestId("undo")).toHaveCount(0);

  // history kept: the stamp row stays (marked undone) + one reverse row; the card is back to 0 stamps
  const card = await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } });
  expect(card.stamps).toBe(0);
  expect(card.visits).toBe(0);
  expect(card.lastVisitAt).toBeNull();
  const txs = await db.transaction.findMany({ where: { customerCardId: cc.id }, orderBy: { createdAt: "asc" } });
  const stamp = txs.find((t) => t.kind === "stamp")!;
  const rev = txs.find((t) => t.requestId === `rv_${stamp.id}`)!;
  expect(stamp.device).toBe("scanner:undone");
  expect(rev.kind).toBe("adjust");
  expect(rev.amount).toBe(-1);
  expect(rev.device).toBe("scanner:undo");
  // dashboard stats filter (stats.ts txLive) and the scanner counters leave both rows out → net zero
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const live = await db.transaction.findMany({ where: { merchantId: m.id, test: false, NOT: { device: { contains: ":undo" } }, kind: { in: ["stamp", "points", "spend", "cashback", "visit"] } } });
  expect(live).toHaveLength(0);
  await page.reload();
  await expect(page.getByTestId("scans-today")).toHaveText("0");
  // a second undo of the same operation is refused politely (already undone)
  const deviceId = await page.evaluate(() => localStorage.getItem("silah.scanner.device"));
  const twice = await (await page.request.post("/api/scanner/reverse", { data: { txId: stamp.id, deviceId } })).json();
  expect(twice.already).toBe(true);
  expect(await db.transaction.count({ where: { requestId: `rv_${stamp.id}` } })).toBe(1);

  // after 2 minutes the button is gone and the server refuses
  await openCamera(page);
  await scan(page, serial);
  await page.getByTestId("action-submit").click();
  await page.getByTestId("flash").click();
  await page.getByRole("button", { name: "إغلاق الكاميرا" }).click();
  const last = (await stampTx(cc.id)).find((t) => !t.device.includes(":undo"))!;
  await expect(page.getByTestId("recent-item").first().getByTestId("undo")).toBeVisible();
  await db.transaction.update({ where: { id: last.id }, data: { createdAt: new Date(Date.now() - 3 * 60_000) } });
  await page.reload();
  await expect(page.getByTestId("recent-item").first()).toContainText("سارة");
  await expect(page.getByTestId("undo")).toHaveCount(0);
  const late = await (await page.request.post("/api/scanner/reverse", { data: { txId: last.id, deviceId } })).json();
  expect(late.ok).toBe(false);
  expect(late.error).toContain("انتهت مهلة التراجع");

  // scoped to the device: another browser (another device id) of the same owner sees none of them
  const ctx2 = await browser.newContext({ storageState: await page.context().storageState({}) });
  const p2 = await ctx2.newPage();
  await p2.evaluate(() => 0).catch(() => {});
  await p2.goto("/scanner");
  await p2.evaluate(() => localStorage.removeItem("silah.scanner.device"));
  await p2.reload();
  await expect(p2.getByTestId("recent")).toContainText("لا توجد عمليات من هذا الجهاز بعد");
  await ctx2.close();
});

test("undo is refused for another staff member's operation and after a later operation on the card", async ({ page, browser }) => {
  const o = await signUp(page.request, "undo2");
  const { serial, cc } = await activeStampCard(page.request);
  await openCamera(page);
  await scan(page, serial);
  await page.getByTestId("action-submit").click();
  await page.getByTestId("flash").click();
  const deviceId = await page.evaluate(() => localStorage.getItem("silah.scanner.device"));
  const tx = (await stampTx(cc.id))[0];
  // a manager signed in on the same device id cannot undo the owner's operation
  const m = await db.merchant.findUniqueOrThrow({ where: { email: o.email } });
  const email = uniqueEmail("mgr");
  await db.manager.create({ data: { merchantId: m.id, name: "كاشير", email, passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  const ctx = await browser.newContext();
  expect((await ctx.request.post("/api/scanner/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  const r1 = await (await ctx.request.post("/api/scanner/reverse", { data: { txId: tx.id, deviceId } })).json();
  expect(r1.ok).toBe(false);
  expect(r1.error).toContain("موظف آخر");
  await ctx.close();
  // a later operation on the same card (e.g. a manual adjustment) → refused, balance untouched
  await db.transaction.create({ data: { merchantId: m.id, customerCardId: cc.id, kind: "adjust", amount: 1, device: "dashboard", createdAt: new Date(Date.now() + 1000) } });
  const r2 = await (await page.request.post("/api/scanner/reverse", { data: { txId: tx.id, deviceId } })).json();
  expect(r2.ok).toBe(false);
  expect(r2.error).toContain("تمت عملية أخرى على هذه البطاقة بعدها");
  expect((await db.customerCard.findUniqueOrThrow({ where: { id: cc.id } })).stamps).toBe(1);
});
