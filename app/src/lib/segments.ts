import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { merchantRfm, rfmSegment, SEG_COLOR } from "./rfm";
import { daysToNextBirthday, riyadhDateKey } from "./pushRules";
import { riyadhDateBound } from "./cardModel";
import { arabicFold } from "./phone";

/**
 * Customer segment engine shared by Customers (filters drawer, saved filters/segments)
 * and Messages (send push to a segment with live count).
 * Rows are computed in memory (matchRule is the reference semantics). Since round 6 the common rules are also
 * translated to SQL (segmentWhere): exact translations let countSegment count in the database, and every translation
 * narrows the rows loaded before matchRule runs (a translation is always a superset of the JS result, never narrower).
 * Extend FIELDS / toRow by ADDING entries only — other areas depend on the existing ids.
 */
export type Op =
  | "eq" | "neq" | "contains" | "gt" | "gte" | "lt" | "lte" | "empty" | "notEmpty" | "before" | "after" | "inLastDays"
  // added: value is a comma separated list
  | "in"
  // added: date fields — value = N days ahead
  | "inNextDays"
  // added: birthday ("dd/mm" or "dd/mm/yyyy") — today / within the next N days / month number 1..12
  | "birthdayToday" | "birthdayNextDays" | "birthMonth";
export type Rule = { field: string; op: Op; value?: string };
export type FieldType = "text" | "number" | "date" | "enum" | "bool";
export type FieldDef = {
  id: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  /** optional: operators that make sense for this field (UI hint; matchRule accepts any op) */
  ops?: Op[];
};

export const FIELDS: FieldDef[] = [
  { id: "name", label: "الاسم", type: "text" },
  { id: "phone", label: "الجوال", type: "text" },
  { id: "email", label: "البريد", type: "text" },
  { id: "gender", label: "الجنس", type: "enum", options: [{ value: "m", label: "ذكر" }, { value: "f", label: "أنثى" }, { value: "", label: "غير محدد" }] },
  { id: "birthday", label: "تاريخ الميلاد", type: "text", ops: ["birthdayToday", "birthdayNextDays", "birthMonth", "eq", "empty", "notEmpty"] },
  { id: "createdAt", label: "تاريخ التسجيل", type: "date" },
  { id: "utmSource", label: "مصدر UTM", type: "text" },
  { id: "utmMedium", label: "وسيط UTM", type: "text" },
  { id: "utmCampaign", label: "حملة UTM", type: "text" },
  { id: "device", label: "نوع الجهاز", type: "enum", options: [{ value: "iPhone", label: "iPhone" }, { value: "Android", label: "أندرويد" }, { value: "Desktop", label: "كمبيوتر" }] },
  { id: "installedVia", label: "طريقة التثبيت", type: "enum", options: [{ value: "apple", label: "Apple Wallet" }, { value: "google", label: "Google Wallet" }, { value: "pwa", label: "تطبيق ويب" }, { value: "", label: "غير مثبتة" }] },
  { id: "installed", label: "البطاقة مثبتة", type: "bool" },
  { id: "serial", label: "الرقم التسلسلي", type: "text" },
  { id: "cardStatus", label: "حالة البطاقة", type: "enum", options: [{ value: "active", label: "نشطة" }, { value: "expired", label: "منتهية" }, { value: "removed", label: "محذوفة" }] },
  { id: "stamps", label: "رصيد الأختام / الزيارات المتاحة", type: "number" },
  { id: "points", label: "رصيد النقاط", type: "number" },
  { id: "balance", label: "رصيد البطاقة (ر.س)", type: "number" },
  { id: "rewardsAvailable", label: "المكافآت المتاحة", type: "number" },
  { id: "rewardsRedeemed", label: "المكافآت المصروفة", type: "number" },
  { id: "visits", label: "عدد الزيارات", type: "number" },
  { id: "totalSpend", label: "مبلغ المشتريات", type: "number" },
  { id: "lastVisitAt", label: "تاريخ آخر زيارة", type: "date" },
  { id: "expiresAt", label: "تاريخ الانتهاء", type: "date", ops: ["before", "after", "eq", "inNextDays", "empty", "notEmpty"] },
  { id: "rfm", label: "شريحة RFM", type: "text" },
  { id: "rating", label: "التقييم", type: "number" },
  { id: "marketing", label: "موافقة تسويقية", type: "bool" },
  { id: "cardId", label: "البطاقة", type: "text" },
  // ---- added by the Customers area ----
  { id: "stampsEarned", label: "عدد الأختام المكتسبة", type: "number" },
  { id: "bonusBalance", label: "مجموع النقاط", type: "number" },
  { id: "rewardsEarned", label: "المكافآت المكتسبة", type: "number" },
  { id: "referralStamps", label: "أختام الإحالة", type: "number" },
];

