import "server-only";
import { db } from "../../src/lib/db";
import { getPlan } from "../../src/config/plans";
import { merchantRfm, rfmSegment, type RfmSeg } from "../../src/lib/rfm";
import { AR_MONTHS, AR_WEEKDAYS } from "../../src/components/dashboard/time";
import { ageFrom } from "../../src/components/dashboard/stats";

/* ---------------- periods ---------------- */

export const PERIODS = [
  ["today", "اليوم"],
  ["7d", "7 أيام"],
  ["4w", "4 أسابيع"],
  ["6m", "6 أشهر"],
  ["12m", "12 شهرًا"],
  ["mtd", "منذ بداية الشهر"],
  ["custom", "مخصص"],
] as const;
export type PeriodKey = (typeof PERIODS)[number][0];
export type Bucket = "hour" | "day" | "month";
export type Range = { period: PeriodKey; start: Date; end: Date; prevStart: Date; prevEnd: Date; bucket: Bucket; from: string; to: string };

const DAY = 864e5;
/*
 * Every calendar boundary is a Riyadh (Asia/Riyadh, UTC+3 all year, no DST) boundary, whatever time zone the server runs
 * in: "today" starts at 00:00 Saudi time, months start on the 1st in Saudi time, chart buckets are Saudi hours / days.
 */
