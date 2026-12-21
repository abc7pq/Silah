/**
 * Round 40 — the five items the 2026-12-21 verification had left «deferred» (owner: «لا تأجل شي»), the pure parts:
 *  - AUT-3: a rule's `enabledAt` is a floor: nothing due from before the rule was switched on goes out;
 *  - W1: the durable web mark `extra.webAt` keeps a web card known as one after its one-word summary moved on;
 *  - AUT-2: jobs run JOB_CONCURRENCY at a time (the constant is exported and bounded for the 5-connection pool);
 *  - W2: a Google object with no expiry carries `validTimeInterval: null`, which clears an old end date on PATCH.
 *
 *   npx tsx --conditions=react-server tests/unit/round40.test.ts
 */
import { buildEvents, dueRules, parseConfig, type CardSnap, type EvalRule } from "../../src/lib/pushRules";
import { walletState } from "../../src/lib/wallet/state";
import { JOB_CONCURRENCY } from "../../src/lib/scheduler";
import { loyaltyObject } from "../../src/lib/wallet/google";
import type { PassContent } from "../../src/lib/wallet/content";
import { applyScan, currentDiscount, defaultConfig, inHappyHours, validateConfig, type CardState } from "../../src/lib/cardModel";
import { inAppBrowser } from "../../src/components/customer/lib";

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

// ---- AUT-3: enabledAt floor ----
function card(o: Partial<CardSnap> & { id: string; customerId: string }): CardSnap {
  return {
    cardId: "card1", createdAt: ago(100 * DAY), stamps: 0, points: 0, rewardsAvailable: 0, rewardsRedeemed: 0, visits: 0, expiresAt: null,
    lastVisitAt: null, installedAt: null, lastRewardAt: null, lastRedeemAt: null, referredById: null, status: "active", stampTotal: 10, ...o,
  };
}
const rule = (id: string, config: EvalRule["config"]): EvalRule => ({ id, trigger: "rfm_change", enabled: true, message: "x", cardId: null, config });
// a card issued a day ago: its «مبتدئ» event is at the issue instant
const cc = card({ id: "a", customerId: "cA", createdAt: ago(1 * DAY) });
const evs = buildEvents({ cards: [cc], txs: [], customers: [], feedbacks: [], now });
const base = { unit: "hours" as const, amount: 0, direction: "after" as const, segment: "مبتدئ" };
check("a rule without enabledAt (saved before round 40) is due for yesterday's event", dueRules([rule("r0", base)], evs, now, { lookbackMs: 2 * DAY }).length === 1);
check("a rule switched on an hour ago is NOT due for yesterday's event", dueRules([rule("r1", { ...base, enabledAt: ago(HOUR).toISOString() })], evs, now, { lookbackMs: 2 * DAY }).length === 0);
check("a rule switched on two days ago is due for yesterday's event", dueRules([rule("r2", { ...base, enabledAt: ago(2 * DAY).toISOString() })], evs, now, { lookbackMs: 2 * DAY }).length === 1);
check("an unreadable enabledAt is ignored (no floor)", dueRules([rule("r3", { ...base, enabledAt: "not a date" })], evs, now, { lookbackMs: 2 * DAY }).length === 1);
// the scheduler builds every rule through parseConfig: the mark must survive it (review R40-C1: it was dropped)
check("parseConfig keeps a valid enabledAt", parseConfig(JSON.stringify({ unit: "hours", amount: 0, direction: "after", enabledAt: "2026-12-21T10:00:00.000Z" })).enabledAt === "2026-12-21T10:00:00.000Z");
check("parseConfig drops an unreadable enabledAt", parseConfig(JSON.stringify({ enabledAt: "soon" })).enabledAt === undefined);
// a «before» rule switched on after its send hour still sends for an event that is ahead (review R40-C5)
{
  const tomorrow = new Date(now.getTime() + DAY);
  const beforeRule: EvalRule = { ...rule("rb", { unit: "days", amount: 1, direction: "before", enabledAt: ago(HOUR).toISOString() }), trigger: "birthday" };
  const bev = [{ type: "birthday", at: tomorrow, cardId: "c1", customerId: "u1", customerCardId: "cc1" }] as unknown as typeof evs;
  const dueB = dueRules([beforeRule], bev, now, { lookbackMs: 2 * DAY });
  check("a «قبل يوم» rule switched on today is due for tomorrow's event", dueB.length === 1, JSON.stringify(dueB.map((d) => d.dueAt)));
}

