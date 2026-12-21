// Scanner (staff PWA + kiosk) server helpers: card lookup, view-model, guards and transaction bookkeeping.
import { Prisma } from "@/generated/prisma/client";
import { syncWallets } from "@/lib/wallet/sync";
import { db } from "./db";
import { cleanRefCode, cleanScanCode, formatScanCode, newRefCode, normalizeSerial } from "./ids";
import { latinDigits } from "./digits";
import { arabicFold, firstWord, FOLD_FROM, FOLD_TO } from "./phone";
import { actionSpec, configFromRow, fmtDate, passView, scanRequirements, type CardConfig, type CardState, type StampLifeInfo } from "./cardModel";
import { cardTypeInfo } from "@/config/cardTypes";
import { arCount } from "@/components/dashboard/plural";
import { hasFeature } from "./limits";
import { ALL_PERMISSIONS, effectivePermissions, type PermissionKey } from "./permissions";
import { guardRef } from "./serialGuard";
import type { ScannerUser } from "./auth";

/* ---------- per-manager permissions (Business «صلاحيات مخصصة لكل موظف») ---------- */
/** What the signed-in scanner user may do. The owner always has everything; a manager has the stored list on plans with
 *  staff_roles (Business, and during the trial) and everything on other plans. */
export function scannerPerms(s: Pick<ScannerUser, "role" | "manager" | "merchant"> & { kiosk?: boolean }): PermissionKey[] {
  // the kiosk session only adds stamps / visits (no «صرف», no customer data, no reports, no undo)
  if (s.kiosk) return ["earn"];
  if (s.role === "owner" || !s.manager) return [...ALL_PERMISSIONS];
  return effectivePermissions((s.manager as { permissions?: string | null }).permissions, hasFeature(s.merchant, "staff_roles"));
}

/** «سارة القحطاني» → «سارة», «عبد الله الشهري» → «عبد الله» (staff without «رؤية بيانات العملاء»; review 2026-12-21C, INPUT-4). */
export const firstName = (name: string) => firstWord(name) || name.trim();

/** «0551234512» → «05••••••12»: first two and last two digits. */
export function maskPhone(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (!d) return "";
  // +966 5x… is shown in the local form the cashier knows: 05••••••12
  if (d.startsWith("966") && d.length >= 12) d = `0${d.slice(3)}`;
  if (d.length <= 4) return "•".repeat(d.length);
  return `${d.slice(0, 2)}${"•".repeat(d.length - 4)}${d.slice(-2)}`;
}

/** A scanner card view without customer details: first name, masked phone, no email or birthday. */
export function maskCard<T extends { customer: string; phone: string; email: string; birthday: string }>(c: T): T {
  return { ...c, customer: firstName(c.customer), phone: maskPhone(c.phone), email: "", birthday: "", masked: true };
}
/** Apply maskCard unless the user may see customer details. */
export const viewFor = (perms: PermissionKey[]) => <T extends { customer: string; phone: string; email: string; birthday: string }>(c: T): T => (perms.includes("customers") ? c : maskCard(c));

const include = { card: true, customer: true } as const;

/** Build a "NNNNNN-NNN-NNN" prefix from a partial digit string (for live search while typing). */
function serialPrefix(digits: string) {
  const d = digits.slice(0, 12);
  if (d.length <= 6) return d;
  if (d.length <= 9) return `${d.slice(0, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Find customer cards by serial (with/without dashes, /app/{serial} URL), phone, name or email.
 *  codeOnly: staff without «رؤية بيانات العملاء» find cards by serial / scanned code only (no phone, name or email).
 *  exact: the kiosk — the whole serial or a scanned code only (no partial-serial list of other customers' cards);
 *  codeOnly implies the same.
 *  Arabic-Indic (٠-٩) and Persian (۰-۹) digits are read as 0-9 (an Arabic phone keyboard types them). */
export async function findCards(merchantId: string, q: string, opts: { codeOnly?: boolean; exact?: boolean } = {}) {
  const raw = latinDigits(q).trim().slice(0, 200);
  if (!raw) return [];
  let code = normalizeSerial(raw);
  const ma = raw.match(/\/app\/([0-9-]{12,16})/);
  if (ma) code = normalizeSerial(ma[1]);
  const m = raw.match(/\/p\/([a-z0-9]+)/i);
  if (m) {
    const byId = await db.customerCard.findFirst({ where: { id: m[1], card: { merchantId } } });
    if (byId) code = byId.code;
  }
  // the barcode of passes made since round 17C holds the scan code; older passes and typed numbers hold the serial
  const scan = cleanScanCode(raw);
  const byCode = await db.customerCard.findMany({ where: { ...(scan ? { OR: [{ scanCode: scan }, { code }] } : { code }), card: { merchantId } }, include });
  // codeOnly / kiosk: the whole serial or a scanned code only — no partial-serial list of other customers' cards (S9)
  if (byCode.length || opts.exact || opts.codeOnly) return byCode;

  const digits = raw.replace(/\D/g, "");
  const or: object[] = [];
  const isDigits = digits.length > 0 && /^[\d\s+()-]+$/.test(raw);
  if (isDigits && digits.length >= 4) {
    or.push({ code: { startsWith: serialPrefix(digits) } });
    if (!opts.codeOnly) or.push({ customer: { phone: { contains: digits.length > 9 ? digits.slice(-9) : digits } } });
  }
  if (!isDigits && raw.length >= 2 && !opts.codeOnly) {
    // Postgres LIKE is case-sensitive (SQLite folded ASCII case): ILIKE keeps «ahmad» finding «Ahmad». Arabic letter
    // variants are folded on both sides (review 2026-12-21C, INPUT-5): «احمد» finds «أحمد», «فاطمه» «فاطمة»
    const ids = await nameMatches(merchantId, raw);
    if (ids.length) or.push({ id: { in: ids } });
    or.push({ customer: { email: { contains: raw.toLowerCase(), mode: "insensitive" } } });
  }
  if (!or.length) return [];
  return db.customerCard.findMany({
    where: { card: { merchantId }, OR: or },
    include,
    orderBy: { lastVisitAt: { sort: "desc", nulls: "last" } },
    take: 10,
  });
}

/** The merchant's customer cards whose holder's folded name contains the folded query (LIKE wildcards in the query are
 * literal): the 10 most recently visited, ordered like findCards, so a common name never hides today's regular behind
 * an arbitrary subset (review R41-REG-2 / SQL-1). */
async function nameMatches(merchantId: string, raw: string): Promise<string[]> {
  const q = arabicFold(raw).replace(/[\\%_]/g, (c) => "\\" + c);
  if (!q.trim()) return [];
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT cc."id" FROM "CustomerCard" cc
    JOIN "Customer" c ON c."id" = cc."customerId"
    JOIN "Card" k ON k."id" = cc."cardId"
    WHERE k."merchantId" = ${merchantId} AND translate(c."name", ${FOLD_FROM}, ${FOLD_TO}) ILIKE ${"%" + q + "%"}
    ORDER BY cc."lastVisitAt" DESC NULLS LAST
    LIMIT 10`;
  return rows.map((r) => r.id);
}

