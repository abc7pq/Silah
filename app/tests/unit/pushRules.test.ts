/**
 * Round 33 (review 2: H1, L19, M9, M10): the rule engine's events fire once. Pure functions, no database.
 *
 *   npx tsx --conditions=react-server tests/unit/pushRules.test.ts
 */
import { buildEvents, dueRules, segmentOf, type CardSnap, type EvalRule, type PushEvent, type TxSnap } from "../../src/lib/pushRules";
import { RFM_DEFAULTS } from "../../src/lib/rfm";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const DAY = 864e5;
const HOUR = 36e5;
const now = new Date("2026-12-23T08:00:00Z"); // Wednesday 11:00 Riyadh
const daysAgo = (n: number, h = 0) => new Date(now.getTime() - n * DAY - h * HOUR);

function card(o: Partial<CardSnap> & { id: string; customerId: string }): CardSnap {
  return {
    cardId: "card1", createdAt: daysAgo(100), stamps: 0, points: 0, rewardsAvailable: 0, rewardsRedeemed: 0, visits: 0, expiresAt: null,
    lastVisitAt: null, installedAt: null, lastRewardAt: null, lastRedeemAt: null, referredById: null, status: "active", stampTotal: 10, ...o,
  };
}
const stampTx = (ccId: string, at: Date, balance: number, amount = 1, extra: Partial<TxSnap> = {}): TxSnap => ({ customerCardId: ccId, kind: "stamp", amount, balance, createdAt: at, ...extra });
const redeemTx = (ccId: string, at: Date, purchase = 0): TxSnap => ({ customerCardId: ccId, kind: "redeem", amount: 0, balance: 0, createdAt: at, purchase });
const events = (cards: CardSnap[], txs: TxSnap[] = []) => buildEvents({ cards, txs, customers: [], feedbacks: [], now });
const rfmOf = (evs: PushEvent[], maxAgeH = Infinity) => evs.filter((e) => e.type === "rfm" && now.getTime() - e.at.getTime() <= maxAgeH * HOUR).map((e) => `${e.customerCardId}:${e.segment}@${Math.round((now.getTime() - e.at.getTime()) / HOUR)}h`);
const recent = (evs: PushEvent[], hours = 24) => evs.filter((e) => e.type === "rfm" && e.at.getTime() > now.getTime() - hours * HOUR);
const rule = (id: string, trigger: string, config: EvalRule["config"]): EvalRule => ({ id, trigger, enabled: true, message: "x", cardId: null, config });

