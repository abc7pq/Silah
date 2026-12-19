// Push automation rules: definitions (presets + custom triggers), event builder and a pure evaluator.
// No DB / server imports — safe on client and server. Owned by the Messages area.
import { RFM_DEFAULTS, type RfmSeg } from "./rfm";

export type Unit = "hours" | "days";
export type Direction = "after" | "before";
/** Stored as AutoPushRule.config JSON. */
export type RuleConfig = { unit: Unit; amount: number; direction?: Direction; segment?: string; threshold?: number; cardIds?: string[] };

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
    key: "feedback", trigger: "feedback", title: "طلب تقييم", desc: "يُرسل بعد كل ختم ليقيّم العميل زيارته.", unit: "hours", amount: 1, direction: "after",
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
  desc: "يُرسل بعد انتقال العميل إلى هذه الشريحة.",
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
    for (const ev of events) {
      if (ev.type !== type) continue;
      if (cards && !cards.includes(ev.cardId)) continue;
      if ((rule.trigger === "rfm_change" || rule.trigger === "rfm_segment") && rule.config.segment && ev.segment !== rule.config.segment) continue;
      const th = rule.config.threshold;
      if (th !== undefined && th > 0 && (ev.value === undefined || ev.value < th || (ev.prev !== undefined && ev.prev >= th))) continue;
      const at = ev.at.getTime();
      const due = ruleDueAt(ev.at, rule.config, dir).getTime();
      if (due > t || due <= t - lookback) continue;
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
};
export type TxSnap = { customerCardId: string; kind: string; amount: number; balance: number; createdAt: Date };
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

function rfmAt(visits: number, last: Date, now: Date, segs: RfmSeg[]) {
  const days = Math.floor((now.getTime() - last.getTime()) / DAY);
  const f = Math.min(visits, Math.max(...segs.map((s) => s.fTo)));
  const r = Math.min(days, Math.max(...segs.map((s) => s.rTo)));
  const seg = segs.find((s) => f >= s.fFrom && f <= s.fTo && r >= s.rFrom && r <= s.rTo);
  // entered the segment when recency crossed its lower bound
  return seg ? { segment: seg.name, at: new Date(last.getTime() + seg.rFrom * DAY) } : null;
}

export function buildEvents(p: { cards: CardSnap[]; txs: TxSnap[]; customers: CustSnap[]; feedbacks: FeedbackSnap[]; now: Date; rfm?: RfmSeg[] }): PushEvent[] {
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
  for (const tx of p.txs) {
    const c = byId.get(tx.customerCardId);
    if (!c || c.status === "removed") continue;
    if (tx.kind === "stamp") {
      out.push({ ...base(c), type: "stamp", at: tx.createdAt });
      out.push({ ...base(c), type: "stamps", at: tx.createdAt, value: tx.balance, prev: tx.balance - tx.amount });
    }
    // points: from each earning operation, with the balance before it, so «بلوغ عدد معيّن من النقاط» fires once when the
    // threshold is crossed (review 2026-12-12: from the card snapshot it fired again on every later visit day)
    if (tx.kind === "points") out.push({ ...base(c), type: "points", at: tx.createdAt, value: tx.balance, prev: tx.balance - tx.amount });
    if (tx.kind === "redeem") out.push({ ...base(c), type: "rewards_used", at: tx.createdAt, value: c.rewardsRedeemed });
  }
  for (const c of p.cards) {
    if (c.status === "removed") continue;
    const b = base(c);
    out.push({ ...b, type: "issue", at: c.createdAt });
    if (c.lastVisitAt) out.push({ ...b, type: "last_visit", at: c.lastVisitAt });
    if (c.installedAt) out.push({ ...b, type: "installed", at: c.installedAt });
    if (c.rewardsAvailable > 0) out.push({ ...b, type: "rewards", at: c.lastRewardAt ?? c.lastVisitAt ?? c.createdAt, value: c.rewardsAvailable });
    if (c.expiresAt) {
      out.push({ ...b, type: "card_expiry", at: c.expiresAt });
      if (c.stamps > 0) out.push({ ...b, type: "stamps_expiring", at: c.expiresAt, value: c.stamps });
      if (c.points > 0) out.push({ ...b, type: "points_expiring", at: c.expiresAt, value: c.points });
    }
    const r = rfmAt(c.visits, c.lastVisitAt ?? c.createdAt, p.now, p.rfm ?? RFM_DEFAULTS);
    if (r) out.push({ ...b, type: "rfm", at: r.at, segment: r.segment });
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
  return out;
}
