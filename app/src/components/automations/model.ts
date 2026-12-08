/**
 * Automations — pure, client-safe model shared by the editor (client) and src/lib/automations.ts (server).
 * Graph JSON stored in Automation.graph: { nodes: Step[], edges: Link[] }.
 */
import { GLOSSARY_SOURCES, sourceLabel } from "@/lib/sources";

export type StepKind = "trigger" | "action";
export type Cfg = Record<string, string | number | boolean | undefined>;
export type Step = { id: string; kind: StepKind; type: string; enabled: boolean; config: Cfg; position: { x: number; y: number } };
export type Branch = "yes" | "no";
export type Link = { id: string; source: string; target: string; branch?: Branch };
export type Graph = { nodes: Step[]; edges: Link[] };

export type FieldType = "text" | "textarea" | "number" | "select" | "card" | "segment" | "time" | "date" | "condField" | "condOp" | "condValue" | "webhook";
export type Field = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: number;
  placeholders?: boolean; // supports {placeholders}
  show?: (c: Cfg) => boolean;
  url?: boolean;
};
export type Def = { type: string; kind: StepKind; label: string; desc: string; icon: string; tone: string; fields: Field[]; defaults?: Cfg };

/* ---------------- placeholders ---------------- */
export const PLACEHOLDERS = [
  { key: "customerFirstName", label: "الاسم الأول للعميل" },
  { key: "brandName", label: "اسم النشاط" },
  { key: "templateName", label: "اسم البطاقة" },
  { key: "issueCardLink", label: "رابط إصدار البطاقة" },
] as const;
export const PLACEHOLDER_KEYS: string[] = PLACEHOLDERS.map((p) => p.key);
export function unknownPlaceholders(text: string) {
  // mirrors missingPlaceholders() from src/lib/outbox.ts (which is server-only)
  return [...String(text ?? "").matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !PLACEHOLDER_KEYS.includes(k));
}

/* ---------------- triggers (20) ---------------- */
const card: Field = { key: "cardId", label: "البطاقة", type: "card", hint: "اتركها على «كل البطاقات» لتشمل أي بطاقة" };
const threshold = (label: string): Field => ({ key: "threshold", label, type: "number", required: true, min: 1 });
const daysBefore: Field = { key: "daysBefore", label: "عدد الأيام قبل الانتهاء", type: "number", required: true, min: 1 };
const T = (type: string, label: string, desc: string, icon: string, fields: Field[] = [], defaults?: Cfg): Def => ({ type, kind: "trigger", label, desc, icon, tone: "amber", fields, defaults });