/** The 22 filters of the customers (+) drawer, in display order (ids from FIELDS). */
export const DRAWER_FIELDS = [
  "balance", "device", "serial", "cardStatus", "utmSource", "utmMedium", "utmCampaign", "stamps", "createdAt", "email", "gender",
  "name", "phone", "rewardsAvailable", "stampsEarned", "birthday", "bonusBalance", "expiresAt", "lastVisitAt", "visits", "totalSpend", "rfm",
];

export type SegRow = {
  id: string; name: string; phone: string; email: string; gender: string; birthday: string; createdAt: Date;
  utmSource: string; utmMedium: string; utmCampaign: string; device: string; installedVia: string; installed: boolean;
  serial: string; cardStatus: string; stamps: number; points: number; balance: number; rewardsAvailable: number; rewardsRedeemed: number;
  visits: number; totalSpend: number; lastVisitAt: Date | null; expiresAt: Date | null; rfm: string; rating: number | null; marketing: boolean;
  cardId: string; cardIds: string[];
  // added
  installedVias: string[]; stampsEarned: number; bonusBalance: number; rewardsEarned: number; referralStamps: number; extra: Record<string, string>;
};

function parseUtm(s: string) {
  // stored as "source" or "source|medium|campaign"
  const [source = "", medium = "", campaign = ""] = (s || "").split("|");
  return { source, medium, campaign };
}

function parseExtra(s: string): Record<string, string> {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x ?? "")])) : {};
  } catch {
    return {};
  }
}

/**
 * One row per customer (aggregated across their cards, or restricted to one card when cardId is given).
 * opts.rules: only customers that MAY match them are loaded (SQL pre-filter from segmentWhere); the caller still applies
 * matchAll. opts.customerId: just that customer (automation conditions). opts.ids: just these customers (one page of
 * the customers list, review 2026-12-21C, PERF-1).
 */
