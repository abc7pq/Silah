// Push automation rules: definitions (presets + custom triggers), event builder and a pure evaluator.
// No DB / server imports — safe on client and server. Owned by the Messages area.
import { RFM_DEFAULTS, type RfmSeg } from "./rfm";
import { awaitingActivation } from "./cardModel";

export type Unit = "hours" | "days";
export type Direction = "after" | "before";
/** Stored as AutoPushRule.config JSON. */
/** `enabledAt`: when the rule was last switched on (ISO); a send whose due moment is before it never goes out, so
 * enabling a rule does not back-fill the last two days of events (round 40, AUT-3). Absent on rows saved before. */
export type RuleConfig = { unit: Unit; amount: number; direction?: Direction; segment?: string; threshold?: number; cardIds?: string[]; enabledAt?: string };

export const RFM_SEGMENTS = RFM_DEFAULTS.map((s) => s.name);

/* ------------------------------------------------------------------ Asia/Riyadh calendar */
// Day boundaries (daily dedupe, birthdays, day-based delays) follow Asia/Riyadh whatever the server time zone is.
// Riyadh is UTC+3 all year (no daylight saving), so a fixed offset is exact.
export const RIYADH_OFFSET_MS = 3 * 36e5;
export function riyadhParts(d: Date) {
  const x = new Date(d.getTime() + RIYADH_OFFSET_MS);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), h: x.getUTCHours(), min: x.getUTCMinutes(), wd: x.getUTCDay() };
}
/** The instant of a Riyadh wall-clock time (month 0-based; day overflow rolls over like Date.UTC). */
export const riyadhTime = (y: number, m: number, d: number, h = 0, min = 0) => new Date(Date.UTC(y, m, d, h, min) - RIYADH_OFFSET_MS);
export function riyadhDayStart(d: Date) {
  const p = riyadhParts(d);
  return riyadhTime(p.y, p.m, p.d);
}
const p2 = (n: number) => String(n).padStart(2, "0");
/** "YYYY-MM-DD" of the Riyadh calendar day (daily dedupe keys). */
export function riyadhDateKey(d: Date) {
  const p = riyadhParts(d);
  return `${p.y}-${p2(p.m + 1)}-${p2(p.d)}`;
}
/** "dd/mm/yyyy HH:MM" in Riyadh time. */
export function fmtRiyadh(d: Date) {
  const p = riyadhParts(d);
  return `${p2(p.d)}/${p2(p.m + 1)}/${p.y} ${p2(p.h)}:${p2(p.min)}`;
}
/** "dd/mm HH:MM" in Riyadh time. */
export function fmtRiyadhShort(d: Date) {
  const p = riyadhParts(d);
  return `${p2(p.d)}/${p2(p.m + 1)} ${p2(p.h)}:${p2(p.min)}`;
}
export const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Parse a "dd/mm" (or "dd/mm/yyyy") birthday → day + month (0-based), or null. */
export function parseBirthday(raw: string): { d: number; m: number } | null {
  const x = /^(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?$/.exec((raw || "").trim());
  if (!x) return null;
  const d = Number(x[1]), m = Number(x[2]) - 1;
  if (m < 0 || m > 11 || d < 1 || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m]) return null;
  return { d, m };
}
/** Day of the month the birthday is celebrated in year y: 29/02 falls on 28/02 in non-leap years. */
export const birthdayDayIn = (b: { d: number; m: number }, y: number) => (b.m === 1 && b.d === 29 && !isLeapYear(y) ? 28 : b.d);
/**
 * Days from the Riyadh day of `now` to the next celebration of a birthday (month 0-based; 0 = today). A 29/02 birthday
 * is celebrated on 28/02 in a common year instead of rolling over to 1 March (review 2026-12-19B, L17).
 */
export function daysToNextBirthday(b: { d: number; m: number }, now: Date): number {
  const p = riyadhParts(now);
  const today = Date.UTC(p.y, p.m, p.d);
  let next = Date.UTC(p.y, b.m, birthdayDayIn(b, p.y));
  if (next < today) next = Date.UTC(p.y + 1, b.m, birthdayDayIn(b, p.y + 1));
  return Math.round((next - today) / 864e5);
}
/** True when "dd/mm" is today on the Riyadh calendar (29/02 → 28/02 in non-leap years). */
export function isBirthdayToday(raw: string, now: Date) {
  const b = parseBirthday(raw);
  if (!b) return false;
  const t = riyadhParts(now);
  return t.m === b.m && t.d === birthdayDayIn(b, t.y);
}

