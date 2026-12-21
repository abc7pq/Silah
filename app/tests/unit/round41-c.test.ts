/**
 * Round 41 (review 2026-12-21C), group C — the pure parts:
 *  - TIME-2: a pending membership's «بانتظار التفعيل» marker (expiresAt = createdAt) fires no expiry event;
 *  - TIME-3: the Ramadan window ends the day before 1 Shawwal (29-day Ramadan 1448);
 *  - WALLETPROTO-2: a repeated wallet message still changes the Apple field value (invisible U+200F toggled);
 *  - PERF-6: due jobs are taken fairly per merchant (round robin, a per-merchant share of each batch);
 *  - LC-5: a locked account keeps its plan's location cap on the pass.
 * The set-based erasure (PERF-4), the paged fan-out (PERF-5), the prune (LC-2), the stopped-account skip (LC-3) and the
 * card-delete outbox rows (LC-4) touch the database: covered by the server e2e run.
 *
 *   npx tsx --conditions=react-server tests/unit/round41-c.test.ts
 */
import { buildEvents, dueRules, type CardSnap, type EvalRule } from "../../src/lib/pushRules";
import { hijriParts, nextOccurrence, OCCASIONS } from "../../src/lib/hijri";
import { MESSAGE_TOGGLE_MARK, walletMessageValue } from "../../src/lib/wallet/content";
import { fairJobOrder, JOB_BATCH, JOB_FAIR_PER_MERCHANT } from "../../src/lib/scheduler";
import { passLocationCap, PASS_MAX_LOCATIONS } from "../../src/lib/wallet/locations";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const DAY = 864e5;
const HOUR = 36e5;
const now = new Date("2026-12-23T08:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);

// ---- TIME-2: pending membership ----
function card(o: Partial<CardSnap> & { id: string; customerId: string }): CardSnap {
  return {
    cardId: "card1", createdAt: ago(100 * DAY), stamps: 0, points: 0, rewardsAvailable: 0, rewardsRedeemed: 0, visits: 0, expiresAt: null,
    lastVisitAt: null, installedAt: null, lastRewardAt: null, lastRedeemAt: null, referredById: null, status: "active", ...o,
  };
}
const joined = ago(2 * HOUR);
const pending = card({ id: "p", customerId: "cP", type: "membership", createdAt: joined, expiresAt: joined });
const real = card({ id: "r", customerId: "cR", type: "membership", createdAt: ago(40 * DAY), expiresAt: ago(2 * HOUR) });
const evs = buildEvents({ cards: [pending, real], txs: [], customers: [], feedbacks: [], now });
const expiryOf = (id: string) => evs.filter((e) => e.customerCardId === id && (e.type === "card_expiry" || e.type === "stamps_expiring" || e.type === "points_expiring"));
check("TIME-2: a pending membership (expiresAt = createdAt) has no expiry event", expiryOf("p").length === 0, JSON.stringify(expiryOf("p")));
check("TIME-2: a membership that really expired keeps its expiry event", expiryOf("r").length === 1);
const expiredRule: EvalRule = { id: "x", trigger: "card_expired", enabled: true, message: "انتهت عضويتك", cardId: null, config: { unit: "hours", amount: 1, direction: "after" } };
const due = dueRules([expiredRule], evs, now, { lookbackMs: 2 * DAY });
check("TIME-2: a card_expired «after 1 hour» rule sends nothing to the pending member", !due.some((d) => d.event.customerCardId === "p"), JSON.stringify(due.map((d) => d.event.customerCardId)));
check("TIME-2: ... and still sends to the expired member", due.some((d) => d.event.customerCardId === "r"));
const stampSame = card({ id: "s", customerId: "cS", type: "stamp", createdAt: joined, expiresAt: joined });
check("TIME-2: the marker shape on a non-membership card stays a real expiry", buildEvents({ cards: [stampSame], txs: [], customers: [], feedbacks: [], now }).some((e) => e.type === "card_expiry"));
const noType = card({ id: "n", customerId: "cN", createdAt: joined, expiresAt: joined });
check("TIME-2: a snapshot without a type (callers before round 41) keeps the old behaviour", buildEvents({ cards: [noType], txs: [], customers: [], feedbacks: [], now }).some((e) => e.type === "card_expiry"));

// ---- TIME-3: Ramadan ends the day before Eid ----
const ramadan = OCCASIONS.find((o) => o.key === "ramadan")!;
const w48 = nextOccurrence(ramadan, now);
const s48 = hijriParts(w48.start);
const e48 = hijriParts(w48.end);
const after48 = hijriParts(new Date(w48.end.getTime() + DAY));
check("TIME-3: the next Ramadan from Dec 2026 is 1448, starting on 1 Ramadan", s48.year === 1448 && s48.month === 9 && s48.day === 1, JSON.stringify(s48));
check("TIME-3: Ramadan 1448 (29 days) ends on 29 Ramadan, not on Eid", e48.year === 1448 && e48.month === 9 && e48.day === 29, JSON.stringify(e48));
check("TIME-3: the day after the window is 1 Shawwal", after48.month === 10 && after48.day === 1, JSON.stringify(after48));
const w47 = nextOccurrence(ramadan, new Date("2026-01-10T08:00:00Z"));
const e47 = hijriParts(w47.end);
check("TIME-3: Ramadan 1447 (30 days) still ends on 30 Ramadan", e47.year === 1447 && e47.month === 9 && e47.day === 30, JSON.stringify(e47));
const eid = OCCASIONS.find((o) => o.key === "eid-fitr")!;
const we = nextOccurrence(eid, now);
check("TIME-3: the Eid al-Fitr preset keeps its 4 days and starts the day after Ramadan ends", Math.round((we.end.getTime() - we.start.getTime()) / DAY) === 3 && Math.round((we.start.getTime() - w48.end.getTime()) / DAY) === 1);
check("TIME-3: windows stay at Riyadh noon (09:00 UTC)", w48.end.getUTCHours() === 9 && w48.start.getUTCHours() === 9);

// ---- WALLETPROTO-2: a repeated message changes the value ----
const t = "عيد ميلاد سعيد";
const v1 = walletMessageValue(t, undefined);
const v2 = walletMessageValue(t, v1);
const v3 = walletMessageValue(t, v2);
check("WALLETPROTO-2: a first message is stored as written", v1 === t);
check("WALLETPROTO-2: the same text again differs from the stored value", v2 !== v1 && v2 === t + MESSAGE_TOGGLE_MARK);
check("WALLETPROTO-2: a third repeat toggles back (still differs from the previous one)", v3 !== v2 && v3 === t);
check("WALLETPROTO-2: a different text is stored as written", walletMessageValue("عرض جديد", v2) === "عرض جديد");
check("WALLETPROTO-2: the mark is invisible text (U+200F)", MESSAGE_TOGGLE_MARK === "‏");
check("WALLETPROTO-2: a non-string stored value counts as none", walletMessageValue(t, 42) === t);

// ---- PERF-6: fair batches ----
type J = { id: string; merchantId: string; runAt: Date };
const jobs: J[] = [];
for (let i = 0; i < 300; i++) jobs.push({ id: `a${String(i).padStart(4, "0")}`, merchantId: "A", runAt: new Date(now.getTime() - 3 * HOUR + i) });
jobs.push({ id: "b1", merchantId: "B", runAt: new Date(now.getTime() - HOUR) });
jobs.push({ id: "b2", merchantId: "B", runAt: new Date(now.getTime() - HOUR + 1) });
jobs.push({ id: "c1", merchantId: "C", runAt: new Date(now.getTime() - 60e3) });
const batch = fairJobOrder(jobs);
check("PERF-6: a merchant behind a 300-job backlog still gets its jobs in the next batch", batch.some((j) => j.id === "b1") && batch.some((j) => j.id === "b2") && batch.some((j) => j.id === "c1"));
check("PERF-6: one merchant takes at most JOB_FAIR_PER_MERCHANT of a batch", batch.filter((j) => j.merchantId === "A").length === JOB_FAIR_PER_MERCHANT);
check("PERF-6: merchants take turns (first three = each one's oldest)", batch.slice(0, 3).map((j) => j.id).join(",") === "a0000,b1,c1", batch.slice(0, 3).map((j) => j.id).join(","));
check("PERF-6: each merchant's own jobs stay oldest first", batch.filter((j) => j.merchantId === "A").every((j, i, l) => i === 0 || +l[i - 1].runAt <= +j.runAt));
const many: J[] = [];
for (let m = 0; m < 10; m++) for (let i = 0; i < 30; i++) many.push({ id: `m${m}-${i}`, merchantId: `M${m}`, runAt: new Date(now.getTime() - i * 1000) });
check("PERF-6: a batch is at most JOB_BATCH jobs", fairJobOrder(many).length === JOB_BATCH);
check("PERF-6: a single merchant alone gets its share (no starvation by the cap)", fairJobOrder(jobs.filter((j) => j.merchantId === "A"), 20, 100).length === 20);

// ---- LC-5: a locked account keeps its plan's location cap on the pass ----
const locked = { plan: "full", trial: true, trialEndsAt: ago(30 * DAY), paidUntil: null };
const trial = { plan: "full", trial: true, trialEndsAt: new Date(now.getTime() + 5 * DAY), paidUntil: null };
check("LC-5: a locked account's pass keeps its locations", passLocationCap(locked, now.getTime()) > 0, String(passLocationCap(locked, now.getTime())));
check("LC-5: ... the same cap as while active", passLocationCap(locked, now.getTime()) === passLocationCap(trial, now.getTime()));
check("LC-5: never more than the wallets' 10", passLocationCap(trial, now.getTime()) <= PASS_MAX_LOCATIONS);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