export const TRIGGERS: Def[] = [
  T("customer_created", "تسجيل عميل جديد", "عند انضمام عميل جديد إلى برنامجك", "userPlus", [card]),
  T("customer_deleted", "حذف عميل", "عند حذف عميل من قاعدة العملاء", "userMinus"),
  T("birthday", "عيد ميلاد العميل اليوم", "يعمل مرة واحدة في يوم ميلاد كل عميل (بتقويم الرياض)", "cake", [{ key: "time", label: "وقت التشغيل", type: "time", required: true, hint: "بتوقيت الرياض. مواليد 29 فبراير يُحتفل بهم في 28 فبراير في السنوات غير الكبيسة. إن تأخّر الخادم يعمل خلال 3 ساعات من الموعد." }], { time: "10:00" }),
  T("card_installed", "تثبيت البطاقة", "عند إضافة العميل البطاقة إلى محفظة جواله", "wallet", [card]),
  T("card_expired", "انتهاء صلاحية البطاقة", "عند انتهاء صلاحية بطاقة العميل", "hourglass", [card]),
  T("card_deleted", "حذف البطاقة من المحفظة", "عند إزالة العميل للبطاقة من جواله", "cardX", [card]),
  T("card_issued", "إصدار بطاقة", "عند إصدار بطاقة جديدة لعميل", "cardPlus", [card]),
  T("card_scanned", "مسح البطاقة", "عند مسح البطاقة من تطبيق الماسح", "scan", [card]),
  T("coupon_redeemed", "استخدام الكوبون", "عند استخدام العميل لكوبون الخصم", "ticket", [card]),
  T("review_left", "تقييم جديد", "عند إرسال العميل تقييمًا لزيارته", "star", [
    { key: "rating", label: "التقييم", type: "select", options: [{ value: "any", label: "أي تقييم" }, { value: "low", label: "منخفض (1–3 نجوم)" }, { value: "high", label: "مرتفع (4–5 نجوم)" }] },
  ], { rating: "any" }),
  T("stamps_reached", "بلوغ عدد معيّن من الأختام", "عندما يجمع العميل عددًا محددًا من الأختام", "stamp", [card, threshold("عدد الأختام")]),
  T("points_reached", "بلوغ رصيد معيّن من النقاط", "عندما يبلغ رصيد النقاط حدًا معينًا", "coin", [card, threshold("عدد النقاط")]),
  T("rewards_reached", "تراكم المكافآت", "عندما تتراكم لدى العميل مكافآت لم تُصرف", "gift", [card, threshold("عدد المكافآت")]),
  T("used_rewards_reached", "صرف عدد معيّن من المكافآت", "عندما يصرف العميل عددًا محددًا من المكافآت", "giftCheck", [card, threshold("عدد المكافآت المصروفة")]),
  T("rfm_moved", "الانتقال إلى شريحة RFM", "عند انتقال العميل إلى شريحة سلوكية محددة", "layers", [{ key: "segment", label: "الشريحة", type: "segment", required: true }]),
  T("webhook", "طلب Webhook وارد", "يبدأ عند استقبال طلب POST على رابط خاص بهذه الأتمتة", "webhook", [{ key: "url", label: "رابط الاستقبال", type: "webhook" }]),
  T("expiring_stamps", "أختام على وشك الانتهاء", "قبل انتهاء صلاحية أختام العميل بعدد أيام", "hourglass", [card, daysBefore], { daysBefore: 7 }),
  T("expiring_bonuses", "مكافآت على وشك الانتهاء", "قبل انتهاء صلاحية المكافآت أو الرصيد بعدد أيام", "giftClock", [card, daysBefore], { daysBefore: 7 }),
  T("manual", "تشغيل يدوي", "تشغّله بنفسك لعميل محدد من زر «تشغيل»", "hand"),
  T("scheduled", "مجدول", "يعمل تلقائيًا في أوقات محددة لكل العملاء", "calendar", [
    { key: "frequency", label: "التكرار", type: "select", required: true, options: [{ value: "daily", label: "يوميًا" }, { value: "weekly", label: "أسبوعيًا" }, { value: "monthly", label: "شهريًا" }] },
    { key: "weekday", label: "اليوم", type: "select", required: true, show: (c) => c.frequency === "weekly", options: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"].map((l, i) => ({ value: String(i), label: l })) },
    { key: "dayOfMonth", label: "يوم الشهر", type: "number", required: true, min: 1, show: (c) => c.frequency === "monthly", hint: "إذا كان الشهر أقصر (مثل 31 في فبراير) يعمل في آخر يوم منه." },
    { key: "time", label: "الساعة", type: "time", required: true, hint: "بتوقيت الرياض، مرة واحدة لكل عميل في اليوم." },
  ], { frequency: "daily", time: "09:00" }),
];

/* ---------------- condition fields (ids match src/lib/segments.ts FIELDS) ---------------- */
export type CondType = "bool" | "number" | "text" | "date" | "enum";
/** `no`: how a yes/no field reads when the condition checks «لا», so the step says «البطاقة غير مثبتة في المحفظة» instead
 *  of the double negative «البطاقة مثبتة في المحفظة؟ لا» (QA 2026-12-08). */
export const COND_FIELDS: { id: string; label: string; type: CondType; no?: string; options?: { value: string; label: string }[] }[] = [
  { id: "installed", label: "البطاقة مثبتة في المحفظة", type: "bool", no: "البطاقة غير مثبتة في المحفظة" },
  { id: "installedVia", label: "طريقة التثبيت", type: "enum", options: [{ value: "apple", label: "Apple Wallet" }, { value: "google", label: "Google Wallet" }, { value: "pwa", label: "تطبيق ويب" }, { value: "", label: "غير مثبتة" }] },
  { id: "cardStatus", label: "حالة البطاقة", type: "enum", options: [{ value: "active", label: "نشطة" }, { value: "expired", label: "منتهية" }, { value: "removed", label: "محذوفة" }] },
  { id: "stamps", label: "رصيد الأختام", type: "number" },
  { id: "points", label: "رصيد النقاط", type: "number" },
  { id: "balance", label: "رصيد البطاقة (ر.س)", type: "number" },
  { id: "rewardsAvailable", label: "المكافآت المتاحة", type: "number" },
  { id: "rewardsRedeemed", label: "المكافآت المصروفة", type: "number" },
  { id: "visits", label: "عدد الزيارات", type: "number" },
  { id: "totalSpend", label: "مبلغ المشتريات", type: "number" },
  { id: "lastVisitAt", label: "آخر زيارة", type: "date" },
  { id: "expiresAt", label: "تاريخ انتهاء البطاقة", type: "date" },
  { id: "rfm", label: "شريحة RFM", type: "text" },
  { id: "rating", label: "متوسط التقييم", type: "number" },
  { id: "marketing", label: "موافقة على الرسائل التسويقية", type: "bool", no: "لم يوافق على الرسائل التسويقية" },
  { id: "gender", label: "الجنس", type: "enum", options: [{ value: "m", label: "ذكر" }, { value: "f", label: "أنثى" }] },
  { id: "email", label: "البريد الإلكتروني", type: "text" },
  { id: "phone", label: "رقم الجوال", type: "text" },
  // the raw UTM source is stored and compared; the picker and summaries show the glossary label («جوجل»)
  { id: "utmSource", label: "المصدر", type: "text", options: GLOSSARY_SOURCES.map((v) => ({ value: v, label: sourceLabel(v) })) },
];
export const OP_LABEL: Record<string, string> = {
  eq: "يساوي", neq: "لا يساوي", gt: "أكبر من", gte: "أكبر من أو يساوي", lt: "أقل من", lte: "أقل من أو يساوي",
  contains: "يحتوي على", empty: "فارغ", notEmpty: "غير فارغ", inLastDays: "خلال آخر (أيام)", before: "قبل تاريخ", after: "بعد تاريخ",
};
export const OPS_BY_TYPE: Record<CondType, string[]> = {
  bool: ["eq"],
  number: ["eq", "neq", "gt", "gte", "lt", "lte"],
  text: ["eq", "neq", "contains", "empty", "notEmpty"],
  enum: ["eq", "neq"],
  date: ["inLastDays", "before", "after", "empty", "notEmpty"],
};
export const condField = (id: unknown) => COND_FIELDS.find((f) => f.id === id);
export const opNeedsValue = (op: unknown) => op !== "empty" && op !== "notEmpty";

/* ---------------- actions (10) ---------------- */
const A = (type: string, label: string, desc: string, icon: string, tone: string, fields: Field[], defaults?: Cfg): Def => ({ type, kind: "action", label, desc, icon, tone, fields, defaults });
export const WAIT_UNITS = [{ value: "minutes", label: "دقائق" }, { value: "hours", label: "ساعات" }, { value: "days", label: "أيام" }];

export const ACTIONS: Def[] = [
  A("wait", "انتظار", "إيقاف المسار مدة محددة قبل الخطوة التالية", "clock", "slate", [
    { key: "amount", label: "المدة", type: "number", required: true, min: 1 },
    { key: "unit", label: "الوحدة", type: "select", required: true, options: WAIT_UNITS },
  ], { amount: 1, unit: "days" }),
  A("condition", "شرط", "تفرّع المسار إلى «نعم» و«لا» حسب بيانات العميل", "branch", "violet", [
    { key: "field", label: "الحقل", type: "condField", required: true },
    { key: "op", label: "المقارنة", type: "condOp", required: true },
    { key: "value", label: "القيمة", type: "condValue", required: true, show: (c) => opNeedsValue(c.op) },
  ], { field: "installed", op: "eq", value: "true" }),
  A("email", "إرسال بريد", "رسالة بريد إلكتروني للعميل", "mail", "sky", [
    { key: "fromName", label: "اسم المرسل", type: "text" },
    { key: "subject", label: "العنوان", type: "text", required: true, placeholders: true },
    { key: "body", label: "نص الرسالة", type: "textarea", required: true, placeholders: true },
  ]),
  A("sms", "إرسال SMS", "رسالة نصية قصيرة إلى جوال العميل", "sms", "sky", [
    { key: "body", label: "نص الرسالة", type: "textarea", required: true, placeholders: true, hint: "يفضّل ألا تتجاوز 160 حرفًا" },
  ]),
  A("push", "إرسال إشعار", "إشعار على بطاقة المحفظة في جوال العميل", "bell", "sky", [
    { key: "title", label: "العنوان", type: "text", placeholders: true },
    { key: "body", label: "نص الإشعار", type: "textarea", required: true, placeholders: true },
  ]),
  A("accrue", "إضافة رصيد", "إضافة أختام أو نقاط أو رصيد إلى بطاقة العميل", "plusCircle", "emerald", [
    { key: "target", label: "نوع الرصيد", type: "select", required: true, options: [{ value: "auto", label: "حسب نوع البطاقة" }, { value: "stamps", label: "أختام" }, { value: "points", label: "نقاط" }, { value: "balance", label: "رصيد (ر.س)" }] },
    { key: "amount", label: "الكمية", type: "number", required: true, min: 1 },
    { key: "comment", label: "ملاحظة تظهر في السجل", type: "text" },
  ], { target: "auto", amount: 1 }),
  A("redeem", "صرف أو خصم", "صرف مكافأة أو خصم رصيد من بطاقة العميل", "minusCircle", "emerald", [
    { key: "what", label: "ما الذي يُصرف أو يُخصم", type: "select", required: true, options: [{ value: "reward", label: "مكافأة متاحة" }, { value: "stamps", label: "أختام" }, { value: "points", label: "نقاط" }, { value: "balance", label: "رصيد (ر.س)" }] },
    { key: "amount", label: "الكمية", type: "number", required: true, min: 1, show: (c) => c.what !== "reward" },
  ], { what: "reward" }),
  A("http", "طلب HTTP", "استدعاء رابط خارجي (يُسجَّل في سجل الإرسال)", "globe", "slate", [
    { key: "method", label: "الطريقة", type: "select", required: true, options: ["POST", "GET", "PUT", "PATCH", "DELETE"].map((v) => ({ value: v, label: v })) },
    { key: "url", label: "الرابط", type: "text", required: true, url: true, placeholders: true },
    { key: "body", label: "محتوى الطلب (JSON)", type: "textarea", placeholders: true, show: (c) => c.method !== "GET" },
  ], { method: "POST" }),
  A("meta", "تحويل Meta", "إرسال حدث تحويل إلى Meta Pixel / Conversions API", "target", "slate", [
    { key: "pixelId", label: "معرّف البكسل", type: "text", required: true },
    { key: "event", label: "الحدث", type: "select", required: true, options: [
      { value: "Lead", label: "عميل محتمل (Lead)" }, { value: "CompleteRegistration", label: "إكمال التسجيل" },
      { value: "Purchase", label: "شراء (Purchase)" }, { value: "Subscribe", label: "اشتراك" }, { value: "AddToWallet", label: "إضافة للمحفظة (مخصص)" },
    ] },
    { key: "value", label: "القيمة (ر.س)", type: "number" },
  ], { event: "CompleteRegistration" }),
  A("expiry", "تغيير انتهاء البطاقة", "تمديد صلاحية البطاقة أو تحديد تاريخ جديد", "calendarClock", "emerald", [
    { key: "mode", label: "الإجراء", type: "select", required: true, options: [{ value: "extend", label: "تمديد بعدد أيام" }, { value: "set", label: "تحديد تاريخ" }, { value: "clear", label: "بدون انتهاء" }] },
    { key: "days", label: "عدد الأيام", type: "number", required: true, min: 1, show: (c) => c.mode === "extend" },
    { key: "date", label: "التاريخ الجديد", type: "date", required: true, show: (c) => c.mode === "set" },
  ], { mode: "extend", days: 30 }),
];

export const ALL_DEFS = [...TRIGGERS, ...ACTIONS];
export const defOf = (s: Pick<Step, "kind" | "type">) => (s.kind === "trigger" ? TRIGGERS : ACTIONS).find((d) => d.type === s.type);

/* ---------------- summaries ---------------- */
export type SummaryCtx = { cards?: { id: string; name: string }[] };
const unitLabel = (u: unknown, n: number) =>
  u === "minutes" ? (n === 1 ? "دقيقة" : n === 2 ? "دقيقتين" : n <= 10 ? "دقائق" : "دقيقة") :
  u === "hours" ? (n === 1 ? "ساعة" : n === 2 ? "ساعتين" : n <= 10 ? "ساعات" : "ساعة") :
  n === 1 ? "يوم" : n === 2 ? "يومين" : n <= 10 ? "أيام" : "يومًا";
/** Arabic counted noun: 1 → one, 2 → two, 3–10 → «n few», 11+ → «n many». */
const countNoun = (n: number, [one, two, few, many]: [string, string, string, string]) =>
  n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;
const STAMPS: [string, string, string, string] = ["ختم واحد", "ختمين", "أختام", "ختمًا"];
const POINTS: [string, string, string, string] = ["نقطة واحدة", "نقطتين", "نقاط", "نقطة"];
export function waitLabel(amount: unknown, unit: unknown) {
  const n = Number(amount) || 0;
  if (n === 1 || n === 2) return unitLabel(unit, n);
  return `${n} ${unitLabel(unit, n)}`;
}
const TOKEN: Record<string, string> = { customerFirstName: "‹الاسم›", brandName: "‹النشاط›", templateName: "‹البطاقة›", issueCardLink: "‹الرابط›" };
/** One-line preview: placeholders shown as short Arabic tokens. */
const clip = (s: string, n = 46) => {
  const t = s.replace(/«\{(\w+)\}»/g, "{$1}").replace(/\{(\w+)\}/g, (m, k: string) => TOKEN[k] ?? m).replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

export function condText(c: Cfg) {
  const f = condField(c.field);
  if (!f) return "";
  const op = String(c.op ?? "");
  if (f.type === "bool") return c.value === "false" ? (f.no ?? `${f.label}: لا`) : f.label;
  if (!opNeedsValue(op)) return `${f.label} ${OP_LABEL[op] ?? ""}`;
  const v = f.options?.find((o) => o.value === c.value)?.label ?? (f.id === "utmSource" ? sourceLabel(String(c.value ?? "")) : String(c.value ?? ""));
  return `${f.label} ${OP_LABEL[op] ?? ""} ${v}`;
}

export function summarize(s: Step, ctx: SummaryCtx = {}): string {
  const c = s.config;
  const cardName = c.cardId ? ctx.cards?.find((x) => x.id === c.cardId)?.name ?? "بطاقة محددة" : "كل البطاقات";
  if (s.kind === "trigger") {
    switch (s.type) {
      case "birthday": return c.time ? `يوميًا الساعة ${c.time}` : "حدد وقت التشغيل";
      case "review_left": return c.rating === "low" ? "تقييم منخفض (1–3)" : c.rating === "high" ? "تقييم مرتفع (4–5)" : "أي تقييم";
      case "stamps_reached": case "points_reached": case "rewards_reached": case "used_rewards_reached":
        return Number(c.threshold) > 0 ? `عند ${c.threshold} · ${cardName}` : "حدد العدد";
      case "rfm_moved": return c.segment ? `إلى شريحة «${c.segment}»` : "اختر الشريحة";
      case "webhook": return "عند استقبال طلب POST";
      case "expiring_stamps": case "expiring_bonuses": return Number(c.daysBefore) > 0 ? `قبل ${waitLabel(c.daysBefore, "days")} من الانتهاء · ${cardName}` : "حدد عدد الأيام";
      case "manual": return "من زر التشغيل";
      case "scheduled": {
        const t = c.time ? ` الساعة ${c.time}` : "";
        if (c.frequency === "weekly") return `أسبوعيًا${c.weekday !== undefined && c.weekday !== "" ? " يوم " + (["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][Number(c.weekday)] ?? "") : ""}${t}`;
        if (c.frequency === "monthly") return `شهريًا${c.dayOfMonth ? " يوم " + c.dayOfMonth : ""}${t}`;
        return c.frequency === "daily" ? `يوميًا${t}` : "حدد الجدول";
      }
      case "customer_deleted": return "أي عميل";
      default: return cardName;
    }
  }
  switch (s.type) {
    case "wait": return Number(c.amount) > 0 ? `انتظر ${waitLabel(c.amount, c.unit)}` : "حدد المدة";
    case "condition": return condText(c) || "حدد الشرط";
    case "email": return c.subject ? clip(String(c.subject)) : "اكتب عنوان الرسالة";
    case "sms": case "push": return c.body ? clip(String(c.body)) : "اكتب نص الرسالة";
    case "accrue": {
      const n = Number(c.amount);
      const t = c.target === "stamps" ? countNoun(n, STAMPS) : c.target === "points" ? countNoun(n, POINTS) : c.target === "balance" ? `${n} ر.س` : `${n} (حسب نوع البطاقة)`;
      return n > 0 ? `إضافة ${t}` : "حدد الكمية";
    }
    case "redeem": return c.what === "reward" ? "صرف مكافأة واحدة" : Number(c.amount) > 0 ? `خصم ${c.what === "stamps" ? countNoun(Number(c.amount), STAMPS) : c.what === "points" ? countNoun(Number(c.amount), POINTS) : `${c.amount} ر.س`}` : "حدد الكمية";
    case "http": return c.url ? clip(`${c.method ?? "POST"} ${c.url}`) : "أدخل الرابط";
    case "meta": return c.pixelId ? `${c.event ?? ""} · ${c.pixelId}` : "أدخل معرّف البكسل";
    case "expiry": return c.mode === "clear" ? "إلغاء تاريخ الانتهاء" : c.mode === "set" ? (c.date ? `حتى ${c.date}` : "حدد التاريخ") : Number(c.days) > 0 ? `تمديد ${waitLabel(c.days, "days")}` : "حدد عدد الأيام";
  }
  return "";
}

/* ---------------- validation ---------------- */
export type Validation = { ok: boolean; status: "needs_config" | "active"; triggers: number; issues: Record<string, string[]>; global: string[] };
const isEmpty = (v: unknown) => v === undefined || v === null || String(v).trim() === "";

export function stepIssues(s: Step): string[] {
  const def = defOf(s);
  if (!def) return ["نوع خطوة غير معروف"];
  const out: string[] = [];
  for (const f of def.fields) {
    if (f.show && !f.show(s.config)) continue;
    const v = s.config[f.key];
    if (f.required && isEmpty(v)) { out.push(`«${f.label}» مطلوب`); continue; }
    if (f.type === "number" && !isEmpty(v) && (isNaN(Number(v)) || (f.min !== undefined && Number(v) < f.min))) out.push(`«${f.label}» يجب أن يكون ${f.min ?? 0} أو أكثر`);
    if (f.url && !isEmpty(v) && !/^https?:\/\/\S+$/i.test(String(v))) out.push("الرابط يجب أن يبدأ بـ http:// أو https://");
    if (f.placeholders && !isEmpty(v)) {
      const bad = unknownPlaceholders(String(v));
      if (bad.length) out.push(`متغيرات غير معروفة في «${f.label}»: ${bad.map((b) => `{${b}}`).join("، ")}`);
    }
  }
  if (s.type === "condition" && !isEmpty(s.config.field) && !condField(s.config.field)) out.push("حقل الشرط غير معروف");
  return out;
}

export function validateGraph(g: Graph): Validation {
  const issues: Record<string, string[]> = {};
  const global: string[] = [];
  const triggers = g.nodes.filter((n) => n.kind === "trigger");
  const actions = g.nodes.filter((n) => n.kind === "action");
  if (!triggers.length) global.push("أضف محفزًا واحدًا على الأقل");
  if (!actions.length) global.push("أضف خطوة واحدة على الأقل بعد المحفز");
  for (const n of g.nodes) {
    const list = stepIssues(n);
    if (n.kind === "trigger" && actions.length && !g.edges.some((e) => e.source === n.id)) list.push("اربط المحفز بالخطوة الأولى");
    if (n.kind === "action" && !g.edges.some((e) => e.target === n.id)) list.push("الخطوة غير مرتبطة بالمسار");
    if (list.length) issues[n.id] = list;
  }
  const blocking = g.nodes.some((n) => n.enabled && issues[n.id]?.length);
  const ok = !global.length && !blocking;
  return { ok, status: ok ? "active" : "needs_config", triggers: triggers.length, issues, global };
}

/* ---------------- graph helpers ---------------- */
export const EMPTY_GRAPH: Graph = { nodes: [], edges: [] };
/** Largest graph that is stored / run: the editor never gets near it; a hand-made import or API body is cut here. */
export const MAX_NODES = 200;
export const MAX_EDGES = 400;
const MAX_CFG_TEXT = 2000;

/** A step's config holds strings, numbers and booleans only, every string bounded; nested objects / arrays are dropped. */
function cleanConfig(raw: unknown): Cfg {
  const out: Cfg = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 50)) {
    const key = k.slice(0, 60);
    if (typeof v === "string") out[key] = v.slice(0, MAX_CFG_TEXT);
    else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
    else if (typeof v === "boolean") out[key] = v;
  }
  return out;
}