/* ------------------------------------------------------------------ placeholders */
export const PLACEHOLDERS: { key: string; label: string; sample: string }[] = [
  { key: "customerFirstName", label: "الاسم الأول", sample: "سارة" },
  { key: "customerName", label: "الاسم الكامل", sample: "سارة العتيبي" },
  { key: "brandName", label: "اسم النشاط", sample: "" },
  { key: "cardName", label: "اسم البطاقة", sample: "بطاقة الأختام" },
  { key: "stamps", label: "الأختام", sample: "6" },
  { key: "points", label: "النقاط", sample: "120" },
  { key: "rewards", label: "المكافآت المتاحة", sample: "1" },
  { key: "cardLink", label: "رابط البطاقة", sample: "silah.win/app/…" },
  { key: "todayHijri", label: "تاريخ اليوم بالهجري", sample: "1 رمضان 1448هـ" },
];
export const PLACEHOLDER_KEYS = PLACEHOLDERS.map((p) => p.key);
export const MAX_PUSH = 240;

/** Preview-only fill with sample values (never stored). */
export function previewText(text: string, brand: string) {
  return text.replace(/\{(\w+)\}/g, (m, k) => {
    if (k === "brandName") return brand || m;
    return PLACEHOLDERS.find((p) => p.key === k)?.sample || m;
  });
}

/* ------------------------------------------------------------------ presets */
export type PresetDef = {
  key: string; // unique block key (trigger or rfm:<segment>)
  trigger: string;
  title: string;
  desc: string;
  unit: Unit;
  amount: number;
  direction: Direction;
  message: string;
  segment?: string;
  needsBirthday?: boolean;
};

const RFM_MSG: Record<string, string> = {
  "يحتاج اهتمام": "{customerFirstName}، نفتقد زياراتك! زيارتك هذا الأسبوع لها ختم إضافي علينا.",
  "منتظم": "شكرًا لأنك من ضيوفنا الدائمين يا {customerFirstName} 🌟 وجودك يصنع الفرق في {brandName}.",
  "أبطال": "أنت من أبطال {brandName} 🏆 شكرًا لولائك، مفاجأة صغيرة بانتظارك في زيارتك القادمة.",
  "معرّض للخسارة": "{customerFirstName}، طال غيابك! أختامك مضاعفة إذا زرتنا خلال 7 أيام.",
  "متوسط": "زيارة واحدة إضافية تقرّبك من مكافأتك يا {customerFirstName} ☕",
  "في نمو": "رائع يا {customerFirstName}! زياراتك تزداد، ومكافأتك أقرب مما تتوقع.",
  "خامل": "مرحبًا {customerFirstName}، بطاقتك في {brandName} ما زالت بانتظارك. يسعدنا رؤيتك من جديد.",
  "غير مؤكد": "{customerFirstName}، جديدنا بانتظارك في زيارتك القادمة، ونرحّب بك دائمًا في {brandName}.",
  "مبتدئ": "أهلا بك في {brandName} يا {customerFirstName} 👋 كل زيارة تقرّبك من مكافأتك الأولى.",
};

export const BASE_PRESETS: PresetDef[] = [
  {
    key: "feedback", trigger: "feedback", title: "طلب تقييم", desc: "يُرسل بعد كل زيارة ليقيّم العميل زيارته.", unit: "hours", amount: 1, direction: "after",
    message: "شكرًا لزيارتك يا {customerFirstName} ☕ كيف كانت تجربتك في {brandName}؟ رأيك يهمنا ولن يستغرق سوى ثوان.",
  },
  {
    key: "next_visit", trigger: "next_visit", title: "تذكير بالزيارة القادمة", desc: "يُرسل بعد مرور مدة على آخر ختم دون زيارة جديدة.", unit: "days", amount: 28, direction: "after",
    message: "اشتقنا لك يا {customerFirstName}! أختامك الحالية: {stamps}، وكل زيارة تقرّبك من مكافأتك.",
  },
  {
    key: "birthday", trigger: "birthday", title: "عيد الميلاد", desc: "تهنئة قبل عيد ميلاد العميل بأيام. إن ذكرت فيها هدية فقدّمها له عند زيارته.", unit: "days", amount: 2, direction: "before", needsBirthday: true,
    message: "كل عام وأنت بخير يا {customerFirstName} 🎂 هديتك من {brandName} بانتظارك هذا الأسبوع.",
  },
  {
    key: "referral_reminder", trigger: "referral_reminder", title: "تذكير الإحالة", desc: "يُرسل بعد إصدار البطاقة ليدعو العميل أصدقاءه، إذا كانت الإحالة مفعّلة في البطاقة.", unit: "hours", amount: 24, direction: "after",
    message: "شارك {cardName} مع أصدقائك 🎁 واحصل على مكافأة عن كل صديق تدعوه.",
  },
];

