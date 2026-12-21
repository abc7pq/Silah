import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getPlan } from "@/config/plans";
import { merchantRfm } from "@/lib/rfm";
import { REFERRAL_NOTES } from "@/lib/scanner";
import { VISIT_KINDS as VISIT_TX_KINDS } from "@/lib/pushRules";
import { AR_MONTHS, AR_WEEKDAYS } from "./time";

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
/**
 * A JS instant as the `timestamp(3)` Prisma stores on Postgres (UTC wall clock, no zone). The ISO text is cast
 * explicitly so the comparison never depends on the connection's TimeZone setting.
 */
const ts = (d: Date) => Prisma.sql`(${d.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
/** The Riyadh wall clock of a transaction's instant (alias t), for the chart buckets: createdAt + OFF. */
const riyadhSql = Prisma.sql`(t."createdAt" + INTERVAL '3 hours')`;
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

const VISIT_KINDS = [...VISIT_TX_KINDS];

/** % change; null when there is no base to compare with. */
export function pct(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return null;
  if (prev === 0) return cur === 0 ? 0 : null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}
const safeDiv = (a: number, b: number) => (b > 0 && Number.isFinite(a) ? a / b : 0);
/** Postgres returns COUNT as bigint (a BigInt in JS) and SUM(float8) as a number; everything here fits a number. */
const num = (v: unknown) => (typeof v === "bigint" ? Number(v) : Number(v) || 0);
/** A boolean column or expression (Postgres gives a real boolean; 0 / 1 are accepted too). */
const bool = (v: unknown) => v === true || num(v) === 1;

/**
 * Revenue split (docs/GLOSSARY-AR.md), three DISJOINT groups that always add up to the total:
 *   returning = repeat visits of customers who did not come through a referral («إيرادات العملاء العائدين»)
 *   referral  = every purchase by a referred customer («إيرادات الإحالات»)
 *   newOnly   = first visits of non-referred customers («إيرادات العملاء الجدد»)
 *   loyalty   = returning + referral («إيرادات الولاء») → gross = loyalty + newOnly
 * Computed from the (isNew × referred) groups of the visit transactions, not from the rows.
 */
type VisitGroup = { isNew: boolean; referred: boolean; n: number; purchase: number };
function revenue(groups: VisitGroup[]) {
  const pick = (f: (g: VisitGroup) => boolean) => groups.filter(f).reduce((s, g) => s + g.purchase, 0);
  const count = (f: (g: VisitGroup) => boolean) => groups.filter(f).reduce((s, g) => s + g.n, 0);
  const gross = pick(() => true);
  const referral = pick((g) => g.referred);
  const returning = pick((g) => !g.isNew && !g.referred);
  const newOnly = pick((g) => g.isNew && !g.referred);
  const visits = count(() => true);
  const newVisits = count((g) => g.isNew);
  return { visits, gross, referral, returning, newOnly, loyalty: returning + referral, newVisits, repeatVisits: visits - newVisits, referralV: count((g) => g.referred) };
}

/** {y, m, d} of a stored birth date: «dd/mm/yyyy» (join form, dashboard), «yyyy-mm-dd», or any text with a 4-digit year
 *  (m, d = 0 when only the year is known); null without a year. */
function birthParts(s: unknown): { y: number; m: number; d: number } | null {
  if (typeof s !== "string") return null;
  const iso = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return { y: +iso[1], m: +iso[2], d: +iso[3] };
  const dmy = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (dmy) return { y: +dmy[3], m: +dmy[2], d: +dmy[1] };
  const y = s.match(/(\d{4})/);
  return y ? { y: +y[1], m: 0, d: 0 } : null;
}

/** Age on the Riyadh calendar (review 2026-12-21C, TIME-5: was the host's UTC year minus the birth year, one year too old
 *  before the birthday and around New Year). Sources in order: extra.dob, the customer's birthday column when it carries
 *  a year (dashboard add / profile / import), extra.birthYear. null when unknown. */
export function ageFrom(dob: unknown, birthYear: unknown, now: Date, birthday?: unknown): number | null {
  const p = birthParts(dob) ?? birthParts(birthday) ?? (typeof birthYear === "number" && Number.isFinite(birthYear) ? { y: Math.trunc(birthYear), m: 0, d: 0 } : null);
  const t = riyadhParts(now);
  const ty = t.y, tm = t.m + 1;
  if (!p || p.y < 1900 || p.y > ty) return null;
  // the birthday has not come yet this year (only when month and day are known)
  const before = p.m > 0 && (tm < p.m || (tm === p.m && t.d < p.d));
  const age = ty - p.y - (before ? 1 : 0);
  return age < 0 ? null : age;
}

export const AGE_GROUPS = ["أقل من 18", "18–24", "25–34", "35–44", "45–54", "55+"] as const;
const ageGroup = (a: number) => (a < 18 ? 0 : a < 25 ? 1 : a < 35 ? 2 : a < 45 ? 3 : a < 55 ? 4 : 5);

/* ---------------- main ---------------- */

export type DashStats = Awaited<ReturnType<typeof dashboardStats>>;

/**
 * Every number on the dashboard home as database aggregates (counts, sums, GROUP BY) instead of loading the merchant's
 * transactions and customer cards and reducing them in JS: the page used to read every transaction of the period twice
 * (current and comparison) and every customer card with its customer on each view. Where Prisma cannot express a group
 * (a bucket by Riyadh hour / day / month, a split by the card's referrer, RFM segments, ages inside the `extra` JSON)
 * a small raw Postgres query does it; every filter is the same as the Prisma one next to it. Dates are `timestamp(3)`
 * columns holding UTC (Prisma's convention), Riyadh is UTC+3 all year (OFF), so the Riyadh wall clock is createdAt + 3 h.
 */
export async function dashboardStats(m: { id: string; plan: string; settings: string; trial?: boolean; trialEndsAt?: Date | null }, r: Range, cardId: string | null) {
  const now = new Date();
  // live customer cards of the merchant (or of one card)
  const ccLive: Prisma.CustomerCardWhereInput = { ...(cardId ? { cardId } : { card: { merchantId: m.id } }), status: { not: "removed" } };
  // test-mode transactions (made while the card was not active) never count toward revenue / visits / stats
  // scanner «تراجع»: the undone operation (device "…:undone") and its reverse row ("…:undo") are both left out → net zero
  const txLive = (from: Date, to: Date): Prisma.TransactionWhereInput => ({
    merchantId: m.id,
    ...(cardId ? { customerCard: { cardId } } : {}),
    test: false,
    NOT: { device: { contains: ":undo" } },
    // referral payouts are rows of kind stamp / points but not visits (review 2026-12-19B, M21), as stampsToday counts
    note: { notIn: REFERRAL_NOTES },
    createdAt: { gte: from, lte: to },
  });
  // the same filters for the raw queries (alias t = Transaction, cc = CustomerCard)
  const sqlTx = (from: Date, to: Date, visitsOnly: boolean) => Prisma.sql`
    t."merchantId" = ${m.id} AND t."test" = false AND t."device" NOT LIKE '%:undo%'
    AND t."note" NOT IN (${Prisma.join(REFERRAL_NOTES)})
    AND t."createdAt" >= ${ts(from)} AND t."createdAt" <= ${ts(to)}
    ${cardId ? Prisma.sql`AND cc."cardId" = ${cardId}` : Prisma.empty}
    ${visitsOnly ? Prisma.sql`AND (t."kind" IN (${Prisma.join(VISIT_KINDS)}) OR (t."kind" = 'redeem' AND t."purchase" > 0))` : Prisma.empty}`;
  const sqlCc = Prisma.sql`k."merchantId" = ${m.id} AND cc."status" <> 'removed' ${cardId ? Prisma.sql`AND cc."cardId" = ${cardId}` : Prisma.empty}`;

  /**
   * ONE pass over the period's transactions, grouped by everything the page needs: chart bucket, isNew, the card's
   * referrer flag, kind, staff member and whether the row is a visit. A few hundred groups come back instead of every
   * row, and every revenue / visit / kind / staff number is a sum over them. `detailed` (current period) adds the bucket
   * and the staff member; the comparison period only needs the totals.
   */
  type TxGroup = { b: number; isNew: boolean; referred: boolean; kind: string; managerId: string | null; visit: boolean; n: number; purchase: number; pos: number };
  const txGroups = async (from: Date, to: Date, detailed: boolean): Promise<TxGroup[]> => {
    const rows = await db.$queryRaw<{ b: unknown; isNew: unknown; referred: unknown; kind: string; managerId: string | null; visit: unknown; n: unknown; purchase: unknown; pos: unknown }[]>`
      SELECT ${detailed ? bucketSql : Prisma.sql`0::int`} AS b, t."isNew" AS "isNew", (cc."referredById" IS NOT NULL) AS referred, t."kind" AS kind,
        ${detailed ? Prisma.sql`t."managerId"` : Prisma.sql`NULL::text`} AS "managerId",
        (t."kind" IN (${Prisma.join(VISIT_KINDS)}) OR (t."kind" = 'redeem' AND t."purchase" > 0)) AS visit,
        COUNT(*) AS n, COALESCE(SUM(t."purchase"), 0)::float8 AS purchase, COALESCE(SUM(CASE WHEN t."amount" > 0 THEN t."amount" ELSE 0 END), 0)::float8 AS pos
      FROM "Transaction" t JOIN "CustomerCard" cc ON cc."id" = t."customerCardId"
      WHERE ${sqlTx(from, to, false)}
      GROUP BY 1, 2, 3, 4, 5, 6`;
    return rows.map((g) => ({ b: num(g.b), isNew: bool(g.isNew), referred: bool(g.referred), kind: g.kind, managerId: g.managerId, visit: bool(g.visit), n: num(g.n), purchase: num(g.purchase), pos: num(g.pos) }));
  };

  // chart bucket of a transaction, in SQL, exactly as bucketIndex() computes it (Riyadh wall clock = createdAt + OFF)
  const bucketSql = (() => {
    if (r.bucket === "hour") return Prisma.sql`EXTRACT(HOUR FROM ${riyadhSql})::int`;
    if (r.bucket === "month") {
      const a = riyadhParts(r.start);
      return Prisma.sql`(EXTRACT(YEAR FROM ${riyadhSql})::int * 12 + EXTRACT(MONTH FROM ${riyadhSql})::int - 1) - ${a.y * 12 + a.m}::int`;
    }
    // Riyadh day number since 1970-01-01, minus the range's first day
    const startDay = Math.floor((dayStart(r.start).getTime() + OFF) / DAY);
    return Prisma.sql`(${riyadhSql}::date - DATE '1970-01-01') - ${startDay}::int`;
  })();

  // RFM segments as one CASE: the first matching segment in the merchant's order, -1 = none (counted as «خامل»).
  // Banded per PERSON like the customers list and the profile (lib/segments.ts: visits summed over ALL the customer's
  // cards, removed ones included, last visit = the latest, else the customer's join date), so a customer with two
  // cards is one customer in the same segment everywhere; counted only while they hold a live card, like the
  // «إجمالي العملاء» tile (verification review 2026-12-21, DASH-2). `p` is the per-customer subselect.
  const segs = merchantRfm(m.settings);
  const maxF = Math.max(...segs.map((s) => s.fTo));
  const maxR = Math.max(...segs.map((s) => s.rTo));
  const nowMs = now.getTime();
  const segCase = segs.map((s, i) => {
    // f = min(visits, maxF) within [fFrom, fTo]; r = min(days since last visit (or join), maxR) within [rFrom, rTo]
    const fOk = s.fFrom > maxF ? Prisma.sql`FALSE` : s.fTo >= maxF ? Prisma.sql`p."visits" >= ${s.fFrom}::int` : Prisma.sql`p."visits" >= ${s.fFrom}::int AND p."visits" <= ${s.fTo}::int`;
    const last = Prisma.sql`p."last"`;
    const rOk =
      s.rFrom > maxR ? Prisma.sql`FALSE` : s.rTo >= maxR ? Prisma.sql`${last} <= ${ts(new Date(nowMs - s.rFrom * DAY))}` : Prisma.sql`${last} <= ${ts(new Date(nowMs - s.rFrom * DAY))} AND ${last} > ${ts(new Date(nowMs - (s.rTo + 1) * DAY))}`;
    return Prisma.sql`WHEN (${fOk}) AND (${rOk}) THEN ${i}`;
  });

  const [
    curRows, prevRows, visitorRows, top5Rows,
    spendToEnd, spendToPrev, custToEnd, custToPrev,
    ccAgg, installed, pushOpt, returningCards, pointHolders, referredTotal, newMembers, channelRows, membersTotal, ageRows, rfmRows, referredInRange, referredPrev, topRefRows,
    fbAgg, fbDist, fbRecent, timeline, managers,
  ] = await Promise.all([
    txGroups(r.start, r.end, true),
    txGroups(r.prevStart, r.prevEnd, false),
    // distinct customers with a visit in the period (a nested Prisma relation filter here took 23 s on 100k rows)
    db.$queryRaw<{ n: unknown }[]>`
      SELECT COUNT(DISTINCT cc."customerId") AS n
      FROM "Transaction" t JOIN "CustomerCard" cc ON cc."id" = t."customerCardId"
      WHERE ${sqlTx(r.start, r.end, true)}`,
    db.$queryRaw<{ id: string; name: string; spend: unknown; visits: unknown }[]>`
      SELECT cc."customerId" AS id, c."name" AS name, COALESCE(SUM(t."purchase"), 0)::float8 AS spend, COUNT(*) AS visits
      FROM "Transaction" t JOIN "CustomerCard" cc ON cc."id" = t."customerCardId" JOIN "Customer" c ON c."id" = cc."customerId"
      WHERE ${sqlTx(r.start, r.end, true)}
      GROUP BY cc."customerId", c."name" ORDER BY spend DESC, visits DESC LIMIT 5`,
    db.transaction.aggregate({ where: { ...txLive(new Date(0), r.end) }, _sum: { purchase: true } }),
    db.transaction.aggregate({ where: { ...txLive(new Date(0), r.prevEnd) }, _sum: { purchase: true } }),
    db.customer.count({ where: { merchantId: m.id, createdAt: { lte: r.end }, ...(cardId ? { cards: { some: { cardId } } } : {}) } }),
    db.customer.count({ where: { merchantId: m.id, createdAt: { lte: r.prevEnd }, ...(cardId ? { cards: { some: { cardId } } } : {}) } }),
    db.customerCard.aggregate({ where: ccLive, _count: { _all: true }, _sum: { points: true, balance: true, referralStamps: true } }),
    db.customerCard.count({ where: { ...ccLive, installedVia: { not: "" } } }),
    // reachable on the lock screen: web-push opt-in, or the card is in Apple / Google Wallet (wallet updates need no opt-in;
    // review 2026-12-12: wallet customers were counted as not agreeing)
    db.customerCard.count({ where: { ...ccLive, OR: [{ pushOptIn: true }, { installedVia: { in: ["apple", "google"] } }] } }),
    db.customerCard.count({ where: { ...ccLive, visits: { gte: 2 } } }),
    db.customerCard.count({ where: { ...ccLive, points: { gt: 0 } } }),
    db.customerCard.count({ where: { ...ccLive, referredById: { not: null } } }),
    db.customerCard.count({ where: { ...ccLive, createdAt: { gte: r.start, lte: r.end } } }),
    db.customerCard.groupBy({ by: ["installedVia"], where: ccLive, _count: { _all: true } }),
    db.customer.count({ where: { cards: { some: ccLive } } }),
    // gender and birth year of every member, grouped (the `extra` JSON itself never leaves the database). Only a JSON
    // string counts as dob and only a JSON number as birthYear, like ageFrom() on the parsed object; text that is not
    // valid JSON (pg_input_is_valid, Postgres 16+) gives NULL for both instead of an error.
    db.$queryRaw<{ gender: string; dob: unknown; by: unknown; bday: unknown; n: unknown }[]>`
      SELECT c."gender" AS gender,
        CASE WHEN c."birthday" ~ '[0-9]{4}' THEN c."birthday" END AS bday,
        CASE WHEN jsonb_typeof(x.j -> 'dob') = 'string' THEN x.j ->> 'dob' END AS dob,
        CASE WHEN jsonb_typeof(x.j -> 'birthYear') = 'number' THEN (x.j ->> 'birthYear')::float8 END AS by,
        COUNT(*) AS n
      FROM "Customer" c
      CROSS JOIN LATERAL (SELECT CASE WHEN pg_input_is_valid(c."extra", 'jsonb') THEN c."extra"::jsonb END AS j) x
      WHERE EXISTS (SELECT 1 FROM "CustomerCard" cc JOIN "Card" k ON k."id" = cc."cardId" WHERE cc."customerId" = c."id" AND ${sqlCc})
      GROUP BY 1, 2, 3, 4`,
    db.$queryRaw<{ seg: unknown; n: unknown }[]>`
      SELECT CASE ${Prisma.join(segCase, " ")} ELSE -1 END AS seg, COUNT(*) AS n
      FROM (
        SELECT cc."customerId", SUM(cc."visits")::int AS "visits", COALESCE(MAX(cc."lastVisitAt"), c."createdAt") AS "last"
        FROM "CustomerCard" cc JOIN "Card" k ON k."id" = cc."cardId" JOIN "Customer" c ON c."id" = cc."customerId"
        WHERE k."merchantId" = ${m.id} ${cardId ? Prisma.sql`AND cc."cardId" = ${cardId}` : Prisma.empty}
        GROUP BY cc."customerId", c."createdAt"
        HAVING BOOL_OR(cc."status" <> 'removed')
      ) p
      GROUP BY 1`,
    db.customerCard.findMany({ where: { ...ccLive, referredById: { not: null }, createdAt: { gte: r.start, lte: r.end } }, select: { createdAt: true } }),
    db.customerCard.count({ where: { ...ccLive, referredById: { not: null }, createdAt: { gte: r.prevStart, lte: r.prevEnd } } }),
    // most referrals first; ties in a fixed order so the list does not shuffle between views
    db.customerCard.groupBy({ by: ["referredById"], where: { ...ccLive, referredById: { not: null } }, _count: { _all: true }, orderBy: [{ _count: { referredById: "desc" } }, { referredById: "asc" }], take: 5 }),
    db.feedback.aggregate({ where: { merchantId: m.id, createdAt: { gte: r.start, lte: r.end } }, _count: { _all: true }, _avg: { rating: true } }),
    db.feedback.groupBy({ by: ["rating"], where: { merchantId: m.id, createdAt: { gte: r.start, lte: r.end } }, _count: { _all: true } }),
    db.feedback.findMany({ where: { merchantId: m.id, createdAt: { gte: r.start, lte: r.end } }, orderBy: { createdAt: "desc" }, take: 4, select: { id: true, rating: true, comment: true, createdAt: true, customer: { select: { name: true } } } }),
    db.transaction.findMany({
      where: { merchantId: m.id, ...(cardId ? { customerCard: { cardId } } : {}), createdAt: { gte: r.start, lte: r.end } },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { customerCard: { select: { customerId: true, customer: { select: { name: true } }, card: { select: { name: true } } } }, manager: { select: { name: true } } },
    }),
    db.manager.findMany({ where: { merchantId: m.id }, select: { id: true, name: true } }),
  ]);

  const curVisits = curRows.filter((g) => g.visit);
  const a = revenue(curVisits);
  const b = revenue(prevRows.filter((g) => g.visit));
  const visitors = num(visitorRows[0]?.n);
  const sumBy = (rows: TxGroup[], f: (g: TxGroup) => boolean, pick: (g: TxGroup) => number) => rows.filter(f).reduce((s, g) => s + pick(g), 0);

  // chart buckets — same disjoint split as revenue() above; loyalty = returning + referral
  const buckets = makeBuckets(r).map((x) => ({ ...x, gross: 0, loyalty: 0, returning: 0, referral: 0, newOnly: 0, newV: 0, repeatV: 0, refs: 0 }));
  for (const g of curVisits) {
    const k = buckets[g.b];
    if (!k) continue;
    k.gross += g.purchase;
    if (g.referred) k.referral += g.purchase;
    else if (g.isNew) k.newOnly += g.purchase;
    else k.returning += g.purchase;
    if (g.referred || !g.isNew) k.loyalty += g.purchase;
    if (g.isNew) k.newV += g.n;
    else k.repeatV += g.n;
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
  const aov = safeDiv(a.gross, a.visits);
  const aovPrev = safeDiv(b.gross, b.visits);

  // performance
  const kindCount = (rows: TxGroup[], kind: string) => sumBy(rows, (g) => g.kind === kind, (g) => g.n);
  const issued = kindCount(curRows, "issue");
  const issuedPrev = kindCount(prevRows, "issue");
  const redeemed = kindCount(curRows, "redeem");
  const redeemedPrev = kindCount(prevRows, "redeem");
  const activeCards = ccAgg._count._all;
  const channelCount = (k: string) => channelRows.find((x) => (x.installedVia || "") === k)?._count._all ?? 0;
  const channels = [
    ["apple", "محفظة iPhone"],
    ["google", "محفظة Android"],
    ["pwa", "تطبيق ويب"],
    ["", "غير مثبتة"],
  ].map(([k, l]) => ({ label: l, value: channelCount(k) }));
  const mgrName = new Map(managers.map((x) => [x.id, x.name]));
  const byMgr = new Map<string, number>();
  for (const g of curVisits) {
    const k = g.managerId ? mgrName.get(g.managerId) ?? "موظف محذوف" : "المالك / أخرى";
    byMgr.set(k, (byMgr.get(k) ?? 0) + g.n);
  }
  const staff = [...byMgr.entries()].map(([label, value]) => ({ label, value })).sort((x, y) => y.value - x.value).slice(0, 6);

  // members
  const gender = { m: 0, f: 0, u: 0 };
  const ageByGender = AGE_GROUPS.map((label) => ({ label, m: 0, f: 0 }));
  let ageUnknown = 0;
  for (const row of ageRows) {
    const g = row.gender === "m" ? "m" : row.gender === "f" ? "f" : "u";
    const n = num(row.n);
    gender[g] += n;
    const age = ageFrom(row.dob, typeof row.by === "bigint" ? Number(row.by) : row.by, now, row.bday);
    if (age === null || g === "u") {
      ageUnknown += n;
      continue;
    }
    ageByGender[ageGroup(age)][g] += n;
  }
  const top5 = top5Rows.map((x) => ({ id: x.id, name: x.name || "عميل", spend: num(x.spend), visits: num(x.visits) }));

  // reputation
  const dist = [5, 4, 3, 2, 1].map((s) => ({ stars: s, value: fbDist.find((x) => x.rating === s)?._count._all ?? 0 }));
  const avgRating = fbAgg._avg.rating ?? 0;

  // rfm
  const rfm = segs.map((s) => ({ label: s.name, value: 0 }));
  for (const row of rfmRows) {
    const i = num(row.seg);
    const target = i >= 0 ? rfm[i] : rfm.find((x) => x.label === "خامل");
    if (target) target.value += num(row.n);
  }

  // points / balance
  // points / cashback earned: positive amounts only (an adjustment downwards is not "earned")
  const pointsEarned = sumBy(curRows, (g) => g.kind === "points", (g) => g.pos);
  const cashbackEarned = sumBy(curRows, (g) => g.kind === "cashback", (g) => g.pos);
  const pointsOutstanding = ccAgg._sum.points ?? 0;
  const balanceOutstanding = ccAgg._sum.balance ?? 0;

  // referral: the five most-referring cards (still live and within the card filter), with their holder
  const refIds = topRefRows.map((x) => x.referredById).filter((x): x is string => !!x);
  const referrers = refIds.length ? await db.customerCard.findMany({ where: { ...ccLive, id: { in: refIds } }, select: { id: true, referralStamps: true, customer: { select: { id: true, name: true } } } }) : [];
  const refById = new Map(referrers.map((x) => [x.id, x]));
  const topReferrers = topRefRows
    .filter((x) => x.referredById)
    .map((x) => {
      const c = refById.get(x.referredById as string);
      return { id: x.referredById as string, name: c?.customer.name ?? "عميل", customerId: c?.customer.id ?? "", n: x._count._all, stamps: c?.referralStamps ?? 0 };
    });
  const referralStamps = ccAgg._sum.referralStamps ?? 0;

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
    visits: { total: a.visits, totalPct: pct(a.visits, b.visits), newV: a.newVisits, repeatV: a.repeatVisits, referralV: a.referralV, visitors, perVisitor: safeDiv(a.visits, visitors) },
    performance: { issued, issuedPct: pct(issued, issuedPrev), redeemed, redeemedPct: pct(redeemed, redeemedPrev), activeCards, installRate: safeDiv(installed, activeCards) * 100, pushRate: safeDiv(pushOpt, activeCards) * 100, returning: safeDiv(returningCards, activeCards) * 100, channels, staff },
    members: { total: membersTotal, newMembers, gender, ageByGender, ageUnknown, top5 },
    reputation: { count: fbAgg._count._all, avg: avgRating, dist, recent: fbRecent.map((f) => ({ id: f.id, name: f.customer.name, rating: f.rating, comment: f.comment, at: f.createdAt })) },
    rfm,
    points: { pointsEarned, cashbackEarned, pointsOutstanding, balanceOutstanding, pointHolders },
    referral: { inRange: referredInRange.length, inRangePct: pct(referredInRange.length, referredPrev), total: referredTotal, stamps: referralStamps, revenue: a.referral, top: topReferrers },
    // the live feed still shows test operations (marked), so a new owner sees their first test stamp
    timeline: timeline.map((t) => ({ id: t.id, test: t.test, kind: t.kind, amount: t.amount, purchase: t.purchase, at: t.createdAt, customer: t.customerCard.customer.name, customerId: t.customerCard.customerId, card: t.customerCard.card.name, manager: t.manager?.name ?? null })),
  };
}