/* ---------------- H1: a band entered by a visit fires once, at the visit that entered it ---------------- */
{
  // a champion (9 visits on 9 days, 12 … 4 days ago) visits again today: no «أبطال» event today
  const cc = card({ id: "a", customerId: "cA", visits: 10, lastVisitAt: daysAgo(0, 2), createdAt: daysAgo(30) });
  const txs = [...Array.from({ length: 9 }, (_, i) => stampTx("a", daysAgo(12 - i), i + 1)), stampTx("a", daysAgo(0, 2), 0)];
  const r = events([cc], txs);
  check("H1: a champion's visit today emits no segment event today", recent(r).length === 0, rfmOf(r).join(","));
  check("H1: the old transitions are at their own instants (مبتدئ at issue, في نمو, أبطال)", rfmOf(r).join(",") === `a:مبتدئ@${30 * 24}h,a:في نمو@${10 * 24}h,a:أبطال@${5 * 24}h`, rfmOf(r).join(","));
  const due = dueRules([rule("r1", "rfm_change", { unit: "hours", amount: 2, direction: "after", segment: "أبطال" })], r, now, { lookbackMs: 2 * DAY });
  check("H1: nothing due for the champion rule in the last 2 days", due.length === 0);
}
{
  // a 2-visit customer makes a third visit: enters «في نمو» exactly once (the card was issued 12 days ago)
  const cc = card({ id: "b", customerId: "cB", visits: 3, lastVisitAt: daysAgo(0, 2), createdAt: daysAgo(12) });
  const txs = [stampTx("b", daysAgo(9), 1), stampTx("b", daysAgo(4), 2), stampTx("b", daysAgo(0, 2), 3)];
  const r = rfmOf(events([cc], txs), 24);
  check("H1: the third visit enters «في نمو» exactly once", r.join(",") === "b:في نمو@2h", r.join(","));
  // a fourth visit an hour later (same band) does not erase the third visit's event and adds none
  const cc2 = card({ id: "b", customerId: "cB", visits: 4, lastVisitAt: daysAgo(0, 1), createdAt: daysAgo(12) });
  const r2 = rfmOf(events([cc2], [...txs, stampTx("b", daysAgo(0, 1), 4)]), 24);
  check("H1: a second scan in the same band keeps the earlier transition and adds nothing", r2.join(",") === "b:في نمو@2h", r2.join(","));
  // the rule «بعد ساعتين» is therefore still due for the 10:00 transition
  const due = dueRules([rule("rg", "rfm_change", { unit: "hours", amount: 2, direction: "after", segment: "في نمو" })], events([cc2], [...txs, stampTx("b", daysAgo(0, 1), 4)]), now, { lookbackMs: 2 * DAY });
  check("H1: the delayed «في نمو» rule is due once", due.length === 1 && due[0].event.customerCardId === "b");
}
{
  // a newly issued card (no visit): the «مبتدئ» welcome event at the issue instant, once; the first visit adds nothing
  const cc = card({ id: "n", customerId: "cN", createdAt: daysAgo(0, 1) });
  const r = events([cc]).filter((e) => e.type === "rfm");
  check("H1: a new card gets one «مبتدئ» event at its issue time", r.length === 1 && r[0].segment === "مبتدئ" && r[0].at.getTime() === cc.createdAt.getTime());
  const cc1 = card({ id: "n", customerId: "cN", createdAt: daysAgo(3), visits: 1, lastVisitAt: daysAgo(0, 1) });
  check("H1: the first visit within 30 days emits nothing today; the welcome stays at the issue instant", rfmOf(events([cc1], [stampTx("n", daysAgo(0, 1), 1)])).join(",") === "n:مبتدئ@72h", rfmOf(events([cc1], [stampTx("n", daysAgo(0, 1), 1)])).join(","));
  // join at the counter, first stamp three minutes later: the welcome is still there for the 2-hour preset
  const ccj = card({ id: "j", customerId: "cJ", createdAt: new Date(daysAgo(0, 3).getTime()), visits: 1, lastVisitAt: new Date(daysAgo(0, 3).getTime() + 3 * 60e3) });
  const rj = events([ccj], [stampTx("j", ccj.lastVisitAt!, 1)]).filter((e) => e.type === "rfm");
  check("H1: a stamp right after joining keeps the one «مبتدئ» welcome at issue", rj.length === 1 && rj[0].segment === "مبتدئ" && rj[0].at.getTime() === ccj.createdAt.getTime(), JSON.stringify(rj));
  const duej = dueRules([rule("rw", "rfm_change", { unit: "hours", amount: 2, direction: "after", segment: "مبتدئ" })], events([ccj], [stampTx("j", ccj.lastVisitAt!, 1)]), now, { lookbackMs: 2 * DAY });
  check("H1: the welcome preset is due once for that customer", duej.length === 1);
  // one scanner row that added two visits («أضف زيارتين») on a 5-day-old card: no second welcome, no spurious band
  const cc2v = card({ id: "v", customerId: "cV", createdAt: daysAgo(5), visits: 2, lastVisitAt: daysAgo(0, 1) });
  check("H1: a 2-visit row on a new card adds no event today", rfmOf(events([cc2v], [stampTx("v", daysAgo(0, 1), 2, 2, { visits: 2 })]), 24).length === 0, rfmOf(events([cc2v], [stampTx("v", daysAgo(0, 1), 2, 2, { visits: 2 })])).join(","));
  // a 2-visit row followed by single visits: «في نمو» is dated at the row that crossed, and stays there when a newer row arrives
  const ccw = card({ id: "w2", customerId: "cW2", createdAt: daysAgo(10), visits: 3, lastVisitAt: daysAgo(5) });
  const rowsW: TxSnap[] = [stampTx("w2", daysAgo(8), 2, 2, { visits: 2 }), stampTx("w2", daysAgo(5), 3)];
  check("H1: [+2, +1] enters «في نمو» at the second row", rfmOf(events([ccw], rowsW), 24 * 9).join(",") === "w2:في نمو@120h", rfmOf(events([ccw], rowsW), 24 * 9).join(","));
  const ccw2 = { ...ccw, visits: 4, lastVisitAt: daysAgo(0, 1) };
  check("H1: a later visit does not move or repeat that transition", rfmOf(events([ccw2], [...rowsW, stampTx("w2", daysAgo(0, 1), 4)]), 24 * 9).join(",") === "w2:في نمو@120h", rfmOf(events([ccw2], [...rowsW, stampTx("w2", daysAgo(0, 1), 4)]), 24 * 9).join(","));
  // a row that stands for two visits without the flag (happy hours overstate, never understate): still no duplicate
  const ccw3 = { ...ccw2, visits: 4 };
  const rowsW3: TxSnap[] = [stampTx("w2", daysAgo(8), 2, 2, { visits: 4 }), stampTx("w2", daysAgo(5), 3), stampTx("w2", daysAgo(0, 1), 4)];
  check("H1: an overstated row never produces two events for one transition", rfmOf(events([ccw3], rowsW3), 24 * 9).filter((s) => s.includes("في نمو")).length <= 1, rfmOf(events([ccw3], rowsW3), 24 * 9).join(","));
  // a customer who joined 40 days ago and never visited: today's first visit is not «أهلا بك» again
  const ccr = card({ id: "r", customerId: "cR", createdAt: daysAgo(40), visits: 1, lastVisitAt: daysAgo(0, 1) });
  check("H1: a return to «مبتدئ» after a long absence is not a second welcome", rfmOf(events([ccr], [stampTx("r", daysAgo(0, 1), 1)]), 24).length === 0, rfmOf(events([ccr], [stampTx("r", daysAgo(0, 1), 1)])).join(","));
  // a multipass renewal restarts the count: five visits, renewal, then three → «في نمو» today
  const ccp = card({ id: "p5", customerId: "cP5", createdAt: daysAgo(20), visits: 3, lastVisitAt: daysAgo(0, 1) });
  const rowsP: TxSnap[] = [...[20, 19, 18, 17, 16].map((d, i) => ({ customerCardId: "p5", kind: "visit", amount: 1, balance: i + 1, createdAt: daysAgo(d) })), { customerCardId: "p5", kind: "adjust", amount: 0, balance: 0, createdAt: daysAgo(15), reset: true }, ...[10, 5].map((d, i) => ({ customerCardId: "p5", kind: "visit", amount: 1, balance: i + 1, createdAt: daysAgo(d) })), { customerCardId: "p5", kind: "visit", amount: 1, balance: 3, createdAt: daysAgo(0, 1) }];
  // an ordinary adjust row (no reset flag: a dashboard «تعديل يدوي») keeps the earlier visits
  const ccq2 = card({ id: "q2", customerId: "cQ2", createdAt: daysAgo(20), visits: 4, lastVisitAt: daysAgo(0, 1) });
  const rowsQ2: TxSnap[] = [...[10, 7, 5].map((d, i) => ({ customerCardId: "q2", kind: "visit", amount: 1, balance: i + 1, createdAt: daysAgo(d) })), { customerCardId: "q2", kind: "adjust", amount: 1, balance: 0, createdAt: daysAgo(3) }, { customerCardId: "q2", kind: "visit", amount: 1, balance: 4, createdAt: daysAgo(0, 1) }];
  check("H1: a plain adjust row is not a renewal: «في نمو» stays at the third visit, nothing today", rfmOf(events([ccq2], rowsQ2), 24 * 6).join(",") === "q2:في نمو@120h", rfmOf(events([ccq2], rowsQ2), 24 * 6).join(","));
  check("H1: after a multipass renewal the third visit enters «في نمو» today", rfmOf(events([ccp], rowsP), 24).join(",") === "p5:في نمو@1h", rfmOf(events([ccp], rowsP)).join(","));
  // a coupon redeem (purchase 0) marked as a visit by the scheduler counts; a stamp-card redeem with a purchase does not
  const ccc = card({ id: "c", customerId: "cC", createdAt: daysAgo(12), visits: 3, lastVisitAt: daysAgo(0, 2) });
  const txc: TxSnap[] = [stampTx("c", daysAgo(9), 1), stampTx("c", daysAgo(4), 2), { customerCardId: "c", kind: "redeem", amount: 1, balance: 0, createdAt: daysAgo(0, 2), purchase: 0, visit: true }];
  check("H1: a coupon redeem flagged as a visit enters «في نمو» once", rfmOf(events([ccc], txc), 24).join(",") === "c:في نمو@2h", rfmOf(events([ccc], txc), 24).join(","));
  const cc7 = card({ id: "s7", customerId: "cS7", createdAt: daysAgo(40), visits: 7, lastVisitAt: daysAgo(1) });
  const tx7: TxSnap[] = [...Array.from({ length: 7 }, (_, i) => stampTx("s7", daysAgo(20 - 2 * i), i + 1)), { customerCardId: "s7", kind: "redeem", amount: 1, balance: 7, createdAt: daysAgo(0, 2), purchase: 25, visit: false }];
  check("H1: a stamp-card redeem with a typed purchase is not a visit (no «أبطال» at 7 visits)", rfmOf(events([cc7], tx7), 24).length === 0, rfmOf(events([cc7], tx7), 24).join(","));
}
{
  // a win-back: 4 visits, the previous ones more than 60 days ago (outside the window), back today → «في نمو» once
  const cc = card({ id: "w", customerId: "cW", visits: 4, lastVisitAt: daysAgo(0, 2) });
  const r = rfmOf(events([cc], [stampTx("w", daysAgo(0, 2), 1)]));
  check("H1: a win-back visit after 60+ days enters «في نمو» once", r.join(",") === "w:في نمو@2h", r.join(","));
  // an offline-queued scan: the row is dated 10:00 and lastVisitAt 10:05 → still one event
  const ccq = card({ id: "q", customerId: "cQ", visits: 4, lastVisitAt: new Date(daysAgo(0, 2).getTime() + 5 * 60e3) });
  const rq = rfmOf(events([ccq], [stampTx("q", daysAgo(0, 2), 1)]));
  check("H1: a queued scan (row 5 min before lastVisitAt) still enters the band once", rq.join(",") === "q:في نمو@2h", rq.join(","));
}
{
  // a gift card: spends are redeem rows with a purchase, and they are visits
  const cc = card({ id: "g", customerId: "cG", visits: 3, lastVisitAt: daysAgo(0, 2), createdAt: daysAgo(12) });
  const txs = [redeemTx("g", daysAgo(9), 20), redeemTx("g", daysAgo(4), 15), redeemTx("g", daysAgo(0, 2), 30)];
  const r = rfmOf(events([cc], txs), 24);
  check("H1: gift spends are visits: the third spend enters «في نمو» once", r.join(",") === "g:في نمو@2h", r.join(","));
}
{
  // bands entered by time passing always fire at last + rFrom days
  const cases: [number, number, string][] = [[9, 61, "يحتاج اهتمام"], [5, 65, "معرّض للخسارة"], [2, 70, "خامل"], [8, 45, "منتظم"], [4, 40, "متوسط"], [1, 35, "غير مؤكد"]];
  for (const [visits, days, seg] of cases) {
    const cc = card({ id: `t${days}`, customerId: `cT${days}`, visits, lastVisitAt: daysAgo(days) });
    const r = events([cc]).filter((e) => e.type === "rfm");
    const rFrom = RFM_DEFAULTS.find((s) => s.name === seg)!.rFrom;
    check(`time band: ${visits} visits / ${days} days → one «${seg}» at last + ${rFrom} days`, r.length === 1 && r[0].segment === seg && r[0].at.getTime() === daysAgo(days).getTime() + rFrom * DAY, JSON.stringify(r.map((e) => e.segment)));
  }
  // «منتظم» with a visit row inside the window too (9 visits, rows 85 and 45 days ago): still one «منتظم»
  const cc = card({ id: "t2", customerId: "cT2", visits: 9, lastVisitAt: daysAgo(45) });
  const r = events([cc], [stampTx("t2", daysAgo(45), 9)]).filter((e) => e.type === "rfm" && e.segment === "منتظم");
  check("time band with a row in the window: one «منتظم»", r.length === 1);
}