export type Row = Prisma.CustomerCardGetPayload<{ include: { card: true; customer: true } }>;

export type Requirements = { purchaseRequired: boolean; commentRequired: boolean; dailyLimit: number };

/** What the cashier must collect before crediting (builder-owned rules in cardModel.scanRequirements). */
export function requirements(cfg: CardConfig): Requirements {
  const r = scanRequirements(cfg);
  return { purchaseRequired: !!r.purchaseRequired, commentRequired: !!r.commentRequired, dailyLimit: Number(r.dailyLimit) || 0 };
}

/* ---------- business day (Asia/Riyadh, UTC+3 all year, no DST) ---------- */
const RIYADH_OFFSET_MS = 3 * 3600_000;
const DAY_MS = 86400_000;

/** Midnight in Riyadh (as a UTC instant) of the day containing `now` — daily limits and "today" counters use it. */
export function riyadhDayStart(now: Date = new Date()) {
  return new Date(Math.floor((now.getTime() + RIYADH_OFFSET_MS) / DAY_MS) * DAY_MS - RIYADH_OFFSET_MS);
}

/** Are both instants on the same calendar day in Riyadh? */
export function sameRiyadhDay(a: Date | null | undefined, b: Date) {
  return !!a && riyadhDayStart(a).getTime() === riyadhDayStart(b).getTime();
}

/** A program that is not active yet runs in test mode: every scanner action works, transactions are marked test. */
export const isTestMode = (cardStatus: string) => cardStatus === "inactive";

/** `pending`: a membership that waits for the staff to activate it (same `code` as an expired one; the kiosk words differ). */
export type Block = { code: "paused" | "removed" | "expired" | "used"; title: string; hint: string; allow: ("add" | "redeem")[]; pending?: true };

/** Why scanning this card is (partly) not possible — always explained to the cashier, never a silent disable.
 *  A not-yet-active program is NOT a block: it is test mode (see isTestMode). */
export function blockFor(cc: Row, cfg: CardConfig, now = new Date()): Block | null {
  if (cc.card.status === "paused")
    return {
      code: "paused",
      title: "البرنامج موقوف مؤقتًا",
      hint: "أوقف المالك هذا البرنامج. استأنفه من لوحة التحكم لتتمكن من الإضافة والاستبدال.",
      allow: [],
    };
  if (cc.status === "removed")
    return {
      code: "removed",
      title: "البطاقة محذوفة",
      // a removed card comes back only on the phone that held it (api/issue sameDevice; review 2026-12-19B, L22)
      hint: "أزال العميل هذه البطاقة أو أُلغيت. يستعيدها بنفسه من الجوال الذي كانت عليه بالتسجيل من جديد من رابط البرنامج برقم جواله نفسه، فتعود برصيدها.",
      allow: [],
    };
  if (cc.expiresAt && cc.expiresAt < now)
    return cfg.type === "membership" && cc.expiresAt.getTime() - cc.createdAt.getTime() < 60_000
      ? { code: "expired", pending: true, title: "العضوية بانتظار التفعيل", hint: "انضم العميل من الرابط العام، والعضوية لا تبدأ إلا بتفعيل الموظف. فعّلها من تبويب «صرف» (تجديد) بعد استلام الاشتراك.", allow: ["redeem"] }
      : cfg.type === "membership"
      ? { code: "expired", title: `انتهت العضوية في ${fmtDate(cc.expiresAt)}`, hint: "جدّد العضوية من تبويب «صرف» لتفعيلها من جديد.", allow: ["redeem"] }
      // a prepaid pack is renewed like a membership (round 40, MDE-2; review R40-C2: the block refused it before applyScan)
      : cfg.type === "multipass"
      ? { code: "expired", title: `انتهت صلاحية الباقة في ${fmtDate(cc.expiresAt)}`, hint: "جدّد الباقة من تبويب «صرف» لتعمل من جديد.", allow: ["redeem"] }
      // no extend action exists yet (plan 2026-12 review 2, M18 is after launch): the hint promises nothing
      : { code: "expired", title: `انتهت صلاحية البطاقة في ${fmtDate(cc.expiresAt)}`, hint: "انتهت صلاحية هذه البطاقة ولا تقبل عمليات جديدة. رصيدها يظهر في ملف العميل في لوحة التحكم.", allow: [] };
  if (cfg.type === "coupon" && cc.used)
    return { code: "used", title: "تم استخدام هذا الكوبون", hint: "الكوبون صالح لمرة واحدة فقط.", allow: [] };
  return null;
}