export async function segmentRows(merchantId: string, cardId?: string, opts: { rules?: Rule[]; customerId?: string; ids?: string[] } = {}): Promise<SegRow[]> {
  const narrowed = !!opts.customerId || !!opts.rules?.length || !!opts.ids;
  const where: Prisma.CustomerWhereInput = {
    AND: [
      { merchantId, ...(cardId ? { cards: { some: { cardId } } } : {}), ...(opts.customerId ? { id: opts.customerId } : {}) },
      ...(opts.ids ? [{ id: { in: opts.ids } }] : []),
      ...(opts.rules?.length ? segmentWhere(opts.rules, cardId).where : []),
    ],
  };
  const [customers, merchant, earned] = await Promise.all([
    db.customer.findMany({
      where,
      include: { cards: { where: cardId ? { cardId } : {} }, feedbacks: { select: { rating: true } } },
    }),
    db.merchant.findUnique({ where: { id: merchantId }, select: { settings: true } }),
    // stamps earned: grouped over the loaded customers' cards only when the load was narrowed (a plain id list needs no
    // nested relation filter)
    db.transaction.groupBy({
      by: ["customerCardId"],
      where: { merchantId, kind: "stamp", ...(opts.ids ? { customerCard: { customerId: { in: opts.ids } } } : narrowed ? { customerCard: { customer: where } } : {}) },
      _sum: { amount: true },
    }),
  ]);
  const segs = merchantRfm(merchant?.settings);
  const earnedBy = new Map(earned.map((e) => [e.customerCardId, e._sum.amount ?? 0]));
  const now = Date.now();
  return customers.map((c) => {
    const cc = c.cards;
    const sum = (k: "stamps" | "points" | "balance" | "rewardsAvailable" | "rewardsRedeemed" | "visits" | "totalSpend" | "referralStamps") =>
      cc.reduce((s, x) => s + Number(x[k] || 0), 0);
    const last = cc.map((x) => x.lastVisitAt).filter(Boolean).sort((a, b) => +b! - +a!)[0] ?? null;
    // a removed card's expiry no longer says anything about the customer (an active card beside it kept showing "expired")
    const exp = cc.filter((x) => x.status !== "removed").map((x) => x.expiresAt).filter(Boolean).sort((a, b) => +a! - +b!)[0] ?? null;
    const utm = parseUtm(cc[0]?.utm || c.utm);
    const vias = [...new Set(cc.filter((x) => x.status !== "removed").map((x) => x.installedVia).filter(Boolean))];
    const via = vias[0] ?? "";
    const removed = cc.length > 0 && cc.every((x) => x.status === "removed");
    const expired = !removed && exp !== null && +exp < now;
    const visits = sum("visits");
    return {
      id: c.id, name: c.name, phone: c.phone, email: c.email, gender: c.gender, birthday: c.birthday, createdAt: c.createdAt,
      utmSource: utm.source, utmMedium: utm.medium, utmCampaign: utm.campaign, device: c.device, installedVia: via, installed: !!via,
      serial: cc.map((x) => x.code).join(" "), cardStatus: removed ? "removed" : expired ? "expired" : "active",
      stamps: sum("stamps"), points: sum("points"), balance: sum("balance"), rewardsAvailable: sum("rewardsAvailable"), rewardsRedeemed: sum("rewardsRedeemed"),
      visits, totalSpend: sum("totalSpend"), lastVisitAt: last, expiresAt: exp, rfm: rfmSegment(visits, last ?? c.createdAt, segs),
      rating: c.feedbacks.length ? c.feedbacks.reduce((s, f) => s + f.rating, 0) / c.feedbacks.length : null,
      marketing: c.marketing, cardId: cc[0]?.cardId ?? "", cardIds: cc.map((x) => x.cardId),
      installedVias: vias,
      stampsEarned: cc.reduce((s, x) => s + (earnedBy.get(x.id) ?? 0), 0),
      bonusBalance: sum("points"),
      rewardsEarned: sum("rewardsAvailable") + sum("rewardsRedeemed"),
      referralStamps: sum("referralStamps"),
      extra: parseExtra(c.extra),
    };
  });
}

/** "dd/mm", "dd/mm/yyyy" or "yyyy-mm-dd" -> {d, m} (null when empty/invalid). */
export function parseBirthday(s: string): { d: number; m: number } | null {
  const t = (s || "").trim();
  if (!t) return null;
  let d = 0, m = 0;
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) { m = +iso[2]; d = +iso[3]; }
  else {
    const p = t.split(/[/.\-]/).map(Number);
    [d, m] = p;
  }
  return d >= 1 && d <= 31 && m >= 1 && m <= 12 ? { d, m } : null;
}

/** Days from today (Riyadh calendar day) until the next birthday (0 = today), null when unknown. */
export function daysToBirthday(s: string, now = new Date()): number | null {
  const b = parseBirthday(s);
  if (!b) return null;
  // 29/02 is celebrated on 28/02 in a common year (round 34, L17)
  return daysToNextBirthday({ d: b.d, m: b.m - 1 }, now);
}