/* ---------------- L19: per customer, on the card of the visit ---------------- */
{
  const c1 = card({ id: "x1", customerId: "cX", cardId: "stamps", visits: 6, lastVisitAt: daysAgo(0, 2) });
  const c2 = card({ id: "x2", customerId: "cX", cardId: "points", visits: 3, lastVisitAt: daysAgo(5) });
  const txs = [stampTx("x2", daysAgo(5), 3), stampTx("x1", daysAgo(0, 2), 6)];
  const r = recent(events([c1, c2], txs));
  check("L19: two cards are one customer (8 → 9 visits, still أبطال): nothing today", r.length === 0, JSON.stringify(r));
  const c1b = card({ id: "x1", customerId: "cX", cardId: "stamps", visits: 5, lastVisitAt: daysAgo(0, 2) });
  const r2 = recent(events([c1b, c2], [stampTx("x2", daysAgo(5), 3), stampTx("x1", daysAgo(0, 2), 5)]));
  check("L19: 7 → 8 visits across two cards enters «أبطال» once, on the card of today's visit", r2.length === 1 && r2[0].customerCardId === "x1" && r2[0].segment === "أبطال", JSON.stringify(r2));
}
check("segmentOf clamps recency to the last band", segmentOf(1, 999, RFM_DEFAULTS)?.name === "خامل");