/** Numeric balance stored on Transaction.balance (stamps / points / SAR / visits by card type). */
export function balanceOf(type: string, st: CardState & { visits: number }) {
  switch (type) {
    case "stamp":
      return st.stamps;
    case "reward":
      return st.points;
    case "cashback":
    case "gift":
      return st.balance;
    case "discount":
      return st.totalSpend;
    case "coupon":
      return st.used ? 0 : 1;
    default:
      return st.visits;
  }
}

const UNIT: Record<string, string> = { stamp: "ختم", reward: "نقطة", multipass: "زيارة", membership: "زيارة", cashback: "ر.س", gift: "ر.س", discount: "ر.س", coupon: "" };

/* ---------- Arabic counts (glossary: ختم / ختمان / 3–10 أختام / 11+ ختمًا) ---------- */
export function stampsAr(n: number) {
  return n === 1 ? "ختم واحد" : n === 2 ? "ختمان" : n >= 3 && n <= 10 ? `${n} أختام` : `${n} ختمًا`;
}

/* ---------- daily limit ("already stamped today") ---------- */
export type DailyBlock = { title: string; hint: string };

/**
 * Is adding blocked for the rest of the Riyadh day (one visit a day, or the stamp daily limit reached)?
 * Shown on the card screen before the cashier taps, so the customer hears the reason right away. Redeeming stays possible.
 */
export async function dailyBlock(cc: Row, cfg: CardConfig, now = new Date()): Promise<DailyBlock | null> {
  const canRedeem = cfg.type === "stamp" ? cc.rewardsAvailable > 0 : cfg.type === "reward" ? cc.points > 0 : false;
  const after = `يمكن الإضافة مجددًا بعد منتصف الليل بتوقيت الرياض.${canRedeem ? " صرف المكافأة ما زال متاحًا." : ""}`;
  const visitMode = cfg.type === "stamp" && cfg.settings.earnMode === "visit";
  // a gift card's add is a top-up, never limited; its once-a-day spend is refused by the server with its own sentence
  if (cfg.settings.oncePerDay && cfg.type !== "gift" && sameRiyadhDay(cc.lastVisitAt, now))
    return { title: visitMode || cfg.type !== "stamp" ? "سُجّلت زيارة لهذه البطاقة اليوم" : "أُضيف ختم لهذه البطاقة اليوم", hint: `هذه البطاقة تسمح بزيارة واحدة في اليوم. ${after}` };
  const limit = cfg.type === "stamp" ? Math.max(0, Number(cfg.settings.maxPerDay) || 0) : 0;
  if (!limit) return null;
  const today = await stampsToday(cc.id, now);
  if (today >= limit) return { title: `بلغت البطاقة الحد اليومي (${stampsAr(limit)})`, hint: after };
  return null;
}

/** Stamps added to a customer card since midnight Riyadh (reversed operations do not count). */
export async function stampsToday(customerCardId: string, now = new Date()) {
  const r = await db.transaction.aggregate({
    // referral payouts are not the cashier's doing: they must not use up the card's daily limit
    where: { customerCardId, kind: "stamp", createdAt: { gte: riyadhDayStart(now) }, note: { notIn: REFERRAL_NOTES }, ...NOT_UNDONE },
    _sum: { amount: true },
  });
  return r._sum.amount ?? 0;
}

/* ---------- undo («تراجع») ---------- */
/**
 * An undone scanner operation keeps its row (history is never deleted); its `device` gets the ":undone" suffix and a
 * reverse row (kind "adjust", device "<device>:undo", requestId "rv_<original id>" so it can only happen once) is
 * written next to it. Stats and counters skip both rows (net zero) with this filter.
 */
export const UNDO_MARK = ":undo";
export const NOT_UNDONE = { NOT: { device: { contains: UNDO_MARK } } };
/** Scanner device id (localStorage) — every scanner requestId starts with "<deviceId>_". */
export const cleanDeviceId = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z0-9]{8,24}$/.test(s) ? s : null;
};
/** How long the cashier can undo an operation from «آخر العمليات». */
export const UNDO_WINDOW_MS = 2 * 60_000;
/** Server-side grace for slow networks (the button is hidden on the device at exactly 2 minutes). */
export const UNDO_GRACE_MS = 15_000;