export function matchRule(row: SegRow, r: Rule): boolean {
  const def = FIELDS.find((f) => f.id === r.field);
  const v = r.value ?? "";
  // custom fields: "extra.<key>"
  if (r.field.startsWith("extra.")) {
    const s = (row.extra?.[r.field.slice(6)] ?? "").toLowerCase(), q = v.toLowerCase();
    if (r.op === "empty") return !s;
    if (r.op === "notEmpty") return !!s;
    return r.op === "eq" ? s === q : r.op === "neq" ? s !== q : r.op === "contains" ? s.includes(q) : false;
  }
  // birthday helpers
  if (r.op === "birthdayToday") return daysToBirthday(String((row as unknown as Record<string, unknown>)[r.field] ?? "")) === 0;
  if (r.op === "birthdayNextDays") {
    const n = daysToBirthday(String((row as unknown as Record<string, unknown>)[r.field] ?? ""));
    return n !== null && n <= Math.max(0, Number(v) || 0);
  }
  if (r.op === "birthMonth") return parseBirthday(String((row as unknown as Record<string, unknown>)[r.field] ?? ""))?.m === Number(v);
  // installation: any of the customer's cards
  if (r.field === "installedVia" && row.installedVias) {
    const vias = row.installedVias;
    if (r.op === "empty" || ((r.op === "eq" || r.op === "in") && v === "")) return vias.length === 0;
    if (r.op === "notEmpty") return vias.length > 0;
    if (r.op === "eq") return vias.includes(v);
    if (r.op === "neq") return !vias.includes(v);
    if (r.op === "in") return v.split(",").map((x) => x.trim()).some((x) => vias.includes(x));
  }
  const raw = r.field === "cardId" ? row.cardIds.join(" ") : (row as unknown as Record<string, unknown>)[r.field];
  if (r.op === "empty") return raw === null || raw === undefined || raw === "" || raw === false;
  if (r.op === "notEmpty") return !(raw === null || raw === undefined || raw === "" || raw === false);
  if (r.op === "in") {
    const list = v.split(",").map((x) => x.trim().toLowerCase());
    if (r.field === "cardId") return row.cardIds.some((x) => list.includes(x.toLowerCase()));
    return list.includes(String(raw ?? "").toLowerCase());
  }
  if (def?.type === "number") {
    const n = Number(raw ?? 0), x = Number(v);
    return r.op === "eq" ? n === x : r.op === "neq" ? n !== x : r.op === "gt" ? n > x : r.op === "gte" ? n >= x : r.op === "lt" ? n < x : r.op === "lte" ? n <= x : false;
  }
  if (def?.type === "date") {
    if (!raw) return false;
    const t = +new Date(raw as Date);
    if (r.op === "inLastDays") return t >= Date.now() - Number(v) * 864e5 && t <= Date.now();
    if (r.op === "inNextDays") return t >= Date.now() && t <= Date.now() + Number(v) * 864e5;
    // a bare date is a Riyadh calendar day: «before» = before its first instant, «after» = after its last (round 34, L17)
    const before = r.op === "before" || r.op === "lt", after = r.op === "after" || r.op === "gt";
    const bound = riyadhDateBound(v, after ? "end" : "start");
    if (!bound) return false;
    const x = +bound;
    return before ? t < x : after ? t > x : r.op === "eq" ? riyadhDateKey(new Date(t)) === riyadhDateKey(new Date(x)) : false;
  }
  if (def?.type === "bool") {
    const b = raw === true, want = v === "true" || v === "1" || v === "yes";
    return r.op === "neq" ? b !== want : b === want;
  }
  // a name compares with the Arabic letter variants folded: «احمد» matches «أحمد» (review 2026-12-21C, INPUT-5)
  const fold = r.field === "name" ? arabicFold : (x: string) => x.toLowerCase();
  const s = fold(String(raw ?? "")), q = fold(v);
  return r.op === "eq" ? s === q : r.op === "neq" ? s !== q : r.op === "contains" ? s.includes(q) : false;
}