export const RFM_PRESETS: PresetDef[] = RFM_SEGMENTS.map((s) => ({
  key: `rfm:${s}`,
  trigger: "rfm_change",
  segment: s,
  title: `الانتقال إلى شريحة «${s}»`,
  desc:
    s === RFM_DEFAULTS.find((b) => b.fFrom === 0 && b.rFrom === 0)?.name
      ? "يُرسل مرة واحدة عند إصدار أول بطاقة للعميل."
      : "يُرسل مرة واحدة عند انتقال العميل إلى هذه الشريحة: بزيارة تنقله إليها (على بطاقة تلك الزيارة) أو بمرور الوقت بلا زيارة (على بطاقة آخر زيارة).",
  unit: "hours" as Unit,
  amount: 2,
  direction: "after" as Direction,
  message: RFM_MSG[s] ?? "مرحبًا {customerFirstName}، نسعد بزيارتك القادمة في {brandName}.",
}));

export const ALL_PRESETS = [...BASE_PRESETS, ...RFM_PRESETS];
export const presetKey = (trigger: string, segment?: string) => (trigger === "rfm_change" ? `rfm:${segment ?? ""}` : trigger);

/* ------------------------------------------------------------------ custom triggers */
export type TriggerDef = { id: string; label: string; threshold?: string; segment?: boolean; before?: boolean; hint?: string };

export const CUSTOM_TRIGGERS: TriggerDef[] = [
  { id: "rfm_segment", label: "دخول شريحة RFM", segment: true },
  { id: "bonuses_reached", label: "بلوغ عدد معيّن من النقاط", threshold: "عدد النقاط" },
  { id: "bonuses_expiring", label: "نقاط على وشك الانتهاء", before: true },
  { id: "card_expired", label: "انتهاء صلاحية البطاقة", before: true },
  { id: "card_installed", label: "تثبيت البطاقة" },
  { id: "review_sent", label: "تقييم جديد من العميل" },
  { id: "referral_added", label: "إحالة جديدة" },
  { id: "rewards_reached", label: "بلوغ عدد معيّن من المكافآت", threshold: "عدد المكافآت" },
  { id: "rewards_used", label: "صرف عدد معيّن من المكافآت", threshold: "عدد المكافآت المصروفة" },
  { id: "stamps_reached", label: "بلوغ عدد معيّن من الأختام", threshold: "عدد الأختام" },
  { id: "stamps_expiring", label: "أختام على وشك الانتهاء", before: true },
  { id: "next_visit", label: "تذكير بالزيارة القادمة" },
];

export const triggerLabel = (id: string) =>
  CUSTOM_TRIGGERS.find((t) => t.id === id)?.label ?? ALL_PRESETS.find((p) => p.trigger === id)?.title ?? id;

/* ------------------------------------------------------------------ events */
export type EventType =
  | "stamp" | "last_visit" | "birthday" | "issue" | "rfm" | "points" | "points_expiring" | "card_expiry"
  | "installed" | "review" | "referral" | "rewards" | "rewards_used" | "stamps" | "stamps_expiring";

/** Which event type fires each trigger (preset + custom share ids where meaning is identical). */
export const TRIGGER_EVENT: Record<string, EventType> = {
  feedback: "stamp",
  next_visit: "last_visit",
  birthday: "birthday",
  referral_reminder: "issue",
  rfm_change: "rfm",
  rfm_segment: "rfm",
  bonuses_reached: "points",
  bonuses_expiring: "points_expiring",
  card_expired: "card_expiry",
  card_installed: "installed",
  review_sent: "review",
  referral_added: "referral",
  rewards_reached: "rewards",
  rewards_used: "rewards_used",
  stamps_reached: "stamps",
  stamps_expiring: "stamps_expiring",
};