const DATE_KEYS = new Set(["lastVisitAt", "expiresAt", "lastRewardAt", "lastRedeemAt", "installedAt"]);
const UNDO_KEYS = new Set(["stamps", "points", "balance", "totalSpend", "visits", "rewardsAvailable", "rewardsRedeemed", "used", ...DATE_KEYS]);
export type UndoInfo = { tx: string; prev: Record<string, string | number | boolean | null> };

export function parseExtra(extra: string | null | undefined): Record<string, unknown> {
  try {
    const v = JSON.parse(extra || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** Previous values of the customer-card fields an operation is about to change (stored as `_undo` in CustomerCard.extra). */
export function undoSnapshot(cc: Record<string, unknown>, update: Record<string, unknown>): UndoInfo["prev"] {
  const prev: UndoInfo["prev"] = {};
  for (const k of Object.keys(update)) {
    if (!UNDO_KEYS.has(k)) continue;
    const v = cc[k];
    prev[k] = v instanceof Date ? v.toISOString() : v === undefined ? null : (v as string | number | boolean | null);
  }
  return prev;
}

/** The `_undo` snapshot as Prisma update data (dates revived), or null when it does not belong to this transaction. */
export function undoData(extra: string, txId: string): Record<string, unknown> | null {
  const u = parseExtra(extra)._undo as UndoInfo | undefined;
  if (!u || u.tx !== txId || !u.prev || typeof u.prev !== "object") return null;
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(u.prev)) {
    if (!UNDO_KEYS.has(k)) continue;
    data[k] = DATE_KEYS.has(k) ? (v ? new Date(String(v)) : null) : v;
  }
  return data;
}

/** What a transaction did, as the cashier would say it (for «آخر العمليات» and the undo note). */
export function opLabel(type: string, kind: string, amount: number) {
  const n = Math.abs(amount);
  const fmt = (x: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(x);
  switch (kind) {
    case "stamp":
      return `أضاف ${arCount(n, ["ختمًا واحدًا", "ختمين", "أختام", "ختمًا"])}`;
    case "points":
      return `أضاف ${arCount(n, ["نقطة واحدة", "نقطتين", "نقاط", "نقطة"])}`;
    case "cashback":
      return `أضاف ${fmt(n)} ر.س استردادًا نقديًا`;
    case "spend":
      return `عملية شراء بخصم ${fmt(n)}%`;
    case "visit":
      return type === "multipass" ? "استخدم زيارة من الباقة" : "سجّل زيارة";
    case "topup":
      return `شحن ${fmt(n)} ر.س`;
    case "redeem":
      return type === "stamp" ? (n > 1 ? `صرف ${arCount(n, ["مكافأة واحدة", "مكافأتين", "مكافآت", "مكافأة"])}` : "صرف المكافأة") : type === "cashback" || type === "gift" ? `خصم ${fmt(n)} ر.س من الرصيد` : "صرف المكافأة";
    case "adjust":
      return type === "membership" ? "جدّد العضوية" : type === "multipass" ? "جدّد الباقة" : "تعديل";
    default:
      return "عملية";
  }
}

/* ---------- codes that are not a card of this business ---------- */
export type CodeProblem = { reason: "not_silah" | "other_business" | "unknown"; title: string; hint: string };

/**
 * Why a scanned code matched no card of this merchant. Never reveals anything about the other business
 * (only that the card is not theirs). `scanned`: the text came from the camera (so free text is "not a Silah code").
 */
export async function codeProblem(merchantId: string, raw: string, scanned: boolean, opts: { codeOnly?: boolean } = {}): Promise<CodeProblem> {
  const text = latinDigits(raw).trim().slice(0, 300);
  // staff who may not search by phone / name (and the kiosk) get hints without that advice
  const byPhone = opts.codeOnly ? "" : "، أو ابحث بجوال العميل";
  const digits = text.replace(/\D/g, "");
  const app = text.match(/\/app\/([0-9-]{12,16})/);
  const p = text.match(/\/p\/([a-z0-9]{10,40})/i);
  const serial = app ? normalizeSerial(app[1]) : /^[\d\s-]+$/.test(text) && digits.length === 12 ? normalizeSerial(text) : null;
  const scan = !serial && !p ? cleanScanCode(text) : null;
  if (serial || p || scan) {
    const other = await db.customerCard.findFirst({
      where: serial ? { code: serial, card: { merchantId: { not: merchantId } } } : scan ? { scanCode: scan, card: { merchantId: { not: merchantId } } } : { id: p![1], card: { merchantId: { not: merchantId } } },
      select: { id: true },
    });
    if (other)
      return {
        reason: "other_business",
        title: "هذه البطاقة تابعة لنشاط تجاري آخر",
        hint: "لا يمكن إضافة أختام لها هنا. اطلب من العميل فتح بطاقة متجرك في المحفظة، أو ادعه للانضمام إلى برنامجك.",
      };
    return {
      reason: "unknown",
      title: "لم نجد بطاقة بهذا الرمز",
      hint: `ربما حُذفت البطاقة أو لم يُقرأ الرمز كاملا. امسح مجددًا${byPhone}.`,
    };
  }
  if (scanned)
    return {
      reason: "not_silah",
      title: "هذا الرمز ليس بطاقة ولاء",
      hint: `قد يكون رمز دفع أو رابطًا آخر. اطلب من العميل فتح بطاقة الولاء من المحفظة (Apple أو Google) ثم امسحها${opts.codeOnly ? "" : "، أو ابحث بجواله"}.`,
    };
  return { reason: "unknown", title: "لا توجد نتائج", hint: opts.codeOnly ? "جرّب رقم البطاقة كاملا (12 حرفًا ورقمًا تحت الباركود) أو امسح الباركود." : "جرّب رقم البطاقة كاملا أو رقم الجوال أو الاسم." };
}

/** life: stamp-life info from loadStampLife() — when given, only still-valid stamps count.
 *  daily: dailyBlock() result — adding is blocked for today (shown before the cashier taps). */
export function describe(cc: Row, life?: StampLifeInfo | null, daily?: DailyBlock | null) {
  const cfg = configFromRow(cc.card);
  const st: CardState = life ? { ...cc, stampLife: life } : cc;
  const v = passView(cfg, st);
  const spec = actionSpec(cfg);
  const block = blockFor(cc, cfg);
  const req = requirements(cfg);
  const st0 = cfg.settings;
  const visitMode = cfg.type === "stamp" && st0.earnMode === "visit";
  const addLabel =
    cfg.type === "multipass" ? "سجّل زيارة" : cfg.type === "membership" ? "سجّل زيارة" : visitMode ? "أضف زيارة" : cfg.type === "stamp" ? "أضف ختمًا" : spec.add;
  const redeemLabel = cfg.type === "stamp" ? "صرف المكافأة" : spec.redeem;
  return {
    id: cc.id,
    // the scanner works with the scan code; the serial (the card's bearer key) never leaves the server here (round 17C)
    code: cc.scanCode ? formatScanCode(cc.scanCode) : cc.code,
    customerId: cc.customerId,
    cardId: cc.cardId,
    customer: cc.customer.name,
    phone: cc.customer.phone,
    email: cc.customer.email,
    birthday: cc.customer.birthday,
    /** true when customer details were hidden from this staff member (maskCard) */
    masked: false,
    /** true when this view was made for the customer-facing kiosk (always masked, one add per scan, no «صرف») */
    kiosk: false,
    cardName: cc.card.name,
    cardStatus: cc.card.status,
    testMode: isTestMode(cc.card.status),
    status: cc.status,
    type: cfg.type,
    typeName: cardTypeInfo(cfg.type).name,
    valid: !block,
    daily: daily ?? null,
    expired: block?.code === "expired",
    block,
    req,
    summary: v.fields.map((f) => `${f.label}: ${f.value}`).join(" · "),
    headline: { label: v.headerLabel, value: v.headerValue },
    fields: v.fields,
    grid: v.grid,
    spec: {
      ...spec,
      add: addLabel,
      redeem: redeemLabel,
      // visit mode: the stepper counts visits (each = stampsPerVisit stamps); manual mode counts stamps
      askQty: spec.askQty || visitMode,
      qtyUnit: visitMode ? "visit" : "stamp",
      askPurchase: spec.askPurchase || req.purchaseRequired,
    },
    stampsPerVisit: visitMode ? Math.max(1, Number(st0.stampsPerVisit) || 1) : 1,
    oncePerDay: !!st0.oncePerDay,
    unit: UNIT[cfg.type] ?? "",
    rewards: cfg.type === "reward" ? cfg.settings.rewards : [],
    rewardName: cfg.settings.rewardName,
    stamps: life ? life.active : cc.stamps,
    expiredStamps: life ? life.expired : 0,
    stampNotice: v.notice ?? null,
    points: cc.points,
    balance: cc.balance,
    visits: cc.visits,
    visitsTotal: cfg.settings.visitsTotal,
    rewardsAvailable: cc.rewardsAvailable,
    rewardsRedeemed: cc.rewardsRedeemed,
    lastRewardAt: cc.lastRewardAt?.toISOString() ?? null,
    lastRedeemAt: cc.lastRedeemAt?.toISOString() ?? null,
    lastVisitAt: cc.lastVisitAt?.toISOString() ?? null,
    expiresAt: cc.expiresAt?.toISOString() ?? null,
    installedAt: cc.installedAt?.toISOString() ?? null,
    createdAt: cc.createdAt.toISOString(),
    installedVia: cc.installedVia,
    stampColor: cfg.design.stampOn,
    stampOff: cfg.design.stampOff,
    bg: cfg.design.bg,
    fg: cfg.design.text,
  };
}
export type ScanCard = ReturnType<typeof describe>;

export async function findById(merchantId: string, id: string) {
  const cc = await db.customerCard.findFirst({ where: { id, card: { merchantId } }, include });
  // a card / account deleted between Prisma's include queries comes back as null: not found (review 2026-12-19, L13)
  return cc && cc.card && cc.customer ? cc : null;
}

/* ---------- atomic balance writes (optimistic concurrency on CustomerCard.version) ---------- */
/** Shown when a card kept changing under an operation (several operations on the same card at the same instant). */
export const CARD_BUSY = "تعذّر حفظ العملية لأن البطاقة تغيّرت بعملية أخرى في اللحظة نفسها. أعد المحاولة.";
/** Read → compute → guarded write attempts before giving up with CARD_BUSY. */
export const WRITE_TRIES = 8;
/** Returned by a step of withCardRetry when the card changed between its read and its write. */
export const CONFLICT = Symbol("card-version-conflict");
export class CardBusyError extends Error {
  constructor() {
    super(CARD_BUSY);
    this.name = "CardBusyError";
  }
}
class VersionConflict extends Error {}

/* In-process locks, kept on globalThis so every route bundle (and HMR copy) shares them. Written for SQLite, where two
 * write transactions waiting for each other's lock deadlocked until the 5 s busy timeout; kept on Postgres because
 * operations on the SAME card still run one at a time per process (no version conflict at all in a single process,
 * no retry round trip to the database). The version guard still protects against a second process and against
 * writers that do not take these locks. Writes to DIFFERENT cards no longer wait for each other (round 26): they only
 * share CARD_WRITE_SLOTS, below. */
const G = globalThis as unknown as { __silahLocks?: Map<string, Promise<void>> };
/**
 * At most CARD_WRITE_SLOTS guarded card writes hold a database connection at once in this process (round 26; until then
 * one global "card-write" lock let only one through, about 25 writes a second for the whole site). The pool has 5
 * connections, so a burst of stamps still leaves 2 for the dashboard and the pages.
 */
export const CARD_WRITE_SLOTS = 3;
const S = globalThis as unknown as { __silahCardWriteSlots?: { busy: number; queue: (() => void)[] } };
async function withWriteSlot<T>(fn: () => Promise<T>): Promise<T> {
  const slots = (S.__silahCardWriteSlots ??= { busy: 0, queue: [] });
  if (slots.busy >= CARD_WRITE_SLOTS) await new Promise<void>((r) => slots.queue.push(r));
  else slots.busy++;
  try {
    return await fn();
  } finally {
    // hand the slot straight to the next waiter (busy stays the same), or free it
    const next = slots.queue.shift();
    if (next) next();
    else slots.busy--;
  }
}

async function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const locks = (G.__silahLocks ??= new Map());
  const prev = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  const tail = prev.then(() => mine);
  locks.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === tail) locks.delete(key);
  }
}