export const matchAll = (row: SegRow, rules: Rule[]) => rules.every((r) => matchRule(row, r));

/* ---------- SQL translation (A16) ---------- */
const DAY_MS = 864e5;
const NOTHING: Prisma.CustomerWhereInput = { id: { in: [] } };
const CUSTOMER_TEXT = new Set(["name", "phone", "email", "gender", "device", "birthday"]);
const CARD_SUMS: Record<string, string[]> = {
  stamps: ["stamps"], points: ["points"], bonusBalance: ["points"], balance: ["balance"], rewardsAvailable: ["rewardsAvailable"],
  rewardsRedeemed: ["rewardsRedeemed"], visits: ["visits"], totalSpend: ["totalSpend"], referralStamps: ["referralStamps"],
  rewardsEarned: ["rewardsAvailable", "rewardsRedeemed"],
};
const INT_SUMS = new Set(["stamps", "visits", "rewardsAvailable", "rewardsRedeemed", "referralStamps"]);
/** The SQL pre-filter is a case-insensitive LIKE (Postgres ILIKE, round 9; SQLite folded ASCII only before). A pattern
 * of ASCII and caseless (e.g. Arabic) characters is guaranteed to find a superset of JS's lowercase includes, which the
 * exact JS twin (matchRule) then narrows. */
const likeSafe = (q: string) => [...q].every((ch) => ch.charCodeAt(0) < 128 || ch.toLowerCase() === ch.toUpperCase());
const boolWant = (v: string) => v === "true" || v === "1" || v === "yes";
/** computed-key filters (the column comes from the rule) */
const cw = (o: object) => o as Prisma.CustomerWhereInput;
const ccw = (o: object) => o as Prisma.CustomerCardWhereInput;

type Part = { w?: Prisma.CustomerWhereInput; exact: boolean };