export type PushEvent = {
  type: EventType;
  customerId: string;
  customerCardId: string;
  cardId: string;
  at: Date;
  value?: number; // balance after the event (thresholds)
  prev?: number; // balance before (thresholds: fire only when crossing)
  segment?: string;
};

export type EvalRule = {
  id: string;
  trigger: string;
  enabled: boolean;
  message: string;
  cardId?: string | null;
  config: RuleConfig;
};

export type DueSend = { rule: EvalRule; event: PushEvent; dueAt: Date };

const HOUR = 36e5;
const DAY = 864e5;
export const offsetMs = (c: Pick<RuleConfig, "unit" | "amount">) => Math.max(0, Number(c.amount) || 0) * (c.unit === "days" ? DAY : HOUR);

/** Day-based delays send at this Riyadh hour (e.g. "28 days after the last visit" → that calendar day, 10:00 Riyadh). */
export const DAY_SEND_HOUR = 10;
/**
 * When a rule fires for an event at `at`: hour delays are exact; day delays count Riyadh calendar days and send at
 * DAY_SEND_HOUR Riyadh time, so the day never depends on the server time zone. A zero delay is the event time itself.
 */
export function ruleDueAt(at: Date, c: Pick<RuleConfig, "unit" | "amount">, dir: Direction = "after"): Date {
  const off = offsetMs(c);
  // 0 days «after» = at once; 0 days «before» = on the day at DAY_SEND_HOUR, like every other day-based «before»
  // (a birthday greeting at 10:00, not at midnight; review 2026-12-19, M3)
  if (c.unit !== "days" || (off === 0 && dir !== "before")) return new Date(dir === "before" ? at.getTime() - off : at.getTime() + off);
  const n = Math.max(0, Math.round(Number(c.amount) || 0));
  const p = riyadhParts(at);
  return riyadhTime(p.y, p.m, p.d + (dir === "before" ? -n : n), DAY_SEND_HOUR);
}

export function parseConfig(json: string | null | undefined, fallback?: Partial<RuleConfig>): RuleConfig {
  let c: Partial<RuleConfig> = {};
  try {
    c = JSON.parse(json || "{}");
  } catch {
    c = {};
  }
  return {
    unit: c.unit === "days" || c.unit === "hours" ? c.unit : fallback?.unit ?? "hours",
    amount: Number.isFinite(Number(c.amount)) && c.amount !== undefined ? Number(c.amount) : fallback?.amount ?? 1,
    direction: c.direction === "before" || c.direction === "after" ? c.direction : fallback?.direction ?? "after",
    segment: c.segment ?? fallback?.segment,
    threshold: c.threshold !== undefined && Number.isFinite(Number(c.threshold)) ? Number(c.threshold) : fallback?.threshold,
    cardIds: Array.isArray(c.cardIds) ? c.cardIds.map(String) : fallback?.cardIds,
    // when the rule was switched on (round 40, AUT-3); the scheduler builds every rule through here, so the floor in
    // dueRules only exists if this line keeps it (review R40-C1: it was dropped and the floor never fired)
    enabledAt: typeof c.enabledAt === "string" && Number.isFinite(Date.parse(c.enabledAt)) ? c.enabledAt : undefined,
  };
}

/** Arabic duration with correct number agreement: "بعد ساعتين" / "قبل 3 أيام" / "فورًا". */
export function describeDelay(c: Pick<RuleConfig, "unit" | "amount" | "direction">) {
  const n = Math.max(0, Math.round(Number(c.amount) || 0));
  if (n === 0) return "فورًا";
  const h = c.unit === "hours";
  const word =
    n === 1 ? (h ? "ساعة واحدة" : "يوم واحد")
    : n === 2 ? (h ? "ساعتين" : "يومين")
    : n <= 10 ? `${n} ${h ? "ساعات" : "أيام"}`
    : `${n} ${h ? "ساعة" : "يومًا"}`;
  return `${c.direction === "before" ? "قبل" : "بعد"} ${word}`;
}

/**
 * Pure evaluator. Returns the sends that are due at `now`:
 *  - "after" rules: dueAt = event.at + offset;  "before" rules: dueAt = event.at − offset and the event must still be ahead.
 *    Day offsets use Riyadh calendar days at DAY_SEND_HOUR (see ruleDueAt).
 *  - a send is due when dueAt ∈ (now − lookback, now].
 *  - card filter (config.cardIds or rule.cardId), RFM segment and threshold crossing are applied.
 *  - one send per (rule, customer card): the most recent due event wins.
 */