/** A unique-index violation (requestId / referral key already written, or a code collision). */
export const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * ONE guarded balance write: the CustomerCard row is updated only when its `version` is still the one that was read,
 * and the version moves on; the Transaction row(s) and any further writes (`more`) commit in the same database
 * transaction or not at all. Returns false when another operation changed the card in between: the caller re-reads,
 * computes again and retries (withCardRetry). A unique violation (same requestId) rolls everything back and is thrown.
 */
export async function writeCardGuarded(
  cc: { id: string; version: number },
  data: Prisma.CustomerCardUpdateManyMutationInput,
  rows: Prisma.TransactionUncheckedCreateInput[],
  more?: (tx: Prisma.TransactionClient) => Promise<unknown>,
  /** extra conditions the write must still see, e.g. the card status the step was computed for (review 2026-12-21,
   * DI-5: a status change between the read and the write used to land a stamp as test on a just-activated card) */
  where: Prisma.CustomerCardWhereInput = {},
): Promise<boolean> {
  try {
    await withWriteSlot(() =>
      db.$transaction(
        async (tx) => {
          const r = await tx.customerCard.updateMany({ where: { ...where, id: cc.id, version: cc.version }, data: { ...data, version: { increment: 1 } } });
          if (r.count !== 1) throw new VersionConflict();
          for (const row of rows) await tx.transaction.create({ data: row });
          if (more) await more(tx);
        },
        // Prisma's defaults (2 s to get a pooled connection, 5 s to finish) are tight on a 5-connection pool shared with
        // a dashboard that fires ~27 queries at once; a cashier's tap should wait a little rather than fail
        TX_OPTS,
      ),
    );
    return true;
  } catch (e) {
    if (e instanceof VersionConflict) return false;
    // no pooled connection in time (P2024) / the transaction timed out and was rolled back (P2028): nothing was
    // written, so the caller gets the same "try again" as a busy card; a retry with the same requestId is safe
    if (isPoolTimeout(e)) throw new CardBusyError();
    throw e;
  }
}