export function parseGraph(raw: unknown): Graph {
  try {
    const g = (typeof raw === "string" ? JSON.parse(raw || "{}") : raw) as Partial<Graph> | null;
    const nodes = Array.isArray(g?.nodes) ? g!.nodes.filter((n) => n && typeof n.id === "string" && (n.kind === "trigger" || n.kind === "action")).slice(0, MAX_NODES) : [];
    const ids = new Set(nodes.map((n) => n.id));
    const edges = Array.isArray(g?.edges) ? g!.edges.filter((e) => e && typeof e.source === "string" && typeof e.target === "string" && ids.has(e.source) && ids.has(e.target)).slice(0, MAX_EDGES) : [];
    return {
      nodes: nodes.map((n) => ({ id: n.id.slice(0, 120), kind: n.kind, type: String(n.type).slice(0, 60), enabled: n.enabled !== false, config: cleanConfig(n.config), position: { x: Number(n.position?.x) || 0, y: Number(n.position?.y) || 0 } })),
      edges: edges.map((e) => ({ id: (typeof e.id === "string" && e.id.slice(0, 160)) || `e_${e.source}_${e.target}_${e.branch ?? ""}`, source: e.source, target: e.target, ...(e.branch === "yes" || e.branch === "no" ? { branch: e.branch } : {}) })),
    };
  } catch {
    return { nodes: [], edges: [] };
  }
}