export function dueRules(rules: EvalRule[], events: PushEvent[], now: Date, opts: { lookbackMs?: number } = {}): DueSend[] {
  const lookback = opts.lookbackMs ?? 30 * DAY;
  const t = now.getTime();
  const best = new Map<string, DueSend>();
  for (const rule of rules) {
    if (!rule.enabled || !rule.message.trim()) continue;
    const type = TRIGGER_EVENT[rule.trigger];
    if (!type) continue;
    const cards = rule.config.cardIds?.length ? rule.config.cardIds : rule.cardId ? [rule.cardId] : null;
    const dir = rule.config.direction ?? "after";
    // nothing due from before the rule was switched on (round 40, AUT-3)
    const floor = rule.config.enabledAt ? Date.parse(rule.config.enabledAt) : NaN;
    for (const ev of events) {
      if (ev.type !== type) continue;
      if (cards && !cards.includes(ev.cardId)) continue;
      if ((rule.trigger === "rfm_change" || rule.trigger === "rfm_segment") && rule.config.segment && ev.segment !== rule.config.segment) continue;
      const th = rule.config.threshold;
      if (th !== undefined && th > 0 && (ev.value === undefined || ev.value < th || (ev.prev !== undefined && ev.prev >= th))) continue;
      const at = ev.at.getTime();
      const due = ruleDueAt(ev.at, rule.config, dir).getTime();
      if (due > t || due <= t - lookback) continue;
      // an «after» send whose due moment is before the switch-on is back-fill; a «before» send is judged by its event
      // (switching «قبل يوم» on at noon must still send for tomorrow's birthday; review R40-C5)
      if (Number.isFinite(floor) && (dir === "before" ? at : due) < floor) continue;
      // the moment already passed: too late for a "before" message. A 0 "before" («فورًا», e.g. on the birthday itself)
      // is due at the moment or on its day, so it still goes out that day (review 2026-12-19, M3: it never went out)
      const sameDay = !(Number(rule.config.amount) > 0);
      if (dir === "before" && (sameDay ? at + DAY <= t : at < t)) continue;
      const key = `${rule.id}|${ev.customerCardId}`;
      const prev = best.get(key);
      if (!prev || prev.dueAt.getTime() < due) best.set(key, { rule, event: ev, dueAt: new Date(due) });
    }
  }
  return [...best.values()].sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime());
}

/* ------------------------------------------------------------------ event builder (from plain DB rows) */
export type CardSnap = {
  id: string; cardId: string; customerId: string; createdAt: Date; stamps: number; points: number; rewardsAvailable: number; rewardsRedeemed: number;
  visits: number; expiresAt: Date | null; lastVisitAt: Date | null; installedAt: Date | null; lastRewardAt: Date | null; lastRedeemAt: Date | null;
  referredById: string | null; status: string;
  /** the programme's stamp count (stamp cards): a stamp row whose counter wrapped completed a lap of this size */
  stampTotal?: number;
  /** the programme's card type: a membership joined without value carries expiresAt = createdAt as its «بانتظار التفعيل»
   * marker, which is no expiry (review 2026-12-21C, TIME-2) */
  type?: string;
};
export type TxSnap = {
  customerCardId: string; kind: string; amount: number; balance: number; createdAt: Date;
  /** purchase amount of the row (a gift / coupon redeem with a purchase is a visit) */
  purchase?: number;
  /** a referral payout row: counts for the balance thresholds, never as a visit nor for «طلب تقييم» */
  referral?: boolean;
  /** set by the scheduler from the card type: is this row a visit (a gift / coupon redeem is, a stamp redeem is not) */
  visit?: boolean;
  /** rewards consumed by a redeem row (a stamp redeem of 3 rewards is one row); default 1 */
  redeemed?: number;
  /** visits this row stands for (a visit-mode stamp row written for «أضف زيارتين» is one row, two visits); default 1 */
  visits?: number;
  /** a multipass renewal: the card's visit counter restarted here, earlier visit rows of the card no longer count */
  reset?: boolean;
};
export type CustSnap = { id: string; birthday: string; createdAt: Date };
export type FeedbackSnap = { customerId: string; createdAt: Date };