const TX_OPTS = { maxWait: 5_000, timeout: 10_000 } as const;
// P2024 / P2028 from Prisma, or pg-pool's own waiter timeout, which the pg driver adapter passes through as a plain
// Error since Prisma 7 (review 2026-12-21, OPS-6): both mean «the pool is busy, try again», never a failed write
const isPoolTimeout = (e: unknown) =>
  (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2024" || e.code === "P2028")) ||
  (e instanceof Error && /timeout exceeded when trying to connect/i.test(e.message));

/**
 * Run `step` (read the card, compute, writeCardGuarded) until it does not answer CONFLICT; CardBusyError after
 * WRITE_TRIES. `cardId`: steps on the same card run one after another in this process (a burst on one card queues
 * instead of colliding).
 */
export async function withCardRetry<T>(step: (attempt: number) => Promise<T | typeof CONFLICT>, cardId?: string): Promise<T> {
  for (let i = 0; i < WRITE_TRIES; i++) {
    const r = cardId ? await locked(`card:${cardId}`, () => step(i)) : await step(i);
    if (r !== CONFLICT) return r as T;
    // short random pause so a burst of operations on one card does not collide again in lock-step
    await new Promise((res) => setTimeout(res, 5 + Math.random() * 15 * (i + 1)));
  }
  throw new CardBusyError();
}

/** Who made a transaction, by name at the time (Transaction.staffName): the manager's name, "" for the owner / system. */
export const staffNameOf = (s: { manager?: { name?: string | null } | null } | null | undefined) => (s?.manager?.name ?? "").slice(0, 120);

/* ---------- referral ---------- */
/** Most referral payouts one referrer card receives (rolling windows): join farming with throw-away numbers stops here. */
export const REFERRAL_CAP = { day: 5, month: 20 } as const;
export const REFERRAL_NOTES = ["مكافأة إحالة", "مكافأة إحالة صديق"];
const DAY = 864e5;

/** Has this referrer card already been paid REFERRAL_CAP.day referral bonuses in 24 h, or .month in 30 days? */
export async function referralCapReached(referrerCardId: string, now = new Date()) {
  const where = (ms: number): Prisma.TransactionWhereInput => ({
    customerCardId: referrerCardId,
    note: { in: REFERRAL_NOTES },
    createdAt: { gte: new Date(now.getTime() - ms) },
    // the card's own newcomer bonus (when it joined through someone else's link) is not a payout to it as a referrer
    OR: [{ requestId: null }, { NOT: { requestId: { startsWith: "referral:new:" } } }],
  });
  if ((await db.transaction.count({ where: where(DAY) })) >= REFERRAL_CAP.day) return true;
  return (await db.transaction.count({ where: where(30 * DAY) })) >= REFERRAL_CAP.month;
}

/** The card's public referral code (CustomerCard.refCode), created on first use for cards that have none. */
export async function ensureRefCode(cc: { id: string; refCode: string | null }) {
  if (cc.refCode) return cc.refCode;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await db.customerCard.updateMany({ where: { id: cc.id, refCode: null }, data: { refCode: newRefCode() } });
      if (r.count) break;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  return (await db.customerCard.findUnique({ where: { id: cc.id }, select: { refCode: true } }))?.refCode ?? "";
}

/** A refCode no other card has (new cards get one at issue). */
export async function freshRefCode() {
  let code = newRefCode();
  while (await db.customerCard.findUnique({ where: { refCode: code }, select: { id: true } })) code = newRefCode();
  return code;
}

/**
 * The referrer card behind a `?ref=` value on card `cardId` (active cards only): the refCode, or — links shared before
 * round 6 — the 12-digit serial, so old links still credit the referrer. Callers never echo the serial back.
 */
export async function findReferrer(cardId: string, ref: unknown) {
  const raw = latinDigits(typeof ref === "string" ? ref : "").trim().slice(0, 40);
  if (!raw) return null;
  const rc = cleanRefCode(raw);
  const serial = !rc && /^[\d\s-]+$/.test(raw) && raw.replace(/\D/g, "").length === 12 ? normalizeSerial(raw) : null;
  if (!rc && !serial) return null;
  // a public lookup that answers with a first name: wrong guesses count against the address (review 2026-12-19, L12),
  // on the ref counter, so a dead referral link never blocks the address's card pages (review 2026-12-21, DI-4)
  return guardRef(() =>
    db.customerCard.findFirst({
      where: { ...(rc ? { refCode: rc } : { code: serial! }), cardId, status: "active" },
      include: { card: true, customer: { select: { name: true } } },
    }),
  );
}

/**
 * Credit the referrer card `referrerId` with `n` stamps / points for the newcomer card `newcomerId`. One guarded write
 * with its Transaction row; the row's requestId "referral:by:<newcomer id>" makes the payout happen once per newcomer
 * even when two requests race. Skipped for a removed / paused referrer, a plan without the referral feature (checked
 * by the callers) and a referrer that reached REFERRAL_CAP. Syncs the referrer's wallet pass after the commit.
 * Returns true when paid.
 */
export async function payReferrer(opts: {
  merchantId: string;
  referrerId: string;
  newcomerId: string;
  n: number;
  note: string;
  device: string;
  managerId?: string | null;
  staffName?: string;
}) {
  if (!(opts.n > 0)) return false;
  try {
    const paid = await withCardRetry(async () => {
      const referrer = await db.customerCard.findFirst({ where: { id: opts.referrerId, card: { merchantId: opts.merchantId } }, include: { card: true } });
      if (!referrer || referrer.id === opts.newcomerId || referrer.status === "removed" || referrer.card.status === "paused") return false;
      if (await referralCapReached(referrer.id)) return false;
      const rcfg = configFromRow(referrer.card);
      const up = bonusUpdate(rcfg, referrer, opts.n);
      if (!up) return false;
      try {
        const ok = await writeCardGuarded(referrer, { ...up, referralStamps: { increment: opts.n } }, [
          {
            merchantId: opts.merchantId,
            customerCardId: referrer.id,
            managerId: opts.managerId ?? null,
            staffName: opts.staffName ?? "",
            kind: rcfg.type === "reward" ? "points" : "stamp",
            amount: opts.n,
            note: opts.note,
            device: opts.device,
            balance: rcfg.type === "reward" ? (up.points ?? 0) : (up.stamps ?? 0),
            test: referrer.card.status !== "active",
            requestId: `referral:by:${opts.newcomerId}`,
          },
        ]);
        return ok ? true : CONFLICT;
      } catch (e) {
        if (isUniqueViolation(e)) return false; // already paid for this newcomer
        throw e;
      }
    }, opts.referrerId);
    if (paid) syncWallets(opts.referrerId, { reason: "referral" });
    return paid;
  } catch (e) {
    if (e instanceof CardBusyError) {
      console.error("[referral] referrer card busy, payout skipped", opts.referrerId);
      return false;
    }
    throw e;
  }
}

/** Stamps (or points for points cards) added as a bonus, rolling full stamp cards into rewards. */
/** Most stamps / points one bonus (welcome UTM link, referral) may grant: a stored "1e15" must not become a balance. */
export const BONUS_MAX = 1000;

export function bonusUpdate(cfg: CardConfig, st: { stamps: number; points: number; rewardsAvailable: number; rewardsRedeemed: number }, n: number) {
  // the amount comes from card settings typed by the merchant (or imported JSON): whole, finite, bounded
  n = Math.min(BONUS_MAX, Math.floor(Number(n) || 0));
  if (n <= 0) return null;
  if (cfg.type === "reward") return { points: st.points + n };
  if (cfg.type !== "stamp") return null;
  const total = Math.max(1, Math.floor(cfg.design.stampCount) || 1);
  // completed cards in one step (a loop here ran once per completed card, so a huge amount froze the whole process)
  const sum = st.stamps + n;
  const completed = Math.floor(sum / total);
  const stamps = sum - completed * total;
  return {
    stamps,
    rewardsAvailable: st.rewardsAvailable + (cfg.info.autoRedeem ? 0 : completed),
    rewardsRedeemed: st.rewardsRedeemed + (cfg.info.autoRedeem ? completed : 0),
  } as { stamps?: number; points?: number; rewardsAvailable?: number; rewardsRedeemed?: number };
}

/**
 * Referral bonus paid on the referred customer's FIRST visit (info.referral.trigger === "first_visit").
 * Credits the newcomer (`cc`) and the referrer card, each with one guarded write + its Transaction row
 * ("مكافأة إحالة"), and increments referralStamps. requestIds "referral:new:<id>" / "referral:by:<id>" make each
 * payout happen once even under concurrent scans; the referrer is subject to REFERRAL_CAP. Removed referrer cards
 * are skipped. Returns the amount credited to the newcomer (0 when nothing was paid).
 * Wallet passes: only the referrer's pass is synced here. The caller (the scan) reloads the newcomer row and syncs it
 * once for the whole operation, so a first visit with a referral costs one APNs push / Google patch, not two.
 */
export async function payReferralOnFirstVisit(opts: {
  merchantId: string;
  managerId: string | null;
  staffName?: string;
  device: string;
  cc: Row; // the newcomer card, state AFTER the visit was recorded
}) {
  const { cc } = opts;
  if (!cc.referredById) return 0;
  // «برنامج الإحالة» is a Grow+ feature: no referral payouts on plans without it
  const merchant = await db.merchant.findUnique({ where: { id: opts.merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
  if (!merchant || !hasFeature(merchant, "referral")) return 0;
  const cfg = configFromRow(cc.card);
  const ref = cfg.info.referral as { enabled?: boolean; referrer?: number; newcomer?: number; trigger?: string } | undefined;
  if (!ref?.enabled || ref.trigger !== "first_visit") return 0;
  const already = await db.transaction.count({ where: { customerCardId: cc.id, note: "مكافأة إحالة", OR: [{ requestId: null }, { NOT: { requestId: { startsWith: "referral:by:" } } }] } });
  if (already) return 0;
  let paid = 0;
  const test = cc.card.status !== "active";

  const nNew = Math.max(0, Number(ref.newcomer) || 0);
  if (nNew > 0 && (cfg.type === "stamp" || cfg.type === "reward")) {
    try {
      paid = await withCardRetry(async () => {
        const cur = await db.customerCard.findUnique({ where: { id: cc.id } });
        const up = cur ? bonusUpdate(cfg, cur, nNew) : null;
        if (!cur || !up) return 0;
        try {
          const ok = await writeCardGuarded(cur, { ...up, referralStamps: { increment: nNew } }, [
            {
              merchantId: opts.merchantId,
              customerCardId: cc.id,
              managerId: opts.managerId,
              staffName: opts.staffName ?? "",
              kind: cfg.type === "reward" ? "points" : "stamp",
              amount: nNew,
              note: "مكافأة إحالة",
              device: opts.device,
              balance: cfg.type === "reward" ? (up.points ?? 0) : (up.stamps ?? 0),
              test,
              requestId: `referral:new:${cc.id}`,
            },
          ]);
          return ok ? nNew : CONFLICT;
        } catch (e) {
          if (isUniqueViolation(e)) return 0; // paid by a concurrent request
          throw e;
        }
      }, cc.id);
    } catch (e) {
      if (!(e instanceof CardBusyError)) throw e;
      console.error("[referral] newcomer card busy, bonus skipped", cc.id);
    }
  }

  await payReferrer({
    merchantId: opts.merchantId,
    referrerId: cc.referredById,
    newcomerId: cc.id,
    n: Math.max(0, Number(ref.referrer) || 0),
    note: "مكافأة إحالة",
    device: opts.device,
    managerId: opts.managerId,
    staffName: opts.staffName,
  });
  return paid;
}