/** One rule → a Customer where (w undefined = no restriction) and whether it equals matchRule exactly. */
function ruleWhere(r: Rule, cardId: string | undefined, now: number): Part {
  const v = r.value ?? "";
  const cs: Prisma.CustomerCardWhereInput = cardId ? { cardId } : {};
  const some = (x: Prisma.CustomerCardWhereInput): Prisma.CustomerWhereInput => ({ cards: { some: { ...cs, ...x } } });
  const none = (x: Prisma.CustomerCardWhereInput): Prisma.CustomerWhereInput => ({ cards: { none: { ...cs, ...x } } });
  const all: Part = { exact: true };
  const nothing: Part = { w: NOTHING, exact: true };
  const loose: Part = { exact: false };
  if (r.field.startsWith("extra.")) return loose;

  if (r.field === "birthday" && (r.op === "birthdayToday" || r.op === "birthdayNextDays" || r.op === "birthMonth")) return { w: { birthday: { not: "" } }, exact: false };
  if (r.op === "birthdayToday" || r.op === "birthdayNextDays" || r.op === "birthMonth") return loose;

  // customer text columns (never null)
  if (CUSTOMER_TEXT.has(r.field)) {
    const col = r.field as "name" | "phone" | "email" | "gender" | "device" | "birthday";
    if (r.op === "empty" || (r.op === "eq" && v === "")) return { w: cw({ [col]: "" }), exact: true };
    if (r.op === "notEmpty" || (r.op === "neq" && v === "")) return { w: cw({ [col]: { not: "" } }), exact: true };
    if (r.op === "contains" && v === "") return all;
    // a folded name match has no LIKE superset (a tatweel or a harakah may sit anywhere in the stored name; INPUT-5)
    if (col === "name") return loose;
    if ((r.op === "eq" || r.op === "contains") && likeSafe(v)) return { w: cw({ [col]: { contains: v, mode: "insensitive" } }), exact: false };
    return loose;
  }
  if (r.field === "utmSource" || r.field === "utmMedium" || r.field === "utmCampaign") {
    if ((r.op === "eq" || r.op === "contains") && v && likeSafe(v)) return { w: { OR: [{ utm: { contains: v, mode: "insensitive" } }, some({ utm: { contains: v, mode: "insensitive" } })] }, exact: false };
    return loose;
  }
  if (r.field === "marketing") {
    if (r.op === "eq" || r.op === "neq") return { w: { marketing: r.op === "eq" ? boolWant(v) : !boolWant(v) }, exact: true };
    if (r.op === "empty" || r.op === "notEmpty") return { w: { marketing: r.op === "notEmpty" }, exact: true };
    return loose;
  }
  // a pass is "installed" when a non-removed card (in scope) has an installation channel
  const inst: Prisma.CustomerCardWhereInput = { status: { not: "removed" }, installedVia: { not: "" } };
  if (r.field === "installed") {
    let want: boolean | null = null;
    if (r.op === "eq" || r.op === "neq") want = r.op === "eq" ? boolWant(v) : !boolWant(v);
    else if (r.op === "empty" || r.op === "notEmpty") want = r.op === "notEmpty";
    if (want === null) return loose;
    return { w: want ? some(inst) : none(inst), exact: true };
  }
  if (r.field === "installedVia") {
    if (r.op === "empty" || ((r.op === "eq" || r.op === "in") && v === "")) return { w: none(inst), exact: true };
    if (r.op === "notEmpty") return { w: some(inst), exact: true };
    if (r.op === "eq") return { w: some({ ...inst, installedVia: v }), exact: true };
    if (r.op === "neq") return v === "" ? all : { w: none({ ...inst, installedVia: v }), exact: true };
    if (r.op === "in") {
      const list = v.split(",").map((x) => x.trim()).filter(Boolean);
      return list.length ? { w: some({ ...inst, installedVia: { in: list } }), exact: true } : nothing;
    }
    return loose;
  }
  if (r.field === "cardStatus") {
    // removed = every card in scope removed (and at least one); expired = not removed and the earliest expiry passed
    const removed: Prisma.CustomerWhereInput = { AND: [some({}), none({ status: { not: "removed" } })] };
    const expiredAny = some({ status: { not: "removed" }, expiresAt: { lt: new Date(now) } });
    const by: Record<string, Prisma.CustomerWhereInput> = {
      removed,
      expired: { AND: [{ NOT: removed }, expiredAny] },
      active: { AND: [{ NOT: removed }, { NOT: expiredAny }] },
    };
    const q = v.toLowerCase();
    if (r.op === "eq") return by[q] ? { w: by[q], exact: true } : nothing;
    if (r.op === "neq") return by[q] ? { w: { NOT: by[q] }, exact: true } : all;
    if (r.op === "in") {
      const ws = v.split(",").map((x) => x.trim().toLowerCase()).filter((x) => by[x]).map((x) => by[x]);
      return ws.length ? { w: { OR: ws }, exact: true } : nothing;
    }
    if (r.op === "empty") return nothing;
    if (r.op === "notEmpty") return all;
    return loose;
  }
  if (r.field === "createdAt") {
    if (r.op === "empty") return nothing;
    if (r.op === "notEmpty") return all;
    const n = Number(v);
    if (r.op === "inLastDays") return Number.isFinite(n) ? { w: { createdAt: { gte: new Date(now - n * DAY_MS), lte: new Date(now) } }, exact: true } : nothing;
    if (r.op === "inNextDays") return Number.isFinite(n) ? { w: { createdAt: { gte: new Date(now), lte: new Date(now + n * DAY_MS) } }, exact: true } : nothing;
    if (r.op === "before" || r.op === "lt" || r.op === "after" || r.op === "gt") {
      const before = r.op === "before" || r.op === "lt";
      const x = riyadhDateBound(v, before ? "start" : "end"); // same bounds as matchRule (round 34, L17)
      if (!x) return nothing;
      return { w: { createdAt: before ? { lt: x } : { gt: x } }, exact: true };
    }
    return loose;
  }
  if (r.field === "lastVisitAt" || r.field === "expiresAt") {
    // the row value is the latest visit / the earliest expiry over the cards in scope (nulls ignored)
    const col = r.field;
    const latest = col === "lastVisitAt";
    const has = some(ccw({ [col]: { not: null } }));
    if (r.op === "empty") return { w: none(ccw({ [col]: { not: null } })), exact: true };
    if (r.op === "notEmpty") return { w: has, exact: true };
    const n = Number(v);
    const range = (a: number, b: number): Part => ({
      // value in [a, b]: one date in [a, b] and none beyond it on the aggregate's side
      w: { AND: [some(ccw({ [col]: { gte: new Date(a), lte: new Date(b) } })), latest ? none(ccw({ [col]: { gt: new Date(b) } })) : none(ccw({ [col]: { lt: new Date(a) } }))] },
      exact: true,
    });
    if (r.op === "inLastDays") return Number.isFinite(n) ? range(now - n * DAY_MS, now) : nothing;
    if (r.op === "inNextDays") return Number.isFinite(n) ? range(now, now + n * DAY_MS) : nothing;
    const before = r.op === "before" || r.op === "lt", after = r.op === "after" || r.op === "gt";
    const x = riyadhDateBound(v, after ? "end" : "start") ?? new Date(NaN);
    if (before || after) {
      if (Number.isNaN(+x)) return nothing;
      if (before) return { w: latest ? { AND: [has, none(ccw({ [col]: { gte: x } }))] } : some(ccw({ [col]: { lt: x } })), exact: true };
      return { w: latest ? some(ccw({ [col]: { gt: x } })) : { AND: [has, none(ccw({ [col]: { lte: x } }))] }, exact: true };
    }
    if (r.op === "eq") return { w: has, exact: false };
    return loose;
  }
  if (r.field === "cardId" && r.op === "in" && !cardId) {
    // holds one of these cards (ids are lower-case cuids, as matchRule compares them; PERF-1: the weekly links carry it)
    const list = v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    return list.length ? { w: some({ cardId: { in: list } }), exact: true } : nothing;
  }
  if (CARD_SUMS[r.field]) {
    // sums over cards: no exact SQL, but a sum above zero needs at least one card above zero
    const x = Number(v);
    if (r.op === "empty") return nothing;
    if (r.op === "notEmpty") return all;
    // scoped to one card the «sum» is that one card's column (@@unique cardId + customerId): exact (review 2026-12-21C,
    // PERF-3; the weekly «قريبون من المكافأة» count loaded every holder). Int columns only take whole int4 values.
    const cols = CARD_SUMS[r.field];
    if (cardId && cols.length === 1 && Number.isFinite(x) && (!INT_SUMS.has(cols[0]) || (Number.isInteger(x) && Math.abs(x) <= 2147483647))) {
      const c = cols[0];
      if (r.op === "gte" || r.op === "gt") return { w: some(ccw({ [c]: { [r.op]: x } })), exact: true };
      if (r.op === "eq") return { w: some(ccw({ [c]: x })), exact: true };
      if (r.op === "neq") return { w: some(ccw({ [c]: { not: x } })), exact: true };
      if (r.op === "lt" || r.op === "lte") return { w: { AND: [some({}), none(ccw({ [c]: { [r.op === "lt" ? "gte" : "gt"]: x } }))] }, exact: true };
    }
    if (Number.isFinite(x) && ((r.op === "gt" && x >= 0) || ((r.op === "gte" || r.op === "eq") && x > 0)))
      return { w: { OR: CARD_SUMS[r.field].map((c) => some(ccw({ [c]: { gt: 0 } }))) }, exact: false };
    return loose;
  }
  return loose;
}