/** Next occurrence (09:00 Riyadh) of a "dd/mm" birthday that is today or later (Riyadh calendar; 29/02 → 28/02 in non-leap years). */
export function nextBirthday(ddmm: string, now: Date): Date | null {
  const b = parseBirthday(ddmm);
  if (!b) return null;
  const today = riyadhDayStart(now);
  const y = riyadhParts(now).y;
  let x = riyadhTime(y, b.m, birthdayDayIn(b, y), 9);
  if (x < today) x = riyadhTime(y + 1, b.m, birthdayDayIn(b, y + 1), 9);
  return x;
}

const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / DAY);
/** The RFM band for `visits` visits and `days` days since the last one (clamped to the bands' edges), or null. */
export function segmentOf(visits: number, days: number, segs: RfmSeg[]): RfmSeg | null {
  const f = Math.min(Math.max(0, visits), Math.max(...segs.map((s) => s.fTo)));
  const r = Math.min(Math.max(0, days), Math.max(...segs.map((s) => s.rTo)));
  return segs.find((s) => f >= s.fFrom && f <= s.fTo && r >= s.rFrom && r <= s.rTo) ?? null;
}
/** Transactions that are visits (the same list the dashboard counts; a gift / coupon redeem with a purchase too). */
export const VISIT_KINDS = new Set(["stamp", "points", "spend", "cashback", "visit"]);
/** The same rule as a Prisma `where` fragment for Transaction (the short home and the weekly summary; QA 2026-12-20 SIL-04). */
export const VISIT_TX_WHERE = () => ({ OR: [{ kind: { in: [...VISIT_KINDS] } }, { kind: "redeem", purchase: { gt: 0 } }] });
const isVisitTx = (tx: TxSnap) => !tx.referral && (tx.visit ?? (VISIT_KINDS.has(tx.kind) || (tx.kind === "redeem" && (tx.purchase ?? 0) > 0)));