export const newId = (p = "n") => `${p}_${Math.random().toString(36).slice(2, 9)}`;
export function makeStep(kind: StepKind, type: string, position = { x: 0, y: 0 }, id = newId(kind === "trigger" ? "t" : "a")): Step {
  const def = (kind === "trigger" ? TRIGGERS : ACTIONS).find((d) => d.type === type);
  return { id, kind, type, enabled: true, config: { ...(def?.defaults ?? {}) }, position };
}

export const COL_W = 320;
export const ROW_H = 170;

/** Simple tidy-tree layout: triggers on top, flow top → bottom, "no" branches to the right. */
export function autoLayout(g: Graph): Graph {
  const out = (id: string) => g.edges.filter((e) => e.source === id);
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const pos = new Map<string, { x: number; y: number }>();
  const widthMemo = new Map<string, number>();
  const width = (id: string, seen = new Set<string>()): number => {
    if (widthMemo.has(id)) return widthMemo.get(id)!;
    if (seen.has(id)) return 1;
    seen.add(id);
    const kids = out(id);
    const w = kids.length ? Math.max(1, kids.reduce((s, e) => s + width(e.target, seen), 0)) : 1;
    widthMemo.set(id, w);
    return w;
  };
  const place = (id: string, col: number, depth: number) => {
    if (pos.has(id)) return;
    pos.set(id, { x: col * COL_W, y: depth * ROW_H });
    const kids = out(id).sort((a, b) => (a.branch === "no" ? 1 : 0) - (b.branch === "no" ? 1 : 0));
    let c = col;
    for (const e of kids) {
      place(e.target, c, depth + 1);
      c += width(e.target);
    }
  };
  const triggers = g.nodes.filter((n) => n.kind === "trigger");
  const roots = [...new Set(triggers.flatMap((t) => out(t.id).map((e) => e.target)))];
  let col = 0;
  for (const r of roots) { place(r, col, 1); col += width(r); }
  triggers.forEach((t, i) => pos.set(t.id, { x: (i - (triggers.length - 1) / 2) * COL_W, y: 0 }));
  // orphans
  let oy = 1;
  for (const n of g.nodes) if (!pos.has(n.id) && byId.has(n.id)) pos.set(n.id, { x: (col + 1) * COL_W, y: oy++ * ROW_H });
  return { nodes: g.nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position })), edges: g.edges };
}