/* ---------------- referral payouts: thresholds yes, visits and «طلب تقييم» no ---------------- */
{
  const cc = card({ id: "p", customerId: "cP", visits: 1, lastVisitAt: daysAgo(3), createdAt: daysAgo(12), stamps: 5 });
  const txs = [stampTx("p", daysAgo(3), 4, 4), stampTx("p", daysAgo(0, 1), 5, 1, { referral: true })];
  const evs = events([cc], txs);
  check("referral row: no «stamp» (feedback) event and no visit", evs.filter((e) => e.type === "stamp").length === 1 && recent(evs).length === 0);
  const at5 = dueRules([rule("r5", "stamps_reached", { unit: "hours", amount: 0, threshold: 5 })], evs, now, { lookbackMs: 2 * DAY });
  check("referral row: «بلوغ 5 أختام» still fires when the payout crossed it", at5.length === 1 && at5[0].event.value === 5);
}

/* ---------------- M9: stamps threshold once per lap ---------------- */
{
  const cc = card({ id: "s", customerId: "cS", stamps: 1 });
  const txs = [stampTx("s", daysAgo(2), 9), stampTx("s", daysAgo(1), 0), stampTx("s", daysAgo(0, 1), 1)];
  const wrapped = events([cc], txs).find((e) => e.type === "stamps" && e.at.getTime() === daysAgo(1).getTime());
  check("M9: the completing stamp carries value = the card's count and prev = count − 1", wrapped?.value === 10 && wrapped?.prev === 9, JSON.stringify(wrapped));
  const at10 = dueRules([rule("r10", "stamps_reached", { unit: "hours", amount: 0, threshold: 10 })], events([cc], txs), now, { lookbackMs: 5 * DAY });
  check("M9: «بلوغ 10 أختام» fires once, at the completing stamp", at10.length === 1 && at10[0].event.at.getTime() === daysAgo(1).getTime());
  const at5 = dueRules([rule("r5", "stamps_reached", { unit: "hours", amount: 0, threshold: 5 })], events([cc], txs), now, { lookbackMs: 5 * DAY });
  check("M9: a threshold crossed before the window does not fire again", at5.length === 0);
  // a multi-stamp add that wraps with a remainder: 8 → (+3) → 1: prev is the real 8
  const txs3 = [stampTx("s", daysAgo(3), 7), stampTx("s", daysAgo(2), 8), stampTx("s", daysAgo(1), 1, 3)];
  const w3 = events([cc], txs3).find((e) => e.type === "stamps" && e.at.getTime() === daysAgo(1).getTime());
  check("M9: 8 + 3 → 1 carries value 10, prev 8", w3?.value === 10 && w3?.prev === 8, JSON.stringify(w3));
  const at8 = dueRules([rule("r8", "stamps_reached", { unit: "hours", amount: 0, threshold: 8 })], events([cc], txs3), now, { lookbackMs: 5 * DAY });
  check("M9: «بلوغ 8» fires once (at the 7 → 8 row), not again at the wrap", at8.length === 1 && at8[0].event.at.getTime() === daysAgo(2).getTime());
  const at9 = dueRules([rule("r9", "stamps_reached", { unit: "hours", amount: 0, threshold: 9 })], events([cc], txs3), now, { lookbackMs: 5 * DAY });
  check("M9: «بلوغ 9» fires once, at the wrapping row", at9.length === 1 && at9[0].event.at.getTime() === daysAgo(1).getTime());
}