export function buildEvents(p: { cards: CardSnap[]; txs: TxSnap[]; customers: CustSnap[]; feedbacks: FeedbackSnap[]; now: Date; rfm?: RfmSeg[]; windowStart?: Date }): PushEvent[] {
  const out: PushEvent[] = [];
  const byId = new Map(p.cards.map((c) => [c.id, c]));
  const custById = new Map(p.customers.map((c) => [c.id, c]));
  // cards per customer, built once: the review events (feedback × cards) and the referrer fallback below used to scan
  // every card per feedback / per referred card — O(F×C) on a merchant with thousands of both
  const byCustomer = new Map<string, CardSnap[]>();
  for (const c of p.cards) {
    const list = byCustomer.get(c.customerId);
    if (list) list.push(c);
    else byCustomer.set(c.customerId, [c]);
  }
  const base = (c: CardSnap) => ({ customerId: c.customerId, customerCardId: c.id, cardId: c.cardId });
  const redeems = new Map<string, TxSnap[]>();
  for (const tx of p.txs) {
    const c = byId.get(tx.customerCardId);
    if (!c || c.status === "removed") continue;
    // «طلب تقييم» follows every counted VISIT, not only a stamp: points, cashback, a membership or pack visit, a
    // gift / coupon spend with a purchase (review 2026-12-21, COPY-3: the preset was offered for every card type)
    if (tx.kind !== "stamp" && tx.visit && !tx.referral) out.push({ ...base(c), type: "stamp", at: tx.createdAt });
    if (tx.kind === "stamp") {
      // a referral payout is not a visit: no «طلب تقييم» for it, but its stamps count toward the thresholds below
      if (!tx.referral) out.push({ ...base(c), type: "stamp", at: tx.createdAt });
      // «بلوغ عدد معيّن من الأختام»: the completing stamp wraps the counter to 0, so «prev» went negative and a threshold
      // equal to the card's count never fired (review 2026-12-19B, M9). A wrapped row completed a lap: value = the card's
      // count, prev = the counter before the row (balance − amount + count: 8 + 3 → 1 means prev 8). The rule then fires
      // once per lap, at the crossing
      const total = c.stampTotal ?? 0;
      const wrapped = total > 0 && tx.balance - tx.amount < 0;
      out.push({ ...base(c), type: "stamps", at: tx.createdAt, value: wrapped ? total : tx.balance, prev: wrapped ? Math.max(0, tx.balance - tx.amount + total) : tx.balance - tx.amount });
    }
    // points: from each earning operation, with the balance before it, so «بلوغ عدد معيّن من النقاط» fires once when the
    // threshold is crossed (review 2026-12-12: from the card snapshot it fired again on every later visit day)
    if (tx.kind === "points") out.push({ ...base(c), type: "points", at: tx.createdAt, value: tx.balance, prev: tx.balance - tx.amount });
    if (tx.kind === "redeem") (redeems.get(c.id) ?? redeems.set(c.id, []).get(c.id)!).push(tx);
  }
  // «صرف عدد معيّن من المكافآت»: the k-th most recent redeem is the (total − k)-th ever, so the threshold is crossed by
  // exactly one row (review 2026-12-19B, M10; every redeem row used to carry the current total and no «prev»)
  for (const [ccId, rows] of redeems) {
    const c = byId.get(ccId)!;
    rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    // a stamp redeem of N rewards is one row (`redeemed` = N): the row carries the total after it and the total before it
    let run = c.rewardsRedeemed;
    for (const tx of rows) {
      const n = tx.redeemed ?? 1;
      if (n <= 0) continue;
      out.push({ ...base(c), type: "rewards_used", at: tx.createdAt, value: run, prev: run - n });
      run -= n;
    }
  }
  for (const c of p.cards) {
    if (c.status === "removed") continue;
    const b = base(c);
    out.push({ ...b, type: "issue", at: c.createdAt });
    if (c.lastVisitAt) out.push({ ...b, type: "last_visit", at: c.lastVisitAt });
    if (c.installedAt) out.push({ ...b, type: "installed", at: c.installedAt });
    // «بلوغ عدد معيّن من المكافآت»: rewards earned so far (available + redeemed), crossed once (review 2026-12-19B, M10)
    // the instant must move only when the value moves (lastRewardAt on stamp cards; lastRedeemAt on points / cashback
    // cards, whose redeems are their rewards), never with the last visit
    const earned = c.rewardsAvailable + c.rewardsRedeemed;
    if (earned > 0) out.push({ ...b, type: "rewards", at: c.lastRewardAt ?? c.lastRedeemAt ?? c.createdAt, value: earned, prev: earned - 1 });
    // a pending membership's marker is not an expiry: no «انتهاء صلاحية البطاقة» an hour after the join (TIME-2)
    if (c.expiresAt && !awaitingActivation(c.type ?? "", c.expiresAt, c.createdAt, p.now.getTime())) {
      out.push({ ...b, type: "card_expiry", at: c.expiresAt });
      if (c.stamps > 0) out.push({ ...b, type: "stamps_expiring", at: c.expiresAt, value: c.stamps });
      if (c.points > 0) out.push({ ...b, type: "points_expiring", at: c.expiresAt, value: c.points });
    }
    const cu = custById.get(c.customerId);
    const bd = cu ? nextBirthday(cu.birthday, p.now) : null;
    if (bd) out.push({ ...b, type: "birthday", at: bd });
    if (c.referredById) {
      // referredById is a customer card id (new rows) or a customer id (older rows): the fallback is that customer's
      // card of the same programme (same result as the old linear `find`: first in input order)
      const ref = byId.get(c.referredById) ?? byCustomer.get(c.referredById)?.find((x) => x.cardId === c.cardId);
      if (ref) out.push({ ...base(ref), type: "referral", at: c.createdAt });
    }
  }
  for (const f of p.feedbacks) {
    for (const c of byCustomer.get(f.customerId) ?? []) if (c.status !== "removed") out.push({ ...base(c), type: "review", at: f.createdAt });
  }
  // RFM per customer (visits summed over their live cards of active programmes, close to the dashboard's segment),
  // review 2026-12-19B, H1 + L19. Two kinds of band:
  //  - entered BY a visit (rFrom = 0: مبتدئ، في نمو، أبطال): the customer's visit rows in the loaded window are walked in
  //    order with a running visit count; an event is emitted at every visit that moved the customer into a different
  //    band than the one they were in just before it (recency measured from the previous visit; visits before the window
  //    count as long ago), on the card of that visit. A daily champion emits nothing; a third visit enters «في نمو» once;
  //    an earlier transition is not erased by a later visit in the same band. Before round 33 every card had its own
  //    segment and the «entered» instant was the last visit itself, so «أنت من أبطالنا» went out after every visit.
  //  - entered by TIME passing (rFrom > 0: منتظم، يحتاج اهتمام، …): always emitted at the stable instant last visit +
  //    rFrom days (the per-day dedupe key and the lookback make it one send).
  //  - the «مبتدئ» welcome at the issue instant of the customer's first card, once, whenever their history starts inside
  //    the loaded window (the first visit, مبتدئ → مبتدئ, adds nothing, so a stamp right after joining keeps the welcome).
  // The walk trusts the rows for order and the cards' `visits` for the count: visits older than the window are only
  // assumed when the customer existed before it; a surplus inside the window (one row that added two visits) lands on
  // the last row; extra rows that are not counted visits add nothing.
  const segs = p.rfm ?? RFM_DEFAULTS;
  const windowStart = p.windowStart ?? new Date(p.now.getTime() - 60 * DAY);
  // multipass renewals: visit rows of that card before its latest renewal are not counted any more
  const resetAt = new Map<string, number>();
  for (const tx of p.txs) if (tx.reset) resetAt.set(tx.customerCardId, Math.max(resetAt.get(tx.customerCardId) ?? 0, tx.createdAt.getTime()));
  const visitsOf = new Map<string, { t: number; card: CardSnap; n: number }[]>();
  for (const tx of p.txs) {
    if (!isVisitTx(tx)) continue;
    const c = byId.get(tx.customerCardId);
    if (!c || c.status === "removed") continue;
    if (tx.createdAt.getTime() < (resetAt.get(c.id) ?? -Infinity)) continue;
    (visitsOf.get(c.customerId) ?? visitsOf.set(c.customerId, []).get(c.customerId)!).push({ t: tx.createdAt.getTime(), card: c, n: Math.max(1, Math.round(tx.visits ?? 1)) });
  }
  const welcome = segmentOf(0, 0, segs);
  for (const [customerId, list] of byCustomer) {
    const live = list.filter((c) => c.status !== "removed");
    if (!live.length) continue;
    const visits = live.reduce((n, c) => n + c.visits, 0);
    let lastVisit: Date | null = null;
    let created = live[0].createdAt;
    for (const c of live) {
      if (c.lastVisitAt && (!lastVisit || c.lastVisitAt > lastVisit)) lastVisit = c.lastVisitAt;
      if (c.createdAt < created) created = c.createdAt;
    }
    const rows = (visitsOf.get(customerId) ?? []).sort((a, b) => a.t - b.t);
    // visits the rows do not account for (older than the window, or one row that stood for more): counted before the
    // first row, so a row's attribution never moves when a newer row is added (a moving surplus re-sent transitions)
    const rowVisits = rows.reduce((n, v) => n + v.n, 0);
    const preWindow = created < windowStart ? Math.max(0, visits - rowVisits) : 0;
    const leftover = Math.max(0, visits - rowVisits);
    if (preWindow === 0 && welcome) {
      const first = live.reduce((a, c) => (c.createdAt < a.createdAt ? c : a), live[0]);
      out.push({ ...base(first), type: "rfm", at: created, segment: welcome.name });
    }
    // the visits themselves (bands with rFrom = 0); the welcome band is the issue-time event only, a return to it after
    // a long absence is not «أهلا بك» again
    let count = leftover;
    let remaining = visits - leftover;
    let prevRef: Date | null = preWindow === 0 ? created : null;
    for (const v of rows) {
      const inc = Math.min(v.n, remaining);
      if (inc <= 0) continue;
      const at = new Date(v.t);
      const before = segmentOf(count, prevRef ? daysBetween(prevRef, at) : 999, segs);
      count += inc;
      remaining -= inc;
      const after = segmentOf(count, 0, segs);
      if (after && after.rFrom === 0 && after.name !== welcome?.name && before?.name !== after.name) out.push({ ...base(v.card), type: "rfm", at, segment: after.name });
      prevRef = at;
    }
    // the band the customer sits in now because time passed (rFrom > 0)
    const last = lastVisit ?? created;
    const nowSeg = segmentOf(visits, daysBetween(last, p.now), segs);
    if (nowSeg && nowSeg.rFrom > 0) {
      const target = (lastVisit && live.find((c) => c.lastVisitAt?.getTime() === lastVisit!.getTime())) ?? rows.at(-1)?.card ?? live[0];
      out.push({ ...base(target), type: "rfm", at: new Date(last.getTime() + nowSeg.rFrom * DAY), segment: nowSeg.name });
    }
  }
  return out;
}