/* ---------------- default Card Delivery flow ---------------- */
export function defaultDeliveryGraph(brandName = ""): Graph {
  const nodes: Step[] = [];
  const edges: Link[] = [];
  let k = 0;
  const add = (kind: StepKind, type: string, config: Cfg = {}, from?: string, branch?: Branch) => {
    const s = makeStep(kind, type, { x: 0, y: 0 }, `${kind === "trigger" ? "t" : "a"}${++k}`);
    s.config = { ...s.config, ...config };
    nodes.push(s);
    if (from) edges.push({ id: `e${k}`, source: from, target: s.id, ...(branch ? { branch } : {}) });
    return s.id;
  };
  const notInstalled = { field: "installed", op: "eq", value: "false" };
  const from = brandName ? { fromName: brandName } : {};

  const t = add("trigger", "card_issued");
  let id = add("action", "wait", { amount: 5, unit: "minutes" }, t);
  id = add("action", "condition", notInstalled, id);
  id = add("action", "email", {
    ...from,
    subject: "{customerFirstName}، بطاقتك من {brandName} جاهزة",
    body:
      "أهلا {customerFirstName}،\n\nسعدنا جدًا بانضمامك إلى عائلة {brandName}! بطاقتك «{templateName}» أصبحت جاهزة، وكل ما تحتاجه خطوة واحدة: أضفها إلى محفظة جوالك لتبدأ بجمع مكافآتك من زيارتك القادمة.\n\nأضف بطاقتك من هنا:\n{issueCardLink}\n\nننتظرك قريبًا،\nفريق {brandName}",
  }, id, "yes");
  id = add("action", "sms", { body: "{customerFirstName}، بطاقتك «{templateName}» من {brandName} جاهزة. أضفها لمحفظتك وابدأ بجمع المكافآت: {issueCardLink}" }, id);
  id = add("action", "wait", { amount: 1, unit: "days" }, id);
  id = add("action", "condition", notInstalled, id);
  id = add("action", "sms", { body: "تذكير لطيف يا {customerFirstName}: مكافآتك في {brandName} تبدأ بمجرد إضافة البطاقة لمحفظتك. ثوان فقط: {issueCardLink}" }, id, "yes");
  id = add("action", "wait", { amount: 2, unit: "days" }, id);
  id = add("action", "condition", notInstalled, id);
  id = add("action", "email", {
    ...from,
    subject: "لا تفوّت مكافأتك الأولى في {brandName}",
    body:
      "مرحبًا {customerFirstName}،\n\nلاحظنا أن بطاقة «{templateName}» لم تُضف إلى محفظتك بعد. بمجرد إضافتها ستُحتسب كل زيارة تلقائيًا، وستصلك عروضنا الخاصة أولا بأول دون الحاجة لأي تطبيق إضافي.\n\nأضفها الآن بلمسة واحدة:\n{issueCardLink}\n\nمع خالص التقدير،\n{brandName}",
  }, id, "yes");
  id = add("action", "wait", { amount: 3, unit: "days" }, id);
  id = add("action", "condition", notInstalled, id);
  id = add("action", "sms", { body: "{customerFirstName}، ما زالت بطاقتك في {brandName} بانتظارك 🎁 أضفها الآن لتحصل على مكافآت زياراتك: {issueCardLink}" }, id, "yes");
  id = add("action", "wait", { amount: 3, unit: "days" }, id);
  id = add("action", "condition", notInstalled, id);
  add("action", "email", {
    ...from,
    subject: "رسالة أخيرة بخصوص بطاقتك في {brandName}",
    body:
      "أهلا {customerFirstName}،\n\nهذه آخر رسالة تذكير منا، فنحن لا نحب الإزعاج 🙂 بطاقة «{templateName}» ما زالت محفوظة باسمك، ومكافآتك تنتظر أول ختم.\n\nإن رغبت بإضافتها في أي وقت فهذا رابطك:\n{issueCardLink}\n\nشكرًا لاختيارك {brandName}، ونسعد دائمًا بخدمتك.",
  }, id, "yes");
  return autoLayout({ nodes, edges });
}