const OFF = 3 * 3600 * 1000;
/** Riyadh wall-clock parts of an instant. */
export const riyadhParts = (t: Date) => {
  const x = new Date(t.getTime() + OFF);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), h: x.getUTCHours(), wd: x.getUTCDay(), ms: (t.getTime() + OFF) % DAY };
};
/** The instant of Riyadh y-m-d 00:00 (+ms); month/day overflow rolls over like Date.UTC. */
const rDate = (y: number, m: number, d: number, ms = 0) => new Date(Date.UTC(y, m, d) - OFF + ms);
const dayStart = (t: Date) => {
  const p = riyadhParts(t);
  return rDate(p.y, p.m, p.d);
};
const iso = (t: Date) => {
  const p = riyadhParts(t);
  return `${p.y}-${String(p.m + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};
/** Today's date in Riyadh as yyyy-mm-dd (max for the custom range picker). */
export const riyadhToday = (now = new Date()) => iso(now);
const parseDay = (s?: string) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const x = rDate(y, m - 1, d);
  return Number.isFinite(x.getTime()) ? x : null;
};
/** Same Riyadh wall-clock time k months earlier (day clamped to the shorter month: 31 Mar → 28/29 Feb). */
const monthsBack = (t: Date, k: number) => {
  const p = riyadhParts(t);
  const last = new Date(Date.UTC(p.y, p.m - k + 1, 0)).getUTCDate();
  return rDate(p.y, p.m - k, Math.min(p.d, last), p.ms);
};

/**
 * The comparison period has the same length and the same position in its day / month: today 00:00→now is compared with
 * yesterday 00:00→the same time; 7 days with the 7 days before; month-to-date with the previous month up to the same day
 * and time; 6/12 months with the same months one span earlier. (Comparing "this morning" with "yesterday evening" made
 * every KPI read ▼100% before noon.)
 */
export function resolveRange(p: string | undefined, fromS: string | undefined, toS: string | undefined, now = new Date()): Range {
  const period = (PERIODS.some(([k]) => k === p) ? p : "today") as PeriodKey;
  const d0 = dayStart(now);
  const t = riyadhParts(now);
  let start = d0;
  let end = now;
  let bucket: Bucket = "day";
  let back: (x: Date) => Date = (x) => new Date(x.getTime() - DAY);
  const days = (n: number) => (x: Date) => new Date(x.getTime() - n * DAY);
  switch (period) {
    case "today": bucket = "hour"; break;
    case "7d": start = new Date(d0.getTime() - 6 * DAY); back = days(7); break;
    case "4w": start = new Date(d0.getTime() - 27 * DAY); back = days(28); break;
    case "6m": start = rDate(t.y, t.m - 5, 1); bucket = "month"; back = (x) => monthsBack(x, 6); break;
    case "12m": start = rDate(t.y, t.m - 11, 1); bucket = "month"; back = (x) => monthsBack(x, 12); break;
    case "mtd": start = rDate(t.y, t.m, 1); back = (x) => monthsBack(x, 1); break;
    case "custom": {
      let a = parseDay(fromS) ?? new Date(d0.getTime() - 29 * DAY);
      let b = parseDay(toS) ?? d0;
      if (a > b) [a, b] = [b, a];
      if (b > d0) b = d0;
      if (a > b) a = new Date(b);
      start = a;
      end = new Date(b.getTime() + DAY - 1);
      if (end > now) end = now;
      const n = Math.round((b.getTime() - a.getTime()) / DAY) + 1;
      bucket = n === 1 ? "hour" : n > 92 ? "month" : "day";
      back = days(n);
      break;
    }
  }
  const prevStart = back(start);
  // never overlap the current period
  const prevEnd = new Date(Math.min(back(end).getTime(), start.getTime() - 1));
  return { period, start, end, prevStart, prevEnd, bucket, from: iso(start), to: iso(end) };
}

const p2 = (n: number) => String(n).padStart(2, "0");
/** Full date for tooltips (Riyadh calendar): «الخميس 04/12/2026». */
export const fullDate = (d: Date) => {
  const p = riyadhParts(d);
  return `${AR_WEEKDAYS[p.wd]} ${p2(p.d)}/${p2(p.m + 1)}/${p.y}`;
};
/** «4 ديسمبر 2026» in the Riyadh calendar. */
export const riyadhArDate = (d: Date) => {
  const p = riyadhParts(d);
  return `${p.d} ${AR_MONTHS[p.m]} ${p.y}`;
};
/** dd/mm/yyyy in the Riyadh calendar. */
export const riyadhDmy = (d: Date) => {
  const p = riyadhParts(d);
  return `${p2(p.d)}/${p2(p.m + 1)}/${p.y}`;
};

/** Chart buckets: `label` is the short axis label, `full` the tooltip title (full Arabic date). */
function makeBuckets(r: Range) {
  const out: { label: string; full: string; key: number }[] = [];
  if (r.bucket === "hour") {
    const day = fullDate(r.start);
    for (let h = 0; h < 24; h++) out.push({ label: `${p2(h)}:00`, full: `${day} · ${p2(h)}:00–${p2(h)}:59`, key: h });
  } else if (r.bucket === "month") {
    const a = riyadhParts(r.start);
    const b = riyadhParts(r.end);
    const n = (b.y - a.y) * 12 + b.m - a.m + 1;
    for (let i = 0; i < n; i++) {
      const d = new Date(Date.UTC(a.y, a.m + i, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      out.push({ label: `${AR_MONTHS[m]}${m === 0 || i === 0 || i === n - 1 ? " " + y : ""}`, full: `${AR_MONTHS[m]} ${y}`, key: i });
    }
  } else {
    const s = dayStart(r.start);
    const n = Math.floor((r.end.getTime() - s.getTime()) / DAY) + 1;
    for (let i = 0; i < n; i++) {
      const d = new Date(s.getTime() + i * DAY + 12 * 3600 * 1000);
      const p = riyadhParts(d);
      out.push({ label: `${p2(p.d)}/${p2(p.m + 1)}`, full: fullDate(d), key: i });
    }
  }
  return out;
}

function bucketIndex(r: Range, d: Date) {
  if (r.bucket === "hour") return riyadhParts(d).h;
  if (r.bucket === "month") {
    const a = riyadhParts(r.start);
    const b = riyadhParts(d);
    return (b.y - a.y) * 12 + b.m - a.m;
  }
  return Math.round((dayStart(d).getTime() - dayStart(r.start).getTime()) / DAY);
}

/* ---------------- helpers ---------------- */

const VISIT_KINDS = ["stamp", "points", "spend", "cashback", "visit"];
type TxLite = { kind: string; purchase: number; isNew: boolean; amount: number; createdAt: Date; managerId: string | null; customerCard: { referredById: string | null; customerId: string } };
const isVisit = (t: { kind: string; purchase: number }) => VISIT_KINDS.includes(t.kind) || (t.kind === "redeem" && t.purchase > 0);

/** % change; null when there is no base to compare with. */
export function pct(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return null;
  if (prev === 0) return cur === 0 ? 0 : null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}
const safeDiv = (a: number, b: number) => (b > 0 && Number.isFinite(a) ? a / b : 0);
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + (f(x) || 0), 0);

/**
 * Revenue split (docs/GLOSSARY-AR.md), three DISJOINT groups that always add up to the total:
 *   returning = repeat visits of customers who did not come through a referral («إيرادات العملاء العائدين»)
 *   referral  = every purchase by a referred customer («إيرادات الإحالات»)
 *   newOnly   = first visits of non-referred customers («إيرادات العملاء الجدد»)
 *   loyalty   = returning + referral («إيرادات الولاء») → gross = loyalty + newOnly
 */
function revenue(txs: TxLite[]) {
  const v = txs.filter(isVisit);
  const gross = sum(v, (t) => t.purchase);
  const referral = sum(v.filter((t) => t.customerCard.referredById), (t) => t.purchase);
  const returning = sum(v.filter((t) => !t.isNew && !t.customerCard.referredById), (t) => t.purchase);
  const newOnly = sum(v.filter((t) => t.isNew && !t.customerCard.referredById), (t) => t.purchase);
  const newVisits = v.filter((t) => t.isNew).length;
  return { visits: v, gross, referral, returning, newOnly, loyalty: returning + referral, newVisits, repeatVisits: v.length - newVisits };
}

function ageOf(extra: string, now: Date): number | null {
  try {
    const x = JSON.parse(extra || "{}") as Record<string, unknown>;
    let y: number | null = null;
    if (typeof x.dob === "string") {
      const m = x.dob.match(/(\d{4})/);
      if (m) y = Number(m[1]);
    }
    if (!y && typeof x.birthYear === "number") y = x.birthYear;
    if (!y) return null;
    // the current rule (round 41, TIME-5: Riyadh calendar with month and day), so only real regressions differ
    return ageFrom(typeof x.dob === "string" ? x.dob : null, typeof x.birthYear === "number" ? x.birthYear : null, now);
  } catch {
    return null;
  }
}

export const AGE_GROUPS = ["أقل من 18", "18–24", "25–34", "35–44", "45–54", "55+"] as const;
const ageGroup = (a: number) => (a < 18 ? 0 : a < 25 ? 1 : a < 35 ? 2 : a < 45 ? 3 : a < 55 ? 4 : 5);

/* ---------------- main ---------------- */

export type DashStats = Awaited<ReturnType<typeof dashboardStats>>;

export async function dashboardStats(m: { id: string; plan: string; settings: string; trial?: boolean; trialEndsAt?: Date | null }, r: Range, cardId: string | null) {
  const now = new Date();
  const ccWhere = cardId ? { cardId } : { card: { merchantId: m.id } };
  const txBase = { merchantId: m.id, ...(cardId ? { customerCard: { cardId } } : {}) };
  // test-mode transactions (made while the card was not active) never count toward revenue / visits / stats
  // scanner «تراجع»: the undone operation (device "…:undone") and its reverse row ("…:undo") are both left out → net zero
  const txLive = { ...txBase, test: false, NOT: { device: { contains: ":undo" } } };
  const txSelect = { kind: true, purchase: true, isNew: true, amount: true, createdAt: true, managerId: true, customerCard: { select: { referredById: true, customerId: true } } } as const;

  const [cur, prev, spendToEnd, spendToPrev, custToEnd, custToPrev, ccs, feedback, timeline, managers] = await Promise.all([
    db.transaction.findMany({ where: { ...txLive, createdAt: { gte: r.start, lte: r.end } }, select: txSelect }),
    db.transaction.findMany({ where: { ...txLive, createdAt: { gte: r.prevStart, lte: r.prevEnd } }, select: txSelect }),
    db.transaction.aggregate({ where: { ...txLive, createdAt: { lte: r.end } }, _sum: { purchase: true } }),
    db.transaction.aggregate({ where: { ...txLive, createdAt: { lte: r.prevEnd } }, _sum: { purchase: true } }),
    db.customer.count({ where: { merchantId: m.id, createdAt: { lte: r.end }, ...(cardId ? { cards: { some: { cardId } } } : {}) } }),
    db.customer.count({ where: { merchantId: m.id, createdAt: { lte: r.prevEnd }, ...(cardId ? { cards: { some: { cardId } } } : {}) } }),
    db.customerCard.findMany({
      where: { ...ccWhere, status: { not: "removed" } },
      select: {
        id: true, code: true, visits: true, lastVisitAt: true, createdAt: true, points: true, balance: true, referredById: true, referralStamps: true,
        installedVia: true, pushOptIn: true, totalSpend: true,
        customer: { select: { id: true, name: true, gender: true, extra: true } },
      },
    }),
    db.feedback.findMany({ where: { merchantId: m.id, createdAt: { gte: r.start, lte: r.end } }, orderBy: { createdAt: "desc" }, include: { customer: { select: { name: true } } } }),
    db.transaction.findMany({
      where: { ...txBase, createdAt: { gte: r.start, lte: r.end } },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { customerCard: { select: { customerId: true, customer: { select: { name: true } }, card: { select: { name: true } } } }, manager: { select: { name: true } } },
    }),
    db.manager.findMany({ where: { merchantId: m.id }, select: { id: true, name: true } }),
  ]);

  const a = revenue(cur);
  const b = revenue(prev);

  // referrals = referred cards issued in the window
  const referredInRange = ccs.filter((c) => c.referredById && c.createdAt >= r.start && c.createdAt <= r.end);
  const referredPrev = ccs.filter((c) => c.referredById && c.createdAt >= r.prevStart && c.createdAt <= r.prevEnd).length;

  // chart buckets — same disjoint split as revenue() above; loyalty = returning + referral
  const buckets = makeBuckets(r).map((x) => ({ ...x, gross: 0, loyalty: 0, returning: 0, referral: 0, newOnly: 0, newV: 0, repeatV: 0, refs: 0 }));
  for (const t of a.visits) {
    const k = buckets[bucketIndex(r, t.createdAt)];
    if (!k) continue;
    const referred = !!t.customerCard.referredById;
    k.gross += t.purchase;
    if (referred) k.referral += t.purchase;
    else if (t.isNew) k.newOnly += t.purchase;
    else k.returning += t.purchase;
    if (referred || !t.isNew) k.loyalty += t.purchase;
    if (t.isNew) k.newV++;
    else k.repeatV++;
  }
  for (const c of referredInRange) {
    const k = buckets[bucketIndex(r, c.createdAt)];
    if (k) k.refs++;
  }

  // finance
  const plan = getPlan(m.plan);
  const months = Math.max(1 / 30, (r.end.getTime() - r.start.getTime()) / (30 * DAY));
  const investment = plan.priceMonthly * months;
  // during the free trial nothing is paid yet: ROI uses the plan price the merchant will pay after the trial
  const onTrial = !!m.trial && (!m.trialEndsAt || m.trialEndsAt.getTime() > now.getTime());
  const roi = safeDiv(a.loyalty, investment);
  const roiPrev = safeDiv(b.loyalty, investment);
  const clv = safeDiv(spendToEnd._sum.purchase ?? 0, custToEnd);
  const clvPrev = safeDiv(spendToPrev._sum.purchase ?? 0, custToPrev);
  const aov = safeDiv(a.gross, a.visits.length);
  const aovPrev = safeDiv(b.gross, b.visits.length);

  // performance
  const issued = cur.filter((t) => t.kind === "issue").length;
  const issuedPrev = prev.filter((t) => t.kind === "issue").length;
  const redeemed = cur.filter((t) => t.kind === "redeem").length;
  const redeemedPrev = prev.filter((t) => t.kind === "redeem").length;
  const visitors = new Set(a.visits.map((t) => t.customerCard.customerId)).size;
  const installed = ccs.filter((c) => c.installedVia).length;
  const channels = [
    ["apple", "محفظة iPhone"],
    ["google", "محفظة Android"],
    ["pwa", "تطبيق ويب"],
    ["", "غير مثبتة"],
  ].map(([k, l]) => ({ label: l, value: ccs.filter((c) => (c.installedVia || "") === k).length }));
  const mgrName = new Map(managers.map((x) => [x.id, x.name]));
  const byMgr = new Map<string, number>();
  for (const t of a.visits) {
    const k = t.managerId ? mgrName.get(t.managerId) ?? "موظف محذوف" : "المالك / أخرى";
    byMgr.set(k, (byMgr.get(k) ?? 0) + 1);
  }
  const staff = [...byMgr.entries()].map(([label, value]) => ({ label, value })).sort((x, y) => y.value - x.value).slice(0, 6);

  // members
  const seenCust = new Map<string, (typeof ccs)[number]["customer"]>();
  for (const c of ccs) seenCust.set(c.customer.id, c.customer);
  const members = [...seenCust.values()];
  const gender = { m: 0, f: 0, u: 0 };
  const ageByGender = AGE_GROUPS.map((label) => ({ label, m: 0, f: 0 }));
  let ageUnknown = 0;
  for (const c of members) {
    const g = c.gender === "m" ? "m" : c.gender === "f" ? "f" : "u";
    gender[g]++;
    const age = ageOf(c.extra, now);
    if (age === null || g === "u") {
      ageUnknown++;
      continue;
    }
    ageByGender[ageGroup(age)][g]++;
  }
  const spendBy = new Map<string, { spend: number; visits: number }>();
  for (const t of a.visits) {
    const k = t.customerCard.customerId;
    const v = spendBy.get(k) ?? { spend: 0, visits: 0 };
    v.spend += t.purchase;
    v.visits++;
    spendBy.set(k, v);
  }
  const top5 = [...spendBy.entries()]
    .map(([id, v]) => ({ id, name: seenCust.get(id)?.name ?? "عميل", ...v }))
    .sort((x, y) => y.spend - x.spend || y.visits - x.visits)
    .slice(0, 5);
  const newMembers = ccs.filter((c) => c.createdAt >= r.start && c.createdAt <= r.end).length;

  // reputation
  const dist = [5, 4, 3, 2, 1].map((s) => ({ stars: s, value: feedback.filter((f) => f.rating === s).length }));
  const avgRating = safeDiv(sum(feedback, (f) => f.rating), feedback.length);

  // rfm
  const segs: RfmSeg[] = merchantRfm(m.settings); // the defaults for everyone since 2026-12-20, like stats.ts
  const rfm = segs.map((s) => ({ label: s.name, value: 0 }));
  // per person since round 39 (like stats.ts and lib/segments.ts): visits summed over the customer's live cards here
  // (ccs excludes removed rows), last visit = the latest, else the first card's issue date (≈ the customer's join date)
  const people = new Map<string, { visits: number; last: Date | null; first: Date }>();
  for (const c of ccs) {
    const p = people.get(c.customer.id) ?? { visits: 0, last: null, first: c.createdAt };
    p.visits += c.visits;
    if (c.lastVisitAt && (!p.last || c.lastVisitAt > p.last)) p.last = c.lastVisitAt;
    if (c.createdAt < p.first) p.first = c.createdAt;
    people.set(c.customer.id, p);
  }
  for (const p of people.values()) {
    const name = rfmSegment(p.visits, p.last ?? p.first, segs);
    const row = rfm.find((x) => x.label === name);
    if (row) row.value++;
  }

  // points / balance
  const pointsEarned = sum(cur.filter((t) => t.kind === "points"), (t) => Math.max(0, t.amount));
  const cashbackEarned = sum(cur.filter((t) => t.kind === "cashback"), (t) => Math.max(0, t.amount));
  const pointsOutstanding = sum(ccs, (c) => c.points);
  const balanceOutstanding = sum(ccs, (c) => c.balance);
  const pointHolders = ccs.filter((c) => c.points > 0).length;

  // referral
  const byCode = new Map(ccs.map((c) => [c.id, c]));
  const refCount = new Map<string, number>();
  for (const c of ccs) if (c.referredById) refCount.set(c.referredById, (refCount.get(c.referredById) ?? 0) + 1);
  const topReferrers = [...refCount.entries()]
    .map(([id, n]) => ({ id, name: byCode.get(id)?.customer.name ?? "عميل", customerId: byCode.get(id)?.customer.id ?? "", n, stamps: byCode.get(id)?.referralStamps ?? 0 }))
    .sort((x, y) => y.n - x.n)
    .slice(0, 5);
  const referredTotal = ccs.filter((c) => c.referredById).length;
  const referralStamps = sum(ccs, (c) => c.referralStamps);

  return {
    hero: { gross: a.gross, loyalty: a.loyalty, returning: a.returning, referral: a.referral, newOnly: a.newOnly, newVisits: a.newVisits, repeatVisits: a.repeatVisits, referrals: referredInRange.length },
    chart: buckets.map((k) => ({ label: k.label, full: k.full, gross: k.gross, loyalty: k.loyalty, returning: k.returning, referral: k.referral, newOnly: k.newOnly, newV: k.newV, repeatV: k.repeatV, refs: k.refs })),
    kpi: {
      gross: [a.gross, pct(a.gross, b.gross)] as const,
      loyalty: [a.loyalty, pct(a.loyalty, b.loyalty)] as const,
      clv: [clv, pct(clv, clvPrev)] as const,
      roi: [roi, pct(roi, roiPrev)] as const,
    },
    finance: { returning: a.returning, newOnly: a.newOnly, referral: a.referral, gross: a.gross, grossPct: pct(a.gross, b.gross), loyalty: a.loyalty, loyaltyPct: pct(a.loyalty, b.loyalty), investment, planName: plan.name, planPrice: plan.priceMonthly, onTrial, trialEndsAt: onTrial ? m.trialEndsAt ?? null : null, roi, aov, aovPct: pct(aov, aovPrev) },
    visits: { total: a.visits.length, totalPct: pct(a.visits.length, b.visits.length), newV: a.newVisits, repeatV: a.repeatVisits, referralV: a.visits.filter((t) => t.customerCard.referredById).length, visitors, perVisitor: safeDiv(a.visits.length, visitors) },
    performance: { issued, issuedPct: pct(issued, issuedPrev), redeemed, redeemedPct: pct(redeemed, redeemedPrev), activeCards: ccs.length, installRate: safeDiv(installed, ccs.length) * 100, pushRate: safeDiv(ccs.filter((c) => c.pushOptIn).length, ccs.length) * 100, returning: safeDiv(ccs.filter((c) => c.visits >= 2).length, ccs.length) * 100, channels, staff },
    members: { total: members.length, newMembers, gender, ageByGender, ageUnknown, top5 },
    reputation: { count: feedback.length, avg: avgRating, dist, recent: feedback.slice(0, 4).map((f) => ({ id: f.id, name: f.customer.name, rating: f.rating, comment: f.comment, at: f.createdAt })) },
    rfm,
    points: { pointsEarned, cashbackEarned, pointsOutstanding, balanceOutstanding, pointHolders },
    referral: { inRange: referredInRange.length, inRangePct: pct(referredInRange.length, referredPrev), total: referredTotal, stamps: referralStamps, revenue: a.referral, top: topReferrers },
    // the live feed still shows test operations (marked), so a new owner sees their first test stamp
    timeline: timeline.map((t) => ({ id: t.id, test: t.test, kind: t.kind, amount: t.amount, purchase: t.purchase, at: t.createdAt, customer: t.customerCard.customer.name, customerId: t.customerCard.customerId, card: t.customerCard.card.name, manager: t.manager?.name ?? null })),
  };
}