/** Rules → Customer where parts (AND) and whether together they equal matchAll exactly. */
export function segmentWhere(rules: Rule[], cardId?: string, now = Date.now()): { where: Prisma.CustomerWhereInput[]; exact: boolean } {
  const parts = rules.map((r) => ruleWhere(r, cardId, now));
  return { where: parts.flatMap((p) => (p.w ? [p.w] : [])), exact: parts.every((p) => p.exact) };
}

/** Customers matching every rule (SQL pre-filter, then matchRule). */
export async function segmentMatches(merchantId: string, rules: Rule[], cardId?: string) {
  return (await segmentRows(merchantId, cardId, { rules })).filter((r) => matchAll(r, rules));
}

/** How many customers match: a COUNT in SQL when every rule translates exactly, else pre-filtered rows + matchRule. */
export async function countSegment(merchantId: string, rules: Rule[], cardId?: string) {
  const sw = segmentWhere(rules, cardId);
  if (sw.exact) return db.customer.count({ where: { AND: [{ merchantId, ...(cardId ? { cards: { some: { cardId } } } : {}) }, ...sw.where] } });
  return (await segmentMatches(merchantId, rules, cardId)).length;
}

/** Parse a rules JSON string defensively (SavedFilter.rules, URL params). */
export function parseRules(s: string | null | undefined): Rule[] {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.field === "string" && typeof r.op === "string").map((r) => ({ field: r.field, op: r.op, value: r.value === undefined ? undefined : String(r.value) })) : [];
  } catch {
    return [];
  }
}