/* ---------------- more examples (used by the seed) ---------------- */
export function birthdayGiftGraph(): Graph {
  const nodes: Step[] = [];
  const edges: Link[] = [];
  const add = (s: Step, from?: string) => { nodes.push(s); if (from) edges.push({ id: `e_${from}_${s.id}`, source: from, target: s.id }); return s.id; };
  const t = add({ ...makeStep("trigger", "birthday", undefined, "t1"), config: { time: "10:00" } });
  const a = add({ ...makeStep("action", "accrue", undefined, "a1"), config: { target: "auto", amount: 2, comment: "هدية عيد الميلاد" } }, t);
  const p = add({ ...makeStep("action", "push", undefined, "a2"), config: { title: "كل عام وأنت بخير 🎂", body: "{customerFirstName}، أضفنا لبطاقتك هدية عيد ميلادك من {brandName}. ننتظرك لنحتفل معك!" } }, a);
  add({ ...makeStep("action", "email", undefined, "a3"), config: { subject: "عيد ميلاد سعيد يا {customerFirstName} 🎉", body: "كل عام وأنت بخير يا {customerFirstName}!\n\nبمناسبة يومك المميز أضفنا هدية إلى بطاقة «{templateName}». تفضّل بزيارتنا هذا الأسبوع واستمتع بها.\n\nبطاقتك: {issueCardLink}\n\nمع أطيب الأمنيات،\n{brandName}" } }, p);
  return autoLayout({ nodes, edges });
}