// ---- W1: durable web mark ----
const ws = (installedVia: string, extra: string, appleDevices = 0) => walletState({ installedVia, extra, appleDevices });
check("webAt alone → web card, via pwa", (() => { const s = ws("", JSON.stringify({ webAt: "2026-12-21T00:00:00Z" })); return s.web && s.via === "pwa" && !s.inWallet; })());
check("web card then saved to Google → google wins the word, web evidence kept", (() => { const s = ws("google", JSON.stringify({ webAt: "2026-12-21T00:00:00Z", googleConfirmedAt: "2026-12-21T01:00:00Z" })); return s.web && s.google && s.via === "google"; })());
check("…and after the Google delete (word «», confirmation gone) it is a web card again", (() => { const s = ws("", JSON.stringify({ webAt: "2026-12-21T00:00:00Z", googleRemovedAt: "2026-12-21T02:00:00Z" })); return s.web && !s.google && s.via === "pwa"; })());
check("the old word «pwa» alone still counts", ws("pwa", "{}").web);
check("no evidence → nothing", (() => { const s = ws("", "{}"); return !s.web && !s.google && !s.apple && s.via === ""; })());

// ---- AUT-2 ----
check("jobs run a few at a time, fewer than the 5 pooled connections", Number.isInteger(JOB_CONCURRENCY) && JOB_CONCURRENCY >= 2 && JOB_CONCURRENCY <= 4, String(JOB_CONCURRENCY));

// ---- W2: validTimeInterval cleared with null ----
const cfg = { issuerId: "3388000000000000000", clientEmail: "x@y", privateKey: "", apiBase: "", tokenUrl: "", keysUrl: "" };
const content = (expiresAt: Date | null): PassContent =>
  ({
    lang: "ar", cardName: "بطاقة", serial: "000000-000-001", holder: "عميل", removed: false, voided: false, expiresAt,
    header: { key: "h", label: "الأختام", value: "3" }, fields: [{ key: "f1", label: "الأختام", value: "3" }], aux: [], back: [], links: [],
    barcode: { format: "qr", message: "ABCDEFGHJKLM", altText: "ABCD-EFGH-JKLM" }, locations: [],
  }) as unknown as PassContent;
const row = { id: "cc1", card: { id: "card1" } } as unknown as Parameters<typeof loyaltyObject>[0];
const withEnd = loyaltyObject(row, content(new Date("2027-01-01T00:00:00Z")), cfg, "https://silah.example", "v1");
const noEnd = loyaltyObject(row, content(null), cfg, "https://silah.example", "v1");
check("an expiring card sends its end date", JSON.stringify(withEnd.validTimeInterval) === JSON.stringify({ end: { date: "2027-01-01T00:00:00.000Z" } }), JSON.stringify(withEnd.validTimeInterval));
check("a card without expiry sends validTimeInterval: null (clears an old end on PATCH)", "validTimeInterval" in noEnd && noEnd.validTimeInterval === null);