/* ---------- Quick-filter pills (customers chip bar; reusable by other areas) ---------- */
export type PillGroup = "health" | "loyalty" | "rfm" | "comm";
export type Pill = { id: string; group: PillGroup; label: string; color: string; rules: Rule[] };
export function pillList(rfmNames: string[]): Pill[] {
  return [
    { id: "health-not-installed", group: "health", label: "غير مثبتة", color: "#DC2626", rules: [{ field: "installed", op: "eq", value: "false" }] },
    { id: "health-no-gender", group: "health", label: "الجنس غير معروف", color: "#B98322", rules: [{ field: "gender", op: "empty" }] },
    { id: "health-no-birthday", group: "health", label: "تاريخ الميلاد فارغ", color: "#7C3AED", rules: [{ field: "birthday", op: "empty" }] },
    { id: "loyalty-installed", group: "loyalty", label: "مثبتة", color: "#16A34A", rules: [{ field: "installed", op: "eq", value: "true" }] },
    { id: "loyalty-apple", group: "loyalty", label: "Apple Wallet", color: "#0E3B43", rules: [{ field: "installedVia", op: "eq", value: "apple" }] },
    { id: "loyalty-wallet", group: "loyalty", label: "بطاقات المحفظة", color: "#0D9488", rules: [{ field: "installedVia", op: "in", value: "apple,google" }] },
    { id: "loyalty-google", group: "loyalty", label: "Google", color: "#2563EB", rules: [{ field: "installedVia", op: "eq", value: "google" }] },
    { id: "loyalty-pwa", group: "loyalty", label: "تطبيق ويب", color: "#B98322", rules: [{ field: "installedVia", op: "eq", value: "pwa" }] },
    ...rfmNames.map((n, i) => ({ id: `rfm-${i}`, group: "rfm" as const, label: n, color: SEG_COLOR[n] ?? "#64748B", rules: [{ field: "rfm", op: "eq" as const, value: n }] })),
    { id: "comm-bday-today", group: "comm", label: "عيد الميلاد اليوم", color: "#DB2777", rules: [{ field: "birthday", op: "birthdayToday" }] },
    { id: "comm-bday-30", group: "comm", label: "عيد الميلاد خلال 30 يومًا", color: "#9333EA", rules: [{ field: "birthday", op: "birthdayNextDays", value: "30" }] },
  ];
}