export function winBackGraph(): Graph {
  const nodes: Step[] = [];
  const edges: Link[] = [];
  const add = (s: Step, from?: string, branch?: Branch) => { nodes.push(s); if (from) edges.push({ id: `e_${from}_${s.id}`, source: from, target: s.id, ...(branch ? { branch } : {}) }); return s.id; };
  const t = add({ ...makeStep("trigger", "scheduled", undefined, "t1"), config: { frequency: "daily", time: "11:00" } });
  const c = add({ ...makeStep("action", "condition", undefined, "a1"), config: { field: "lastVisitAt", op: "inLastDays", value: "30" } }, t);
  const p = add({ ...makeStep("action", "push", undefined, "a2"), config: { title: "اشتقنا لك!", body: "{customerFirstName}، مضى شهر على آخر زيارة لك في {brandName}. أضفنا ختمًا هدية لبطاقتك، ننتظرك!" } }, c, "no");
  const g = add({ ...makeStep("action", "accrue", undefined, "a3"), config: { target: "auto", amount: 1, comment: "هدية العودة" } }, p);
  add({ ...makeStep("action", "sms", undefined, "a4"), config: { body: "{customerFirstName}، اشتقنا لك في {brandName}! ختم هدية بانتظارك على بطاقتك: {issueCardLink}" } }, g);
  return autoLayout({ nodes, edges });
}

/** Export format used by "مشاركة" (copy JSON) and import in the create modal. */
export const EXPORT_KIND = "silah.automation";
export function exportJson(name: string, g: Graph) {
  return JSON.stringify({ kind: EXPORT_KIND, version: 1, name, graph: g }, null, 2);
}
export function parseImport(text: string): { name: string; graph: Graph } | null {
  try {
    const j = JSON.parse(text);
    if (!j || typeof j !== "object") return null;
    const graph = parseGraph(j.graph ?? j);
    if (!graph.nodes.length) return null;
    return { name: String(j.name ?? "").slice(0, 80), graph };
  } catch {
    return null;
  }
}