/* ---------------- M10: rewards used / reached once ---------------- */
{
  const cc = card({ id: "u", customerId: "cU", rewardsRedeemed: 5, rewardsAvailable: 0 });
  const txs = [1, 2, 3, 4, 5].map((k) => redeemTx("u", daysAgo(6 - k)));
  const used = events([cc], txs).filter((e) => e.type === "rewards_used").sort((a, b) => a.at.getTime() - b.at.getTime());
  check("M10: redeem rows carry ordinals 1…5 with prev = ordinal − 1", used.map((e) => `${e.value}/${e.prev}`).join(",") === "1/0,2/1,3/2,4/3,5/4", used.map((e) => `${e.value}/${e.prev}`).join(","));
  const at3 = dueRules([rule("ru", "rewards_used", { unit: "hours", amount: 0, threshold: 3 })], events([cc], txs), now, { lookbackMs: 10 * DAY });
  check("M10: «صرف 3 مكافآت» fires once, at the third redeem", at3.length === 1 && at3[0].event.value === 3);
  // a stamp redeem of 3 rewards in one tap (one row, redeemed 3) after a single one: 1 → 4 today
  const ccm = card({ id: "m", customerId: "cM", rewardsRedeemed: 4 });
  const txm: TxSnap[] = [{ ...redeemTx("m", daysAgo(5)), redeemed: 1 }, { ...redeemTx("m", daysAgo(0, 1)), amount: 3, redeemed: 3 }];
  const usedM = events([ccm], txm).filter((e) => e.type === "rewards_used").map((e) => `${e.value}/${e.prev}`).join(",");
  check("M10: a 3-reward redeem row carries 4/1 and the earlier one 1/0", usedM === "4/1,1/0", usedM);
  const at3m = dueRules([rule("rm", "rewards_used", { unit: "hours", amount: 0, threshold: 3 })], events([ccm], txm), now, { lookbackMs: 2 * DAY });
  check("M10: «صرف 3 مكافآت» fires today, at the row that crossed it", at3m.length === 1 && at3m[0].event.at.getTime() === daysAgo(0, 1).getTime());
}
{
  const cc = card({ id: "e", customerId: "cE", rewardsAvailable: 1, rewardsRedeemed: 2, lastRewardAt: daysAgo(0, 1) });
  const ev = events([cc]).find((e) => e.type === "rewards");
  check("M10: rewards reached = earned so far (3), prev 2", ev?.value === 3 && ev?.prev === 2, JSON.stringify(ev));
  const at3 = dueRules([rule("re", "rewards_reached", { unit: "hours", amount: 0, threshold: 3 })], events([cc]), now, { lookbackMs: 2 * DAY });
  const at2 = dueRules([rule("re2", "rewards_reached", { unit: "hours", amount: 0, threshold: 2 })], events([cc]), now, { lookbackMs: 2 * DAY });
  check("M10: «بلوغ 3 مكافآت» fires at the third, «بلوغ 2» not again", at3.length === 1 && at2.length === 0);
  // a points card: its rewards are redeems; the instant follows the last redeem, never the last visit
  const pts = card({ id: "k", customerId: "cK", cardId: "points", rewardsRedeemed: 3, lastRedeemAt: daysAgo(5), lastVisitAt: daysAgo(0, 1), visits: 7 });
  const evk = events([pts]).find((e) => e.type === "rewards");
  check("M10: on a points card the instant is the last redeem (5 days ago), not today's visit", evk?.at.getTime() === daysAgo(5).getTime(), JSON.stringify(evk));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