// ---- second hunt (docs/REVIEW-2026-12-21B-HUNT.md), the pure parts ----
// MDE-1: no discount below the lowest tier's own threshold
{
  const disc = defaultConfig("discount", "خصم");
  disc.settings.discountTiers = [{ spend: 500, percent: 5 }, { spend: 1500, percent: 10 }] as typeof disc.settings.discountTiers;
  check("MDE-1: 0 ر.س spent → 0%", currentDiscount(disc, 0) === 0);
  check("MDE-1: 499 → 0%", currentDiscount(disc, 499) === 0);
  check("MDE-1: 500 → 5%", currentDiscount(disc, 500) === 5);
  check("MDE-1: 1500 → 10%", currentDiscount(disc, 1500) === 10);
}
// MDE-2: a multipass renewal gives a day-based pack its own validity, and an expired pack can be renewed
{
  const mp = defaultConfig("multipass", "باقة");
  mp.settings.visitsTotal = 10;
  mp.settings.expiry = { mode: "days", date: "", days: 30 };
  const expired = { balance: 0, stamps: 0, points: 0, visits: 10, rewardsAvailable: 0, rewardsRedeemed: 0, totalSpend: 0, used: false, expiresAt: ago(2 * DAY), lastVisitAt: ago(5 * DAY) } as unknown as CardState;
  const renewed = applyScan(mp, expired, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  check("MDE-2: an expired pack can be renewed", renewed.ok, JSON.stringify(renewed));
  const exp = renewed.ok ? (renewed.update as { expiresAt?: Date }).expiresAt : undefined;
  check("MDE-2: the renewal is valid ~30 days from now (not from the old end)", !!exp && exp.getTime() > now.getTime() + 29 * DAY && exp.getTime() < now.getTime() + 31 * DAY, String(exp));
  check("MDE-2: the visits start again", renewed.ok && (renewed.update as { visits?: number }).visits === 0);
  const live = { ...expired, visits: 3, expiresAt: new Date(now.getTime() + 10 * DAY) } as unknown as CardState;
  const early = applyScan(mp, live, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  const exp2 = early.ok ? (early.update as { expiresAt?: Date }).expiresAt : undefined;
  check("MDE-2: renewing a live pack adds the days to its current end", !!exp2 && exp2.getTime() > now.getTime() + 39 * DAY, String(exp2));
  const unlimited = defaultConfig("multipass", "باقة");
  unlimited.settings.visitsTotal = 10;
  const r3 = applyScan(unlimited, { ...live, expiresAt: null } as unknown as CardState, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  check("MDE-2: an unlimited pack keeps no expiry on renewal", r3.ok && !("expiresAt" in (r3.update as object)), JSON.stringify(r3));
  // review R40-C2: a renewal never answers ok with a past expiry left in place
  const r4 = applyScan(unlimited, expired, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  check("MDE-2: an expired pack of a card without programme expiry (a link set the date) renews open-ended", r4.ok && (r4.update as { expiresAt?: Date | null }).expiresAt === null, JSON.stringify(r4));
  const dated = defaultConfig("multipass", "باقة");
  dated.settings.visitsTotal = 10;
  dated.settings.expiry = { mode: "date", date: "2026-01-01", days: 0 };
  const r5 = applyScan(dated, expired, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  check("MDE-2: a pack whose fixed programme date passed is refused with the reason, not «renewed»", !r5.ok && /تاريخ ثابت/.test((r5 as { error?: string }).error ?? ""), JSON.stringify(r5));
}
// MDE-5: a spend from a balance needs its amount (never «qty» = 1)
{
  const cb = defaultConfig("cashback", "استرداد");
  const st = { balance: 50, stamps: 0, points: 0, visits: 1, rewardsAvailable: 0, rewardsRedeemed: 0, totalSpend: 100, used: false, expiresAt: null, lastVisitAt: null } as unknown as CardState;
  const r = applyScan(cb, st, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  check("MDE-5: a cashback spend without an amount is refused", !r.ok, JSON.stringify(r));
  const g = defaultConfig("gift", "هدية");
  const rg = applyScan(g, { ...st, balance: 100 } as unknown as CardState, { action: "redeem", purchase: 0, qty: 1, lastVisitAt: null, now });
  check("MDE-5: a gift spend without an amount is refused", !rg.ok, JSON.stringify(rg));
}
// MDE-6: happy hours that cross midnight
{
  const hh = { settings: { happyHours: { enabled: true, days: [0], from: "22:00", to: "01:00", multiplier: 2 } } } as unknown as ReturnType<typeof defaultConfig>;
  // Sunday 2026-12-06 Riyadh: 23:00 Sunday = 20:00Z Sunday; 00:30 Monday = 21:30Z Sunday; 01:30 Monday = 22:30Z Sunday
  check("MDE-6: 23:00 on the chosen day is inside", inHappyHours(hh, new Date(Date.UTC(2026, 11, 6, 20, 0))));
  check("MDE-6: 00:30 after midnight still belongs to the day the window started on", inHappyHours(hh, new Date(Date.UTC(2026, 11, 6, 21, 30))));
  check("MDE-6: 01:30 is outside (the window ended at 01:00)", !inHappyHours(hh, new Date(Date.UTC(2026, 11, 6, 22, 30))));
  check("MDE-6: 23:00 on another weekday is outside", !inHappyHours(hh, new Date(Date.UTC(2026, 11, 7, 20, 0))));
  check("MDE-6: 00:30 Sunday (window started Saturday) is outside when only Sunday is chosen", !inHappyHours(hh, new Date(Date.UTC(2026, 11, 5, 21, 30))));
  const day = { settings: { happyHours: { enabled: true, days: [0], from: "09:00", to: "11:00", multiplier: 2 } } } as unknown as ReturnType<typeof defaultConfig>;
  check("MDE-6: a same-day window still works (10:00 Sunday)", inHappyHours(day, new Date(Date.UTC(2026, 11, 6, 7, 0))));
  const cfgV = defaultConfig("stamp", "x");
  cfgV.settings.happyHours = { enabled: true, days: [0], from: "22:00", to: "01:00", multiplier: 2 };
  check("MDE-6: validation accepts an overnight window", !Object.keys(validateConfig(cfgV)).some((k) => k.startsWith("settings.happyHours")), JSON.stringify(validateConfig(cfgV)));
  cfgV.settings.happyHours = { enabled: true, days: [0], from: "22:00", to: "22:00", multiplier: 2 };
  check("MDE-6: validation refuses a zero-length window", !!validateConfig(cfgV)["settings.happyHours.to"]);
}
// PH-1: in-app browsers
check("PH-1: Instagram on iPhone is an in-app browser", inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0"));
check("PH-1: Snapchat on Android is", inAppBrowser("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36 Snapchat/12.0"));
check("PH-1: an Android WebView is", inAppBrowser("Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120 Mobile Safari/537.36"));
check("PH-1: plain Safari is not", !inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"));
check("PH-1: plain Chrome on Android is not", !inAppBrowser("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"));
// SEC2-1 (the JSON body cap) is covered by tests/e2e/round40.spec.ts: lib/http.ts imports next/server, which this
// pure runner cannot load.

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
