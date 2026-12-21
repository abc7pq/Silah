// Pure card model: defaults, pass view-model, validation and scan rules. Safe to import on client and server.
import type { CardType } from "@/config/cardTypes";
import { cardTypeInfo } from "@/config/cardTypes";
import { arCount } from "@/components/dashboard/plural";
import { latinDigits } from "@/lib/digits";

export type Design = {
  bg: string;
  text: string;
  stampBg: string;
  outline: string;
  stampOn: string;
  stampOff: string;
  stripBg: string;
  stampCount: number; // 1..30
  stampIconOn: string; // icon-library name or data URL (PNG upload)
  stampIconOff: string;
  logo: string; // data URL or "" (480×150)
  pushIcon: string; // card icon 512×512 (used in notifications)
  stripImage: string; // /samples/x.svg, data URL or "" (1125×432)
  /** Offer sentence written over the strip image ("كل 1 ر.س = 1 نقطة"); "" = the type's default sentence (see offerText()). */
  offerText: string;
  labelLeft: string;
  labelRight: string;
  showLogoOnForm: boolean;
  showBgOnForm: boolean;
};

export type RewardTier = {
  name: string;
  kind: "amount" | "percent" | "custom"; // amount OFF (SAR) / % OFF / custom reward
  value: number;
};

export type UtmLink = {
  source: string;
  welcomeStamps: number; // stamps on issue for customers coming through this link (-1 = card default)
  expiryDays: number; // card expiry override in days after issue (0 = card default)
};

export type Settings = {
  barcode: "qr" | "pdf417" | "none" | "code128"; // code128 kept for old rows (rendered like pdf417)
  earnMode: "visit" | "amount" | "manual";
  amountPerStamp: number; // spend mode: every [amountPerStamp] SAR ...
  stampsPerAmount: number; // ... gives [stampsPerAmount] stamps
  stampsPerVisit: number; // visit mode: 1 visit = N stamps
  oncePerDay: boolean;
  rewardName: string; // mirrors rewardTiers[0].name (read by the scanner)
  rewardValue: number;
  rewardTiers: RewardTier[];
  happyHours: { enabled: boolean; from: string; to: string; multiplier: number; days: number[] }; // days: 0=Sun..6=Sat
  expiry: { mode: "unlimited" | "date" | "days"; date: string; days: number };
  stampLifeDays: number; // 0 = unlimited; >0 = each stamp expires N days after it was earned (see stampLife())
  locationIds: string[];
  language: "ar" | "en";
  dateFormat: string; // DD/MM/YYYY | MM/DD/YYYY | YYYY-MM-DD | DD.MM.YYYY
  thousandsSep: "," | "." | " " | "" | "٬"; // "٬" = Arabic thousands separator (U+066C)
  decimalSep: "." | "," | "٫"; // "٫" = Arabic decimal separator (U+066B)
  countryCode: string;
  requirePurchase: boolean;
  requireComment: boolean;
  privacyPolicy: boolean;
  privacyText: string;
  privacyFullText: string;
  /** ignored since 2026-12-20: the offers are part of the join consent; kept so stored configs still parse */
  marketingConsent: boolean;
  utmLinks: UtmLink[];
  googleWalletBtn: boolean;
  pwaBtn: boolean;
  maxCards: number; // issue limit, 0 = unlimited
  installViaLink: boolean; // customers can install from a link shared by another customer
  maxPerDay: number; // daily stamp accrual limit, 0 = unlimited
  welcomeStamps: number; // stamps on issue
  /** unused since round 17 (never granted; the builder field was removed); kept so stored cards still parse */
  birthdayStamps: number;
  analyticsScript: string;
  analytics: { ga: string; metaPixel: string; gtm: string; tiktok: string };
  // type specific
  pointsPerSar: number;
  rewards: { name: string; cost: number }[];
  cashbackPercent: number;
  discountTiers: { spend: number; percent: number }[];
  membershipDays: number;
  membershipTier: string;
  giftBalance: number;
  giftFrom: string; // gift cards: who gives it ("من")
  giftMessage: string; // gift cards: the dedication shown on the strip
  /** gift / membership: a card joined from the public link starts with the gift balance / an active membership.
   *  Off (default): it starts at 0 / not activated until staff tops it up or renews it (self-join has no verification). */
  selfJoinValue: boolean;
  hijriDates: boolean; // show the Umm al-Qura date beside the Gregorian one on the customer's card
  visitsTotal: number;
  couponValue: string;
};

export type Info = {
  description: string;
  howToEarn: string;
  companyName: string;
  rewardDetails: string;
  msgStamp: string; // must contain {#} (remaining to reward)
  msgReward: string;
  multiRewards: string; // "3,5,7"
  autoRedeem: boolean;
  referral: { enabled: boolean; referrer: number; newcomer: number; trigger: "first_visit" | "issue" };
  links: { kind: "url" | "phone" | "email" | "address"; value: string; label: string }[];
  buttonsUnderCard: boolean;
  reviewLink: string;
  feedbackLinks: { kind: "google" | "maps" | "other"; url: string }[];
  redirectUrl: string; // unused since round 16 (kept so stored cards still parse)
  termsEnabled: boolean;
  terms: string; // one term per line, rendered auto-numbered
  termsUrl: string;
  issuer: { name: string; email: string; phone: string };
};

export type FormFieldType = "text" | "phone" | "email" | "date" | "url" | "number" | "photo";

export type FormField = {
  key: string;
  label: string;
  /** Input type. First/last name use "text" with key name/lastName; date of birth is "date" with key "birthday". */
  type: FormFieldType;
  required: boolean;
  unique: boolean;
  locked?: boolean; // phone is always required + unique
};

export type CardConfig = {
  name: string;
  type: CardType;
  design: Design;
  settings: Settings;
  info: Info;
  formFields: FormField[];
};

export const DEFAULT_DESIGN: Design = {
  bg: "#0E3B43",
  text: "#FFFFFF",
  stampBg: "#12434B",
  outline: "#FFFFFF",
  stampOn: "#D9A441",
  stampOff: "#3E6B70",
  stripBg: "#1F7A74",
  stampCount: 10,
  stampIconOn: "star",
  stampIconOff: "star",
  logo: "",
  pushIcon: "",
  stripImage: "",
  offerText: "",
  labelLeft: "متبقي للمكافأة",
  labelRight: "مكافآت جاهزة",
  showLogoOnForm: true,
  showBgOnForm: true,
};

export const DEFAULT_PRIVACY_TEXT = "أوافق على معالجة بياناتي لإصدار البطاقة وفق سياسة الخصوصية.";
export const DEFAULT_PRIVACY_FULL =
  "نجمع اسمك ورقم جوالك وبيانات استخدام البطاقة فقط لإدارة برنامج الولاء وإرسال إشعارات البطاقة. لا نبيع بياناتك لأي طرف ثالث، ويمكنك طلب حذفها في أي وقت بالتواصل معنا.";

export const DEFAULT_SETTINGS: Settings = {
  barcode: "qr",
  earnMode: "visit",
  amountPerStamp: 20,
  stampsPerAmount: 1,
  stampsPerVisit: 1,
  oncePerDay: false,
  rewardName: "مكافأة مجانية",
  rewardValue: 0,
  rewardTiers: [{ name: "مكافأة مجانية", kind: "custom", value: 0 }],
  happyHours: { enabled: false, from: "15:00", to: "17:00", multiplier: 2, days: [0, 1, 2, 3, 4, 5, 6] },
  expiry: { mode: "unlimited", date: "", days: 365 },
  stampLifeDays: 0,
  locationIds: [],
  language: "ar",
  dateFormat: "DD/MM/YYYY",
  thousandsSep: ",",
  decimalSep: ".",
  countryCode: "+966",
  requirePurchase: false,
  requireComment: false,
  privacyPolicy: true,
  privacyText: DEFAULT_PRIVACY_TEXT,
  privacyFullText: DEFAULT_PRIVACY_FULL,
  marketingConsent: true,
  utmLinks: [{ source: "instagram", welcomeStamps: -1, expiryDays: 0 }],
  googleWalletBtn: true,
  pwaBtn: true,
  maxCards: 0,
  installViaLink: true,
  maxPerDay: 0,
  welcomeStamps: 0,
  birthdayStamps: 1,
  analyticsScript: "",
  analytics: { ga: "", metaPixel: "", gtm: "", tiktok: "" },
  pointsPerSar: 1,
  rewards: [
    { name: "مشروب مجاني", cost: 100 },
    { name: "وجبة مجانية", cost: 300 },
  ],
  cashbackPercent: 5,
  discountTiers: [
    { spend: 0, percent: 5 },
    { spend: 1000, percent: 10 },
    { spend: 3000, percent: 15 },
  ],
  membershipDays: 30,
  membershipTier: "ذهبي",
  giftBalance: 100,
  giftFrom: "",
  giftMessage: "",
  selfJoinValue: false,
  hijriDates: true,
  visitsTotal: 10,
  couponValue: "خصم 20% على أول طلب",
};

export const DEFAULT_TERMS = [
  "البطاقة شخصية ولا يمكن تحويلها أو استبدالها نقدًا.",
  "تُحتسب الأختام عند إبراز البطاقة قبل الدفع.",
  "لا يمكن الجمع بين المكافأة وأي عرض آخر.",
  "يحق للمنشأة تعديل الشروط مع إشعار العملاء عبر البطاقة.",
].join("\n");

export const DEFAULT_INFO: Info = {
  description: "",
  howToEarn: "",
  companyName: "",
  rewardDetails: "",
  msgStamp: "أُضيف ختم جديد! باقي {#} على مكافأتك.",
  msgReward: "مبروك! مكافأتك جاهزة.",
  multiRewards: "",
  autoRedeem: false,
  referral: { enabled: false, referrer: 1, newcomer: 1, trigger: "first_visit" },
  links: [],
  buttonsUnderCard: false,
  reviewLink: "",
  feedbackLinks: [],
  redirectUrl: "",
  termsEnabled: true,
  terms: DEFAULT_TERMS,
  termsUrl: "",
  issuer: { name: "", email: "", phone: "" },
};

export const DEFAULT_FORM: FormField[] = [
  { key: "name", label: "الاسم", type: "text", required: true, unique: false },
  { key: "phone", label: "رقم الجوال", type: "phone", required: true, unique: true, locked: true },
  { key: "email", label: "البريد الإلكتروني", type: "email", required: false, unique: false },
  { key: "birthday", label: "تاريخ الميلاد", type: "date", required: false, unique: false },
];

/** Issuing-form field kinds shown in the builder (kind → how it is stored). */
export const FIELD_KINDS = [
  { kind: "first_name", label: "الاسم الأول", type: "text", key: "name" },
  { kind: "last_name", label: "اسم العائلة", type: "text", key: "lastName" },
  { kind: "phone", label: "رقم الجوال", type: "phone", key: "phone" },
  { kind: "email", label: "البريد الإلكتروني", type: "email", key: "email" },
  { kind: "dob", label: "تاريخ الميلاد", type: "date", key: "birthday" },
  { kind: "text", label: "نص", type: "text", key: "" },
  { kind: "url", label: "رابط", type: "url", key: "" },
  { kind: "date", label: "تاريخ", type: "date", key: "" },
  { kind: "number", label: "رقم", type: "number", key: "" },
  { kind: "photo", label: "صورة", type: "photo", key: "" },
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number]["kind"];

/** The most stamps one scanner operation can add (amount mode, quantity or happy-hour multiplier). */
export const STAMPS_PER_OP_MAX = 1000;

export function fieldKind(f: FormField): FieldKind {
  if (f.key === "name") return "first_name";
  if (f.key === "lastName") return "last_name";
  if (f.key === "birthday") return "dob";
  if (f.type === "phone") return "phone";
  if (f.type === "email") return "email";
  return f.type as FieldKind;
}

/**
 * Default names of the two fields under the strip. Each type shows a different fact in every slot
 * (header, strip, field 1, field 2) — see passView(); the header and strip are fixed per type, these two
 * labels are the merchant's to rename.
 */
const TYPE_LABELS: Record<CardType, [string, string]> = {
  stamp: ["متبقي للمكافأة", "مكافآت جاهزة"],
  reward: ["المكافأة التالية", "باقي لها"],
  membership: ["المستوى", "عضو منذ"],
  discount: ["مجموع مشترياتك", "للمستوى التالي"],
  cashback: ["النسبة", "آخر زيارة"],
  coupon: ["الحالة", "الاستخدام"],
  multipass: ["صالحة حتى", "آخر زيارة"],
  gift: ["من", "صالحة حتى"],
};

const TYPE_EARN: Record<CardType, string> = {
  stamp: "احصل على ختم مع كل زيارة.",
  reward: "اكسب نقطة عن كل ريال تنفقه.",
  membership: "اعرض البطاقة عند كل زيارة للاستفادة من مزايا العضوية.",
  discount: "اعرض البطاقة قبل الدفع ليُطبّق خصمك.",
  cashback: "تعود نسبة من كل عملية شراء رصيدًا في بطاقتك.",
  coupon: "اعرض البطاقة عند الدفع لاستخدام العرض مرة واحدة.",
  multipass: "تُخصم زيارة واحدة مع كل مسح للبطاقة.",
  gift: "يُخصم مبلغ مشترياتك من رصيد البطاقة.",
};

export function defaultConfig(type: CardType, name = ""): CardConfig {
  const t = cardTypeInfo(type);
  const [l, r] = TYPE_LABELS[type];
  return {
    name: name || `بطاقة ${t.name}`,
    type,
    design: { ...DEFAULT_DESIGN, labelLeft: l, labelRight: r, stampCount: 10 },
    settings: {
      ...DEFAULT_SETTINGS,
      rewardTiers: DEFAULT_SETTINGS.rewardTiers.map((x) => ({ ...x })),
      happyHours: { ...DEFAULT_SETTINGS.happyHours, days: [...DEFAULT_SETTINGS.happyHours.days] },
      utmLinks: DEFAULT_SETTINGS.utmLinks.map((x) => ({ ...x })),
    },
    info: { ...DEFAULT_INFO, description: t.description, howToEarn: TYPE_EARN[type] },
    formFields: DEFAULT_FORM.map((f) => ({ ...f })),
  };
}

function safeParse<T>(s: string | null | undefined, fallback: T): T {
  try {
    const v = JSON.parse(s || "");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

const obj = <T extends object>(base: T, v: unknown): T => (v && typeof v === "object" && !Array.isArray(v) ? { ...base, ...(v as Partial<T>) } : base);

/** Fill nested defaults + migrate legacy fields. Accepts a (possibly partial / old) config. */
export function normalizeConfig(c: CardConfig, raw?: { settings?: Partial<Settings>; info?: Partial<Info> }): CardConfig {
  const s = c.settings;
  const i = c.info;
  const rs = raw?.settings ?? (s as Partial<Settings>);
  let tiers = Array.isArray(rs.rewardTiers) && rs.rewardTiers.length ? rs.rewardTiers : null;
  if (!tiers) tiers = [{ name: s.rewardName || DEFAULT_SETTINGS.rewardName, kind: "custom", value: s.rewardValue || 0 }];
  const settings: Settings = {
    ...s,
    rewardTiers: tiers,
    rewardName: tiers[0]?.name || s.rewardName,
    happyHours: obj(DEFAULT_SETTINGS.happyHours, s.happyHours),
    expiry: obj(DEFAULT_SETTINGS.expiry, s.expiry),
    analytics: obj(DEFAULT_SETTINGS.analytics, s.analytics),
    locationIds: Array.isArray(s.locationIds) ? s.locationIds : [],
    // the consent box can no longer be hidden: every join records privacy + terms (+ offers) consent, as the legal
    // pages promise (review 2026-12-21, COPY-4); rows saved with it off read as on
    privacyPolicy: true,
    utmLinks: Array.isArray(s.utmLinks) ? s.utmLinks : [],
    barcode: (["qr", "pdf417", "none", "code128"] as const).includes(s.barcode) ? s.barcode : "qr",
    stampsPerAmount: Math.max(1, Number(s.stampsPerAmount) || 1),
    stampsPerVisit: Math.max(1, Number(s.stampsPerVisit) || 1),
  };
  if (!Array.isArray(settings.happyHours.days)) settings.happyHours.days = [...DEFAULT_SETTINGS.happyHours.days];
  const info: Info = {
    ...i,
    // String(): a non-string stored by hand (a number, an object) threw here and 500'd every page of the card
    msgStamp: String(i.msgStamp ?? "").replace(/\{n\}/g, "{#}"),
    referral: obj(DEFAULT_INFO.referral, i.referral),
    issuer: obj(DEFAULT_INFO.issuer, i.issuer),
    links: Array.isArray(i.links) ? i.links : [],
    feedbackLinks: Array.isArray(i.feedbackLinks) ? i.feedbackLinks : [],
  };
  const design = { ...c.design, stampCount: Math.min(30, Math.max(1, Math.round(Number(c.design.stampCount) || 10))) };
  return { ...c, design, settings, info };
}

/**
 * Tanween on alef typed as «اً» (alef, then fathatan — what most Arabic keyboards produce) is lifted by Safari/WebKit;
 * «ًا» reads the same and renders right everywhere. Applied to merchant-typed text when it is read.
 */
const ALEF_TANWEEN = new RegExp(String.fromCharCode(0x627, 0x64b), "g");
const TANWEEN_ALEF = String.fromCharCode(0x64b, 0x627);
// lam + alef with tanween is misdrawn by WebKit in either order; the mark is optional in Arabic writing, so it is dropped
const LAM_TANWEEN_ALEF = new RegExp(String.fromCharCode(0x644, 0x64b, 0x627), "g");
const LAM_ALEF = String.fromCharCode(0x644, 0x627);
export const fixTanween = (s: string) => (s ? s.replace(ALEF_TANWEEN, TANWEEN_ALEF).replace(LAM_TANWEEN_ALEF, LAM_ALEF) : s);

/** Build a full CardConfig from a DB row (JSON strings), filling in defaults. */
export function configFromRow(raw: {
  name: string;
  type: string;
  design: string;
  settings: string;
  info: string;
  formFields: string;
}): CardConfig {
  const row = { ...raw, name: fixTanween(raw.name), design: fixTanween(raw.design), settings: fixTanween(raw.settings), info: fixTanween(raw.info), formFields: fixTanween(raw.formFields) };
  const type = row.type as CardType;
  const base = defaultConfig(type, row.name);
  const fields = safeParse<FormField[]>(row.formFields, []);
  const rs = safeParse<Partial<Settings>>(row.settings, {});
  const ri = safeParse<Partial<Info>>(row.info, {});
  // Old rows had no termsEnabled default → keep their stored value; legacy rows without terms keep terms off.
  const legacyInfo = !("termsUrl" in ri) && !("terms" in ri) ? { termsEnabled: false, terms: "" } : {};
  return normalizeConfig(
    {
      name: row.name,
      type,
      design: { ...base.design, ...safeParse<Partial<Design>>(row.design, {}) },
      settings: { ...base.settings, ...rs },
      info: { ...base.info, ...legacyInfo, ...ri },
      formFields: fields.length ? fields : base.formFields,
    },
    { settings: rs, info: ri },
  );
}

/** Replace message placeholders: {#} (and legacy {n}) = remaining to the next reward. */
export function renderMessage(tpl: string, remaining: number | string) {
  return (tpl || "").replace(/\{#\}|\{n\}/g, String(remaining));
}

/** Parse "3,5,7" → [3,5,7] (sorted, unique, within 1..total-1 when total given). */
/** A cashback / gift spend with no amount (round 40, MDE-5): the same sentence in the route and the card model. */
export const SPEND_AMOUNT_TEXT = "أدخل المبلغ المراد خصمه من الرصيد";

export function parseMultiRewards(s: string, total?: number): number[] {
  const out = Array.from(
    new Set(
      latinDigits(s || "") // review 2026-12-21C, INPUT-7: «٣، ٥» typed on an Arabic keyboard
        .split(/[,،\s]+/)
        .map((x) => Math.round(Number(x)))
        .filter((n) => Number.isFinite(n) && n > 0),
    ),
  ).sort((a, b) => a - b);
  return total ? out.filter((n) => n < total) : out;
}

// ---------------------------------------------------------------------------------------------
// Validation (builder): returns { path: message }. Paths are prefixed by section so the builder
// knows which step owns them: "name", "settings.*" / "formFields.*", "design.*", "info.*".
// ---------------------------------------------------------------------------------------------
export type BuilderStep = "type" | "settings" | "design" | "info";
export type ValidationErrors = Record<string, string>;

export function errorStep(path: string): BuilderStep {
  if (path.startsWith("design.")) return "design";
  if (path.startsWith("info.")) return "info";
  if (path === "name") return "type";
  return "settings";
}

const isUrl = (v: string) => /^https?:\/\/\S+\.\S+/.test(v.trim());
const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

/** A fixed expiry date («تاريخ ثابت») that is already over on the Riyadh clock: the card issues nothing new and cannot be
 *  activated (review 2026-12-19B, M8). A pending membership (expiresAt = now by design) is not this case. */
export const fixedExpiryPassed = (s: Pick<Settings, "expiry">, now = new Date()) => s.expiry.mode === "date" && !!s.expiry.date && endOfRiyadhDay(s.expiry.date) < now;

/** YYYY-MM-DD of an instant on the Riyadh clock (the date pickers' «today»). */
export function riyadhYmd(d: Date) {
  const c = riyadhClock(d);
  return `${c.y}-${String(c.m + 1).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`;
}

/** Last instant of the Riyadh day `days` days after `from` (review 2026-12-19B, L1/L29): a card printed «صالحة حتى
 *  19/01/2027» works through that whole day, whatever the hour it was issued. */
export function endOfRiyadhDayAfter(from: Date, days: number) {
  return endOfRiyadhDay(riyadhYmd(new Date(from.getTime() + days * 864e5)));
}

/** The stamp count of a stored design JSON, normalised exactly as configFromRow does (default 10, 1..30). */
export function stampCountOf(design: string | null | undefined): number {
  let raw: unknown;
  try {
    raw = (JSON.parse(design || "{}") as { stampCount?: unknown }).stampCount;
  } catch {}
  return Math.min(30, Math.max(1, Math.round(Number(raw) || 10)));
}

export const EXPIRY_PASSED = "تاريخ الانتهاء قد مضى، حدّد تاريخًا قادمًا";

export function validateConfig(cfg: CardConfig, now = new Date()): ValidationErrors {
  const e: ValidationErrors = {};
  const s = cfg.settings;
  const i = cfg.info;
  const req = (path: string, v: string, label: string) => {
    if (!String(v ?? "").trim()) e[path] = `${label} مطلوب`;
  };
  req("name", cfg.name, "اسم البطاقة");
  // settings
  if (cfg.type === "stamp") {
    // only the first tier is shown and edited since round 40 (one reward name); a hidden legacy tier never blocks the save
    s.rewardTiers.slice(0, 1).forEach((t, k) => {
      if (!t.name.trim()) e[`settings.rewardTiers.${k}.name`] = "اسم المكافأة مطلوب";
      if (t.kind === "percent" && (t.value <= 0 || t.value > 100)) e[`settings.rewardTiers.${k}.value`] = "النسبة بين 1 و100";
      if (t.kind === "amount" && t.value <= 0) e[`settings.rewardTiers.${k}.value`] = "أدخل قيمة الخصم";
    });
    if (!s.rewardTiers.length) e["settings.rewardTiers"] = "أضف مكافأة واحدة على الأقل";
    if (s.earnMode === "amount" && !(s.amountPerStamp > 0)) e["settings.amountPerStamp"] = "أدخل مبلغًا أكبر من صفر";
  }
  if (cfg.type === "reward") {
    if (!s.rewards.length) e["settings.rewards"] = "أضف مكافأة واحدة على الأقل";
    s.rewards.forEach((r, k) => {
      if (!r.name.trim()) e[`settings.rewards.${k}.name`] = "اسم المكافأة مطلوب";
    });
  }
  if (cfg.type === "coupon") {
    req("settings.couponValue", s.couponValue, "وصف العرض");
    // a coupon without an end date never "closes"; the pass header shows the expiry
    if (s.expiry.mode === "unlimited") e["settings.expiry.date"] = "الكوبون يحتاج تاريخ انتهاء";
  }
  if (cfg.type === "membership") req("settings.membershipTier", s.membershipTier, "اسم المستوى");
  if (cfg.design.labelLeft.trim() && cfg.design.labelLeft.trim() === cfg.design.labelRight.trim()) e["design.labelRight"] = "اسم الحقل الثاني مكرر";
  if (s.happyHours.enabled) {
    if (!s.happyHours.days.length) e["settings.happyHours.days"] = "اختر يومًا واحدًا على الأقل";
    // a window may cross midnight (22:00 → 01:00, a café open late): only a zero-length window is refused (MDE-6)
    if (s.happyHours.from === s.happyHours.to) e["settings.happyHours.to"] = "وقت النهاية يجب أن يختلف عن البداية (نافذة تعبر منتصف الليل مقبولة، مثل 22:00 إلى 01:00)";
    if (!(s.happyHours.multiplier > 1)) e["settings.happyHours.multiplier"] = "المضاعف أكبر من 1";
  }
  if (s.expiry.mode === "date" && !s.expiry.date) e["settings.expiry.date"] = "حدد تاريخ الانتهاء";
  else if (fixedExpiryPassed(s, now)) e["settings.expiry.date"] = EXPIRY_PASSED;
  if (s.expiry.mode === "days" && !(s.expiry.days > 0)) e["settings.expiry.days"] = "أدخل عدد الأيام";
  req("settings.privacyText", s.privacyText, "نص الموافقة على الخصوصية");
  req("settings.privacyFullText", s.privacyFullText, "نص سياسة الخصوصية الكامل");
  if (!/^\+\d{1,4}$/.test(s.countryCode)) e["settings.countryCode"] = "اختر رمز الدولة";
  const seen = new Set<string>();
  s.utmLinks.forEach((u, k) => {
    if (!u.source.trim()) e[`settings.utmLinks.${k}.source`] = "اسم المصدر مطلوب";
    else if (seen.has(u.source)) e[`settings.utmLinks.${k}.source`] = "المصدر مكرر";
    seen.add(u.source);
  });
  cfg.formFields.forEach((f, k) => {
    if (!f.label.trim()) e[`formFields.${k}.label`] = "اسم الحقل مطلوب";
  });
  // info
  req("info.description", i.description, "وصف البطاقة");
  req("info.howToEarn", i.howToEarn, "طريقة الكسب");
  req("info.companyName", i.companyName, "اسم النشاط");
  req("info.rewardDetails", i.rewardDetails, "تفاصيل المكافأة");
  req("info.msgStamp", i.msgStamp, "رسالة كسب الختم");
  if (i.msgStamp.trim() && ["stamp", "reward", "multipass"].includes(cfg.type) && !i.msgStamp.includes("{#}"))
    e["info.msgStamp"] = "يجب أن تحتوي الرسالة على {#} (العدد المتبقي)";
  req("info.msgReward", i.msgReward, "رسالة كسب المكافأة");
  if (i.multiRewards.trim()) {
    const bad = i.multiRewards.split(/[,،\s]+/).filter((x) => x && !(Number(x) > 0));
    if (bad.length) e["info.multiRewards"] = "اكتب أرقامًا مفصولة بفواصل مثل 3,5,7";
    else if (cfg.type === "stamp" && parseMultiRewards(i.multiRewards).some((n) => n >= cfg.design.stampCount))
      e["info.multiRewards"] = `كل رقم يجب أن يكون أقل من عدد الأختام (${cfg.design.stampCount})`;
  }
  i.links.forEach((l, k) => {
    if (!l.value.trim()) e[`info.links.${k}.value`] = "القيمة مطلوبة";
    else if (l.kind === "url" && !isUrl(l.value)) e[`info.links.${k}.value`] = "رابط غير صحيح (https://…)";
    else if (l.kind === "email" && !isEmail(l.value)) e[`info.links.${k}.value`] = "بريد غير صحيح";
  });
  i.feedbackLinks.forEach((l, k) => {
    if (!isUrl(l.url)) e[`info.feedbackLinks.${k}.url`] = "رابط غير صحيح (https://…)";
  });
  // info.redirectUrl: no field since round 16 (nothing ever opened it), so it is not validated either
  if (i.termsUrl.trim() && !isUrl(i.termsUrl)) e["info.termsUrl"] = "رابط غير صحيح (https://…)";
  if (i.termsEnabled) req("info.terms", i.terms, "الشروط والأحكام");
  if (i.issuer.email.trim() && !isEmail(i.issuer.email)) e["info.issuer.email"] = "بريد غير صحيح";
  return e;
}

export type CardState = {
  stamps: number;
  points: number;
  balance: number;
  totalSpend: number;
  visits: number;
  rewardsAvailable: number;
  rewardsRedeemed: number;
  used: boolean;
  expiresAt: Date | string | null;
  /** Optional stamp-life breakdown (from stampLife()); when present the pass shows only active stamps. */
  stampLife?: StampLifeInfo | null;
  /** From the CustomerCard row when available: last scan and issue date (cashback / multipass / membership fields). */
  lastVisitAt?: Date | string | null;
  createdAt?: Date | string;
};

export const EMPTY_STATE: CardState = {
  stamps: 0,
  points: 0,
  balance: 0,
  totalSpend: 0,
  visits: 0,
  rewardsAvailable: 0,
  rewardsRedeemed: 0,
  used: false,
  expiresAt: null,
};

// ---------------------------------------------------------------------------------------------
// Formatting. Every helper takes an optional card config / settings / options object, so the card's
// number format (thousands + decimal separators), date format and language apply. Without it they keep
// the old behaviour (1,234.5 · DD/MM/YYYY · Arabic currency suffix).
// ---------------------------------------------------------------------------------------------
export type FmtOpts = {
  thousandsSep?: string;
  decimalSep?: string;
  dateFormat?: string;
  language?: "ar" | "en";
};
/** A card config, its settings, or a plain options object. */
export type FmtSource = FmtOpts | { settings: FmtOpts } | null | undefined;

/** Resolve formatting options from a config / settings / options object (anything else → defaults). */
export function fmtOpts(src?: FmtSource | unknown): FmtOpts {
  if (!src || typeof src !== "object") return {};
  const o = src as Record<string, unknown>;
  const s = (o.settings && typeof o.settings === "object" ? o.settings : o) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  return {
    thousandsSep: str(s.thousandsSep),
    decimalSep: str(s.decimalSep),
    dateFormat: str(s.dateFormat),
    language: s.language === "en" ? "en" : s.language === "ar" ? "ar" : undefined,
  };
}

/** Money and points are kept to 2 decimals: float sums (0.7 + 0.1) must not leave 0.7999… in a balance. */
const r2 = (x: number) => Math.round(x * 100) / 100;

function fmtWith(n: number, f: FmtOpts, minFraction: number): string {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const ts = f.thousandsSep ?? ",";
  let ds = f.decimalSep ?? ".";
  // never let both separators be the same character (1,234,5 would be unreadable)
  if (ts && ds === ts) ds = ts === "," || ts === "٬" ? "." : ",";
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: minFraction, maximumFractionDigits: 2 })
    .formatToParts(v)
    .map((p) => (p.type === "group" ? ts : p.type === "decimal" ? ds : p.value))
    .join("");
}

export function fmtNum(n: number, o?: FmtSource): string {
  return fmtWith(n, fmtOpts(o), 0);
}

/** Money in SAR, always two decimals: "1,250.50 ر.س" (Arabic card) or "1,250.50 SAR" (English card). */
export function fmtSar(n: number, o?: FmtSource): string {
  const f = fmtOpts(o);
  // whole amounts without ".00" (1,200 ر.س); amounts with halalas always show two digits (37.50 ر.س)
  const dp = Math.round((Number(n) || 0) * 100) % 100 === 0 ? 0 : 2;
  return f.language === "en" ? `${fmtWith(n, f, dp)} SAR` : `${fmtWith(n, f, dp)} ر.س`;
}

const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "DD.MM.YYYY"];
const p2 = (v: number) => String(v).padStart(2, "0");
function datePattern(f: FmtOpts) {
  return f.dateFormat && DATE_FORMATS.includes(f.dateFormat) ? f.dateFormat : "DD/MM/YYYY";
}
function applyPattern(pattern: string, x: Date) {
  // the Riyadh calendar day, never the host's: this runs on the server for passes and scanner messages, and a UTC
  // host printed «10/03» for a renewal made at 00:30 Riyadh on the 11th
  const c = riyadhClock(x);
  return pattern.replace(/YYYY|DD|MM/g, (t) => (t === "YYYY" ? String(c.y) : t === "DD" ? p2(c.d) : p2(c.m + 1)));
}

/**
 * Last instant of a YYYY-MM-DD day on the Riyadh clock. `new Date("2026-03-10")` is midnight UTC = 03:00 Riyadh, so a
 * card printed «صالحة حتى 10/03/2026» was refused from 03:00 on the 10th; it is valid through the whole day.
 */
export function endOfRiyadhDay(ymd: string): Date {
  const d = new Date(`${ymd}T23:59:59.999+03:00`);
  return Number.isNaN(d.getTime()) ? new Date(ymd) : d;
}

/**
 * A time the merchant typed on the Riyadh clock ("2026-12-20", "2026-12-20T09:00", "2026-12-20T23:59:59") as the
 * instant. `new Date()` reads a string without a zone as the server's time (UTC), which put a promotion's start at
 * 03:00 Riyadh and its 09:00 push at 12:00 (review 2026-12-19, L4). A string with its own zone (Z / ±hh:mm) is kept.
 */
export function parseRiyadhLocal(v: unknown): Date | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  const s = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00+03:00` : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw) ? `${raw}+03:00` : raw;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date typed in a segment filter («قبل 2026-12-20», «بعد 2026-12-20») as the instant to compare with, on the Riyadh
 * calendar: `start` = the first instant of that day (before / less than), `end` = its last instant (after / greater
 * than). A full timestamp is read as it is. Before round 34 `new Date("2026-12-20")` was UTC midnight = 03:00 Riyadh,
 * so «قبل اليوم» kept the customers of that night (review 2026-12-19B, L17).
 */
export function riyadhDateBound(v: unknown, side: "start" | "end"): Date | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  if (YMD_RE.test(raw)) return side === "start" ? parseRiyadhLocal(raw) : endOfRiyadhDay(raw);
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The hour a promotion push goes out when the merchant typed none (review 2026-12-19B, L10). */
export const PROMO_PUSH_HOUR = { start: "09:00", end: "17:00" } as const;

/**
 * The Riyadh-local «YYYY-MM-DDTHH:mm» a promotion's start / end push is sent: the typed time; a typed date without a
 * time, or no time at all, gets PROMO_PUSH_HOUR on that day (start: the promotion's first day, end: its last). "" when
 * nothing usable was given. Shared by the save (cardApi), the scheduler (legacy rows with `at: ""`) and the builder.
 */
export function promoPushAt(which: "start" | "end", at: unknown, day: Date | string | null | undefined): string {
  const typed = String(at ?? "").trim();
  if (typed && !YMD_RE.test(typed) && parseRiyadhLocal(typed)) return typed;
  const ymd = typed && YMD_RE.test(typed) ? typed : day instanceof Date ? (Number.isNaN(day.getTime()) ? "" : riyadhYmd(day)) : String(day ?? "").trim().slice(0, 10);
  return YMD_RE.test(ymd) ? `${ymd}T${PROMO_PUSH_HOUR[which]}` : "";
}

/** Full date in the card's date format (default DD/MM/YYYY). "—" for empty / invalid input. */
export function fmtDate(d: Date | string | null | undefined, o?: FmtSource): string {
  if (!d) return "—";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "—";
  return applyPattern(datePattern(fmtOpts(o)), x);
}

/** Day + month only, in the order of the card's date format (DD/MM, MM/DD, MM-DD, DD.MM). */
export function fmtDayMonth(d: Date | string | null | undefined, o?: FmtSource): string {
  if (!d) return "—";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "—";
  return applyPattern(datePattern(fmtOpts(o)).replace(/[^A-Z]*YYYY[^A-Z]*/, ""), x);
}

// ---------------------------------------------------------------------------------------------
// Stamp life ("fixed after earned"): each stamp expires N days after it was earned.
// The stamps currently on a card are attributed to the most recent stamp-earning transactions
// (older stamps were the ones that completed earlier rewards). Pure — callers load the transactions.
// ---------------------------------------------------------------------------------------------
/** Transaction kinds that can credit stamps (query filter for stampLife inputs). */
export const STAMP_EARN_KINDS = ["issue", "stamp", "adjust"] as const;

export type StampTx = { kind: string; amount: number; createdAt: Date | string; note?: string | null };
export type StampLot = { count: number; earnedAt: Date; expiresAt: Date | null };
export type StampLifeInfo = {
  /** stamp life in days (0 = unlimited) */
  lifeDays: number;
  /** stamps stored on the card (raw counter) */
  stamps: number;
  /** stamps still valid at `now` */
  active: number;
  /** stamps already expired at `now` (the counter still includes them until the next write) */
  expired: number;
  /** still-valid stamps grouped by earning transaction, soonest expiry first */
  lots: StampLot[];
  /** computed at */
  now: Date;
};

function earnsStamps(t: StampTx) {
  if (!(Number(t.amount) > 0)) return false;
  if (t.kind === "stamp" || t.kind === "issue") return true;
  // manual "adjust" rows only count when they adjusted the stamp counter (not rewards / points / referral stamps)
  const note = t.note ?? "";
  return t.kind === "adjust" && /الأختام|ختم/.test(note) && !/الإحالة|المكافآت|النقاط/.test(note);
}

/**
 * Full stamp-life breakdown for one customer card.
 * @param txs   the card's transactions (any order; only issue / stamp / stamp-adjust rows with amount > 0 are used)
 * @param opts.stamps   the stored stamp counter (CustomerCard.stamps). When omitted it is replayed from `txs` (approximate).
 * @param opts.issuedAt stamps that no transaction explains (e.g. legacy rows) are dated at the card's issue date (default: now).
 */
export function stampLife(
  txs: StampTx[],
  cfg: CardConfig,
  now: Date = new Date(),
  opts: { stamps?: number; issuedAt?: Date | string | null } = {},
): StampLifeInfo {
  const lifeDays = cfg.type === "stamp" ? Math.max(0, Math.round(Number(cfg.settings.stampLifeDays) || 0)) : 0;
  const earn = (txs || [])
    .filter(earnsStamps)
    .map((t) => ({ n: Math.round(Number(t.amount)), at: new Date(t.createdAt) }))
    .filter((t) => t.n > 0 && !Number.isNaN(t.at.getTime()))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const total = Math.max(1, cfg.design.stampCount);
  const stamps = Math.max(0, Math.round(opts.stamps ?? earn.reduce((s, t) => s + t.n, 0) % total));
  const lots: StampLot[] = [];
  let need = stamps;
  for (const t of earn) {
    if (need <= 0) break;
    const c = Math.min(need, t.n);
    lots.push({ count: c, earnedAt: t.at, expiresAt: null });
    need -= c;
  }
  if (need > 0) {
    const at = opts.issuedAt ? new Date(opts.issuedAt) : now;
    lots.push({ count: need, earnedAt: Number.isNaN(at.getTime()) ? now : at, expiresAt: null });
  }
  // review 2026-12-21C, TIME-1: a stamp lives through the whole Riyadh day the card prints («ينتهي … في 31/01»), not
  // until the hour it was earned, the same rule as card validity (endOfRiyadhDayAfter, review 2026-12-19B L1/L29)
  if (lifeDays > 0) for (const l of lots) l.expiresAt = endOfRiyadhDayAfter(l.earnedAt, lifeDays);
  const live = lots.filter((l) => !l.expiresAt || l.expiresAt > now).sort((a, b) => (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity));
  const active = live.reduce((s, l) => s + l.count, 0);
  return { lifeDays, stamps, active, expired: stamps - active, lots: live, now };
}

/** Number of stamps still valid at `now` (= the stored counter when the card has no stamp life). */
export function activeStamps(
  txs: StampTx[],
  cfg: CardConfig,
  now: Date = new Date(),
  opts: { stamps?: number; issuedAt?: Date | string | null } = {},
): number {
  return stampLife(txs, cfg, now, opts).active;
}

/**
 * Stamps that are still valid now but expire within `withinDays` days (for the "expiring stamps" reminder):
 * `at` = the soonest expiry date, `firstCount` = how many expire on that date, `count` = all expiring in the window.
 */
export function expiringFromLife(life: StampLifeInfo | null | undefined, withinDays: number) {
  if (!life || !life.lifeDays) return { count: 0, at: null as Date | null, firstCount: 0, lots: [] as StampLot[] };
  const limit = life.now.getTime() + Math.max(0, withinDays) * 864e5;
  const lots = life.lots.filter((l) => l.expiresAt && l.expiresAt.getTime() <= limit);
  const at = lots[0]?.expiresAt ?? null;
  const sameDay = (d: Date | null) => !!d && !!at && sameRiyadhDate(d, at);
  return { count: lots.reduce((s, l) => s + l.count, 0), at, firstCount: lots.filter((l) => sameDay(l.expiresAt)).reduce((s, l) => s + l.count, 0), lots };
}

/** Arabic count phrase for stamps: ختم واحد / ختمان / 3 أختام / 11 ختمًا. */
export function stampsPhrase(n: number, lang: "ar" | "en" = "ar") {
  if (lang === "en") return `${n} ${n === 1 ? "stamp" : "stamps"}`;
  if (n === 1) return "ختم واحد";
  if (n === 2) return "ختمان";
  if (n >= 3 && n <= 10) return `${n} أختام`;
  return `${n} ختمًا`;
}

/** "تنتهي 3 أختام في 12/01" — notice for stamps expiring within `withinDays` (null when none). */
export function expiryNotice(cfg: CardConfig, life: StampLifeInfo | null | undefined, withinDays = 14): string | null {
  const e = expiringFromLife(life, withinDays);
  if (!e.firstCount || !e.at) return null;
  const f = fmtOpts(cfg);
  const day = fmtDayMonth(e.at, f);
  if (f.language === "en") return `${stampsPhrase(e.firstCount, "en")} expire on ${day}`;
  return `${e.firstCount === 1 ? "ينتهي" : "تنتهي"} ${stampsPhrase(e.firstCount)} في ${day}`;
}

export function currentDiscount(cfg: CardConfig, totalSpend: number) {
  const tiers = [...cfg.settings.discountTiers].sort((a, b) => a.spend - b.spend);
  // no discount below the lowest tier's own threshold (review 2026-12-21, MDE-1: the first tier's percent used to be
  // granted from 0 ر.س, whatever its spend said)
  let pct = 0;
  for (const t of tiers) if (totalSpend >= t.spend) pct = t.percent;
  return pct;
}

export type PassView = {
  /** Icon grid on the strip. kind "visits" (prepaid packs) lights the remaining visits and dims the used ones, with no gift icon. */
  grid: { total: number; filled: number; kind?: "stamps" | "visits" } | null;
  headerLabel: string;
  headerValue: string;
  /** Offer sentence over the strip image (the merchant's design.offerText or the type's default). "" = none. */
  offer: string;
  fields: { label: string; value: string }[];
  /** e.g. "تنتهي 3 أختام في 12/01" when some active stamps expire soon (stamp life). */
  notice?: string | null;
  /** active stamps (stamp cards; excludes expired stamps when stamp life is known) */
  activeStamps?: number;
  /** stamps that already expired (stamp life) */
  expiredStamps?: number;
};

const PASS_TXT = {
  ar: {
    stampsH: "الأختام", points: "النقاط", validUntil: "صالحة حتى", awaiting: "بانتظار التفعيل", discount: "خصمك الحالي", balance: "الرصيد", endsOn: "ينتهي في", remaining: "متبقي",
    used: "مستخدم", valid: "صالح", once: "مرة واحدة", noExpiry: "بدون تاريخ انتهاء", topTier: "أعلى مستوى", none: "—", pointsN: (n: string) => `${n} نقطة`,
    of: (a: string, b: string) => `${a} من ${b}`, days: (n: number) => arCount(n, ["يوم واحد", "يومان", "أيام", "يومًا"]), stamps: (n: number) => stampsPhrase(n),
    offerPoints: (sar: string, pts: string) => `كل ${sar} = ${pts} نقطة`, offerCashback: (pct: string) => `${pct}% من كل طلب تعود لك رصيدًا`,
    offerTiers: (t: { pct: string; from: string | null }[]) => t.map((x) => (x.from ? `${x.pct}% من ${x.from}` : `${x.pct}%`)).join(" · "),
    offerGift: (from: string, msg: string) => (from && msg ? `هدية من ${from}: ${msg}` : from ? `هدية من ${from}` : msg),
  },
  en: {
    stampsH: "Stamps", points: "Points", validUntil: "Valid until", awaiting: "Awaiting activation", discount: "Your discount", balance: "Balance", endsOn: "Ends on", remaining: "Remaining",
    used: "Used", valid: "Valid", once: "One time", noExpiry: "No expiry", topTier: "Top tier", none: "—", pointsN: (n: string) => `${n} pts`,
    of: (a: string, b: string) => `${a} of ${b}`, days: (n: number) => `${n} days`, stamps: (n: number) => `${n} ${n === 1 ? "stamp" : "stamps"}`,
    offerPoints: (sar: string, pts: string) => `Every ${sar} = ${pts} pts`, offerCashback: (pct: string) => `${pct}% of every order back as credit`,
    offerTiers: (t: { pct: string; from: string | null }[]) => t.map((x) => (x.from ? `${x.pct}% from ${x.from}` : `${x.pct}%`)).join(" · "),
    offerGift: (from: string, msg: string) => (from && msg ? `A gift from ${from}: ${msg}` : from ? `A gift from ${from}` : msg),
  },
};

/** The sentence written over the strip: the merchant's design.offerText, else a default built from the card's settings. */
export function offerText(cfg: CardConfig): string {
  const own = (cfg.design.offerText || "").trim();
  if (own) return own;
  const s = cfg.settings;
  const f = fmtOpts(cfg);
  const T = PASS_TXT[f.language === "en" ? "en" : "ar"];
  switch (cfg.type) {
    case "stamp":
      return cfg.name;
    case "reward":
      return T.offerPoints(fmtSar(1, f), fmtNum(s.pointsPerSar, f));
    case "membership":
      return cfg.info.rewardDetails;
    case "discount":
      return T.offerTiers([...s.discountTiers].sort((a, b) => a.spend - b.spend).map((t) => ({ pct: fmtNum(t.percent, f), from: t.spend > 0 ? fmtSar(t.spend, f) : null })));
    case "cashback":
      return T.offerCashback(fmtNum(s.cashbackPercent, f));
    case "coupon":
      return s.couponValue;
    case "multipass":
      return "";
    case "gift":
      return T.offerGift(s.giftFrom.trim(), s.giftMessage.trim()) || cfg.info.rewardDetails;
  }
}

/**
 * What the wallet pass shows for a given card config + customer state.
 * Numbers / dates use the card's format settings. Stamp cards honour stamp life when `opts.life`
 * (or `st.stampLife`) is given: only active stamps are counted and `notice` warns about stamps expiring soon.
 */
/**
 * A membership joined from the public link without value starts expired at issue time: that means «بانتظار التفعيل»
 * (staff activate it with a renewal), not "expired". Pages must not show it as an expired card.
 */
export function awaitingActivation(type: string, expiresAt?: Date | string | null, createdAt?: Date | string | null, now = Date.now()) {
  if (type !== "membership" || !expiresAt || !createdAt) return false;
  const e = new Date(expiresAt).getTime();
  return e - new Date(createdAt).getTime() < 60_000 && e <= now;
}

export function passView(cfg: CardConfig, st: CardState = EMPTY_STATE, opts: { life?: StampLifeInfo | null; soonDays?: number } = {}): PassView {
  const d = cfg.design;
  const s = cfg.settings;
  const L = d.labelLeft;
  const R = d.labelRight;
  const f = fmtOpts(cfg);
  const T = PASS_TXT[f.language === "en" ? "en" : "ar"];
  const num = (n: number) => fmtNum(n, f);
  const sar = (n: number) => fmtSar(n, f);
  const date = (v: Date | string | null | undefined) => (v ? fmtDate(v, f) : T.none);
  const offer = offerText(cfg);
  // Every slot shows a different fact: header = the one number that matters, strip = the offer, fields = two details.
  switch (cfg.type) {
    case "stamp": {
      const total = Math.max(1, d.stampCount);
      const life = opts.life ?? st.stampLife ?? null;
      const raw = st.stamps % total;
      const filled = life ? Math.min(raw, Math.max(0, life.active)) : raw;
      const left = total - filled;
      return {
        grid: { total, filled, kind: "stamps" },
        headerLabel: T.stampsH,
        headerValue: T.of(num(filled), num(total)),
        offer,
        fields: [
          { label: L, value: T.stamps(left) },
          { label: R, value: num(st.rewardsAvailable) },
        ],
        notice: life ? expiryNotice(cfg, life, opts.soonDays ?? 14) : null,
        activeStamps: filled,
        expiredStamps: raw - filled,
      };
    }
    case "reward": {
      const next = [...s.rewards].sort((a, b) => a.cost - b.cost).find((r) => r.cost > st.points) ?? s.rewards[0];
      return {
        grid: null,
        headerLabel: T.points,
        headerValue: num(st.points),
        offer,
        fields: [
          { label: L, value: next ? next.name : T.none },
          { label: R, value: next ? T.pointsN(num(Math.max(0, next.cost - st.points))) : T.none },
        ],
      };
    }
    case "membership":
      return {
        grid: null,
        headerLabel: T.validUntil,
        // joined from the public link without value (initialState selfJoin): expires at issue until staff activate it
        headerValue:
          awaitingActivation(cfg.type, st.expiresAt, st.createdAt)
            ? T.awaiting
            : st.expiresAt
              ? fmtDate(st.expiresAt, f)
              : T.days(s.membershipDays),
        offer,
        fields: [
          { label: L, value: s.membershipTier },
          { label: R, value: date(st.createdAt) },
        ],
      };
    case "discount": {
      const pct = currentDiscount(cfg, st.totalSpend);
      const nextTier = [...s.discountTiers].sort((a, b) => a.spend - b.spend).find((t) => t.spend > st.totalSpend);
      return {
        grid: null,
        headerLabel: T.discount,
        headerValue: `${num(pct)}%`,
        offer,
        fields: [
          { label: L, value: sar(st.totalSpend) },
          { label: R, value: nextTier ? sar(nextTier.spend - st.totalSpend) : T.topTier },
        ],
      };
    }
    case "cashback":
      return {
        grid: null,
        headerLabel: T.balance,
        headerValue: sar(st.balance),
        offer,
        fields: [
          { label: L, value: `${num(s.cashbackPercent)}%` },
          { label: R, value: date(st.lastVisitAt) },
        ],
      };
    case "coupon":
      return {
        grid: null,
        headerLabel: T.endsOn,
        headerValue: st.expiresAt ? fmtDate(st.expiresAt, f) : s.expiry.mode === "date" && s.expiry.date ? fmtDate(s.expiry.date, f) : T.noExpiry,
        offer,
        fields: [
          { label: L, value: st.used ? T.used : T.valid },
          { label: R, value: T.once },
        ],
      };
    case "multipass": {
      const total = Math.max(1, s.visitsTotal);
      const left = Math.max(0, total - st.visits);
      return {
        grid: { total: Math.min(total, 30), filled: Math.min(st.visits, total, 30), kind: "visits" },
        headerLabel: T.remaining,
        headerValue: T.of(num(left), num(total)),
        offer,
        fields: [
          { label: L, value: st.expiresAt ? fmtDate(st.expiresAt, f) : T.noExpiry },
          { label: R, value: date(st.lastVisitAt) },
        ],
      };
    }
    case "gift":
      return {
        grid: null,
        headerLabel: T.balance,
        headerValue: sar(st.balance),
        offer,
        fields: [
          { label: L, value: s.giftFrom.trim() || T.none },
          { label: R, value: st.expiresAt ? fmtDate(st.expiresAt, f) : T.noExpiry },
        ],
      };
  }
}

/**
 * Initial state for a newly issued card.
 * Optional `opts.utm`: a UTM source; if it matches a UTM link of the card, its welcome stamps /
 * expiry override the card defaults.
 */
export function initialState(
  cfg: CardConfig,
  now = new Date(),
  opts: { utm?: string | null; selfJoin?: boolean } = {},
): Partial<CardState> & { expiresAt: Date | null } {
  const s = cfg.settings;
  const src = String(opts.utm ?? "").split("|")[0].trim();
  const link = src ? s.utmLinks.find((u) => u.source.trim().toLowerCase() === src.toLowerCase()) : undefined;
  const welcome = link && link.welcomeStamps >= 0 ? link.welcomeStamps : s.welcomeStamps;
  let expiresAt: Date | null = null;
  // day-based validity ends at the end of the printed day on the Riyadh clock, like a fixed date (review 2026-12-19B, L1)
  if (link && link.expiryDays > 0) expiresAt = endOfRiyadhDayAfter(now, link.expiryDays);
  else if (s.expiry.mode === "date" && s.expiry.date) expiresAt = endOfRiyadhDay(s.expiry.date);
  else if (s.expiry.mode === "days") expiresAt = endOfRiyadhDayAfter(now, s.expiry.days);
  const st: Partial<CardState> & { expiresAt: Date | null } = { expiresAt };
  if (cfg.type === "stamp") {
    const total = Math.max(1, cfg.design.stampCount);
    // bounded like every other bonus (scanner.BONUS_MAX): a stored "1e15" must not become a balance
    const w = Math.min(1000, Math.max(0, Math.round(welcome)));
    const completed = Math.floor(w / total);
    st.stamps = w % total;
    // same rule as a referral bonus (scanner.bonusUpdate): with «صرف تلقائي» a completed card counts as redeemed
    if (completed) {
      if (cfg.info.autoRedeem) st.rewardsRedeemed = completed;
      else st.rewardsAvailable = completed;
    }
  }
  if (cfg.type === "reward") st.points = Math.max(0, welcome);
  // self-join (public link, no verification): no free gift balance / membership unless the merchant turned it on
  const grantValue = !opts.selfJoin || !!s.selfJoinValue;
  if (cfg.type === "gift") st.balance = grantValue ? s.giftBalance : 0;
  // a membership that is not granted starts expired at issue time (= «بانتظار التفعيل»): staff activate it with a renewal
  if (cfg.type === "membership") st.expiresAt = grantValue ? (st.expiresAt ?? endOfRiyadhDayAfter(now, s.membershipDays)) : new Date(now.getTime());
  return st;
}

export type ScanAction = "add" | "redeem";

export type ActionSpec = {
  add: string;
  redeem: string | null;
  qtyLabel: string;
  askQty: boolean;
  askPurchase: boolean;
  /** Comment is mandatory when crediting (settings.requireComment). */
  askComment?: boolean;
};

export function actionSpec(cfg: CardConfig): ActionSpec {
  const s = cfg.settings;
  const c = s.requireComment;
  switch (cfg.type) {
    case "stamp":
      return {
        add: "إضافة أختام",
        redeem: "صرف مكافأة",
        qtyLabel: "ختم",
        askQty: s.earnMode === "manual",
        askPurchase: s.earnMode === "amount" || s.requirePurchase,
        askComment: c,
      };
    case "reward":
      return { add: "إضافة نقاط", redeem: "استبدال مكافأة", qtyLabel: "نقطة", askQty: false, askPurchase: true, askComment: c };
    case "discount":
      return { add: "تسجيل عملية شراء", redeem: null, qtyLabel: "", askQty: false, askPurchase: true, askComment: c };
    case "cashback":
      return { add: "إضافة استرداد نقدي", redeem: "استخدام الرصيد", qtyLabel: "ر.س", askQty: false, askPurchase: true, askComment: c };
    case "membership":
      return { add: "تسجيل زيارة", redeem: "تجديد العضوية", qtyLabel: "", askQty: false, askPurchase: s.requirePurchase, askComment: c };
    case "gift":
      return { add: "شحن الرصيد", redeem: "خصم من الرصيد", qtyLabel: "ر.س", askQty: false, askPurchase: true, askComment: c };
    case "coupon":
      return { add: "استخدام الكوبون", redeem: null, qtyLabel: "", askQty: false, askPurchase: s.requirePurchase, askComment: c };
    case "multipass":
      return { add: "استخدام زيارة", redeem: "تجديد الباقة", qtyLabel: "", askQty: false, askPurchase: s.requirePurchase, askComment: c };
  }
}

/** What the scanner UI must collect before crediting this card. */
export function scanRequirements(cfg: CardConfig): { purchaseRequired: boolean; commentRequired: boolean; dailyLimit: number } {
  const s = cfg.settings;
  const purchaseRequired =
    s.requirePurchase || (cfg.type === "stamp" && s.earnMode === "amount") || ["reward", "discount", "cashback"].includes(cfg.type);
  return { purchaseRequired, commentRequired: !!s.requireComment, dailyLimit: cfg.type === "stamp" ? Math.max(0, s.maxPerDay) : 0 };
}

export type ScanInput = {
  action: ScanAction;
  qty?: number;
  purchase?: number;
  rewardIndex?: number;
  lastVisitAt?: Date | null;
  todayCount?: number; // stamps already credited today on this card (for the daily accrual limit)
  comment?: string; // cashier comment (required when settings.requireComment)
  now?: Date;
  /**
   * Stamp cards with a stamp life: the number of still-valid stamps (from activeStamps()/stampLife()).
   * When given and lower than st.stamps, expired stamps are dropped: new stamps are added on top of the
   * active ones and a redeem also writes the active count back. Pass it for the FIRST applyScan call of an
   * operation only (later repeated calls already start from the updated state).
   */
  activeStamps?: number;
};

export type ScanResult =
  | { ok: false; error: string }
  | {
      ok: true;
      update: Partial<CardState> & { lastVisitAt?: Date };
      kind: string;
      amount: number;
      message: string;
      countsAsVisit: boolean;
    };

/** Riyadh wall clock (UTC+3, no DST) of an instant: the merchant's hours never depend on the server's time zone. */
export function riyadhClock(d: Date) {
  const x = new Date(d.getTime() + 3 * 36e5);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), h: x.getUTCHours(), min: x.getUTCMinutes(), wd: x.getUTCDay() };
}
const sameRiyadhDate = (a: Date, b: Date) => {
  const x = riyadhClock(a), y = riyadhClock(b);
  return x.y === y.y && x.m === y.m && x.d === y.d;
};

/** Is `now` inside the card's happy hours (time window + weekday), on the Riyadh clock? */
export function inHappyHours(cfg: CardConfig, now: Date) {
  const h = cfg.settings.happyHours;
  if (!h.enabled) return false;
  const c = riyadhClock(now);
  const m = c.h * 60 + c.min;
  const [fh, fm] = h.from.split(":").map(Number);
  const [th, tm] = h.to.split(":").map(Number);
  const a = fh * 60 + fm;
  const b = th * 60 + tm;
  // a window that crosses midnight (22:00 → 01:00) belongs to the weekday it STARTED on: the part after midnight
  // counts for the previous day's weekday (review 2026-12-21, MDE-6)
  const overnight = a > b;
  const inWindow = overnight ? m >= a || m < b : m >= a && m < b;
  if (!inWindow) return false;
  const wd = overnight && m < b ? (c.wd + 6) % 7 : c.wd;
  return !(Array.isArray(h.days) && h.days.length && !h.days.includes(wd));
}

const sameDay = sameRiyadhDate;

/**
 * The scanner step that is the customer's visit: an add on every card type, except a gift card, where the SPEND
 * (redeem) is the visit and an add is a top-up by the merchant. «زيارة واحدة في اليوم» limits this step
 * (verification review 2026-12-21, SCN-1: it used to refuse gift top-ups and never limited spends).
 */
export const isVisitStep = (type: string, action: string) => (type === "gift" ? action === "redeem" : action === "add");

/** Apply a scanner action to a customer card. Pure: returns the update, never writes. */
export function applyScan(cfg: CardConfig, st: CardState, inp: ScanInput): ScanResult {
  const now = inp.now ?? new Date();
  const s = cfg.settings;
  const purchase = Math.max(0, Number(inp.purchase) || 0);
  const qty = Math.max(0, Number(inp.qty) || 0);
  // an expired membership or prepaid pack can still be renewed (the renewal is what gives it a new validity)
  if (st.expiresAt && new Date(st.expiresAt) < now && !((cfg.type === "membership" || cfg.type === "multipass") && inp.action === "redeem"))
    return { ok: false, error: "البطاقة منتهية الصلاحية" };
  if (s.oncePerDay && isVisitStep(cfg.type, inp.action) && inp.lastVisitAt && sameDay(new Date(inp.lastVisitAt), now))
    return { ok: false, error: "تم تسجيل زيارة لهذه البطاقة اليوم (زيارة واحدة في اليوم)" };
  if (inp.action === "add") {
    if (s.requirePurchase && purchase <= 0 && cfg.type !== "gift") return { ok: false, error: "أدخل مبلغ الشراء" };
    if (s.requireComment && !String(inp.comment ?? "").trim()) return { ok: false, error: "أضف تعليقًا على العملية (إلزامي لهذه البطاقة)" };
  }
  const visit = { visits: st.visits + 1, lastVisitAt: now };
  const happy = inHappyHours(cfg, now) ? Math.max(1, s.happyHours.multiplier) : 1;

  switch (cfg.type) {
    case "stamp": {
      // stamp life: only still-valid stamps count (expired ones are dropped on this write)
      const base =
        typeof inp.activeStamps === "number" && Number.isFinite(inp.activeStamps) ? Math.max(0, Math.min(st.stamps, Math.round(inp.activeStamps))) : st.stamps;
      const drop = base < st.stamps ? { stamps: base } : {};
      if (inp.action === "redeem") {
        if (st.rewardsAvailable < 1) return { ok: false, error: "لا توجد مكافآت متاحة" };
        return {
          ok: true,
          update: { ...drop, rewardsAvailable: st.rewardsAvailable - 1, rewardsRedeemed: st.rewardsRedeemed + 1 },
          kind: "redeem",
          amount: 1,
          message: `تم صرف المكافأة: ${s.rewardName}`,
          countsAsVisit: false,
        };
      }
      let n =
        s.earnMode === "amount"
          ? Math.floor(purchase / Math.max(1, s.amountPerStamp)) * Math.max(1, s.stampsPerAmount)
          : s.earnMode === "visit"
            ? Math.max(1, s.stampsPerVisit)
            : qty || 1;
      if (n <= 0) return { ok: false, error: "المبلغ أقل من قيمة ختم واحد" };
      n = Math.round(n * happy);
      // one operation never adds more than STAMPS_PER_OP_MAX stamps: a mistyped purchase (an extra zero) used to grant
      // thousands of rewards in one tap and ran this loop that many times (review 2026-12-12)
      if (n > STAMPS_PER_OP_MAX) return { ok: false, error: `لا يمكن إضافة أكثر من ${STAMPS_PER_OP_MAX} ختم في عملية واحدة. تحقق من المبلغ أو العدد ثم أعد المحاولة.` };
      if (s.maxPerDay > 0) {
        const today = Math.max(0, inp.todayCount ?? 0);
        if (today >= s.maxPerDay) return { ok: false, error: `تم بلوغ الحد اليومي (${arCount(s.maxPerDay, ["ختم واحد", "ختمان", "أختام", "ختمًا"])}) لهذه البطاقة` };
        if (today + n > s.maxPerDay) return { ok: false, error: `الحد الأقصى ${arCount(s.maxPerDay, ["ختم واحد", "ختمان", "أختام", "ختمًا"])} في اليوم — المتبقي اليوم ${s.maxPerDay - today}` };
      }
      const total = Math.max(1, cfg.design.stampCount);
      const milestones = parseMultiRewards(cfg.info.multiRewards, total);
      let stamps = base;
      let avail = st.rewardsAvailable;
      let redeemed = st.rewardsRedeemed;
      let earned = 0;
      for (let k = 0; k < n; k++) {
        stamps++;
        let hit = false;
        if (stamps >= total) {
          stamps = 0;
          hit = true;
        } else if (milestones.includes(stamps)) hit = true;
        if (hit) {
          earned++;
          if (cfg.info.autoRedeem) redeemed++;
          else avail++;
        }
      }
      const nextMilestone = [...milestones, total].find((m) => m > stamps) ?? total;
      const happyNote = happy > 1 ? ` (الساعات السعيدة ×${happy})` : "";
      return {
        ok: true,
        update: { stamps, rewardsAvailable: avail, rewardsRedeemed: redeemed, totalSpend: r2(st.totalSpend + purchase), ...visit },
        kind: "stamp",
        amount: n,
        message: earned
          ? `تمت إضافة ${arCount(n, ["ختم واحد", "ختمين", "أختام", "ختمًا"])}${happyNote} — ${cfg.info.msgReward}${cfg.info.autoRedeem ? " (صُرفت تلقائيًا)" : ""}`
          : renderMessage(cfg.info.msgStamp, nextMilestone - stamps) + happyNote,
        countsAsVisit: true,
      };
    }
    case "reward": {
      if (inp.action === "redeem") {
        const r = s.rewards[inp.rewardIndex ?? 0];
        if (!r) return { ok: false, error: "اختر مكافأة" };
        if (r2(st.points) < r.cost) return { ok: false, error: `النقاط غير كافية (${r.cost} مطلوبة)` };
        return {
          ok: true,
          update: { points: r2(st.points - r.cost), rewardsRedeemed: st.rewardsRedeemed + 1 },
          kind: "redeem",
          amount: r.cost,
          message: `تم استبدال ${r.name}`,
          countsAsVisit: false,
        };
      }
      // two decimals: a float product (12.5 × 1.1) must not leave 13.750000000000002 in the balance
      const pts = Math.round(purchase * s.pointsPerSar * happy * 100) / 100;
      if (pts <= 0) return { ok: false, error: "أدخل مبلغ الشراء" };
      return {
        ok: true,
        update: { points: r2(st.points + pts), totalSpend: r2(st.totalSpend + purchase), ...visit },
        kind: "points",
        amount: pts,
        message: `تمت إضافة ${fmtNum(pts, cfg)} نقطة${happy > 1 ? ` (الساعات السعيدة ×${happy})` : ""}`,
        countsAsVisit: true,
      };
    }
    case "discount": {
      if (purchase <= 0) return { ok: false, error: "أدخل مبلغ الشراء" };
      const pct = currentDiscount(cfg, st.totalSpend);
      return {
        ok: true,
        update: { totalSpend: r2(st.totalSpend + purchase), ...visit },
        kind: "spend",
        amount: pct,
        message: `طبّق خصم ${pct}% — المبلغ بعد الخصم ${fmtSar(purchase * (1 - pct / 100), cfg)}`,
        countsAsVisit: true,
      };
    }
    case "cashback": {
      if (inp.action === "redeem") {
        // the amount comes from the purchase field alone: a body without it must not spend «qty» = 1 SAR (MDE-5)
        const amt = purchase;
        if (amt <= 0) return { ok: false, error: SPEND_AMOUNT_TEXT };
        if (amt > r2(st.balance)) return { ok: false, error: "الرصيد غير كاف" };
        return {
          ok: true,
          update: { balance: r2(st.balance - amt), rewardsRedeemed: st.rewardsRedeemed + 1 },
          kind: "redeem",
          amount: amt,
          message: `تم خصم ${fmtSar(amt, cfg)} من الرصيد`,
          countsAsVisit: false,
        };
      }
      if (purchase <= 0) return { ok: false, error: "أدخل مبلغ الشراء" };
      const cb = r2(((purchase * s.cashbackPercent) / 100) * happy);
      return {
        ok: true,
        update: { balance: r2(st.balance + cb), totalSpend: r2(st.totalSpend + purchase), ...visit },
        kind: "cashback",
        amount: cb,
        message: `أُضيف ${fmtSar(cb, cfg)} استردادًا نقديًا`,
        countsAsVisit: true,
      };
    }
    case "membership": {
      if (inp.action === "redeem") {
        const base = st.expiresAt && new Date(st.expiresAt) > now ? new Date(st.expiresAt) : now;
        const exp = endOfRiyadhDayAfter(base, s.membershipDays);
        return {
          ok: true,
          update: { expiresAt: exp },
          kind: "adjust",
          amount: s.membershipDays,
          message: `تم تجديد العضوية حتى ${fmtDate(exp, cfg)}`,
          countsAsVisit: false,
        };
      }
      return {
        ok: true,
        update: { totalSpend: r2(st.totalSpend + purchase), ...visit },
        kind: "visit",
        amount: 1,
        message: "تم تسجيل الزيارة — العضوية سارية",
        countsAsVisit: true,
      };
    }
    case "gift": {
      if (inp.action === "add") {
        const amt = purchase || qty;
        if (amt <= 0) return { ok: false, error: "أدخل مبلغ الشحن" };
        return {
          ok: true,
          update: { balance: r2(st.balance + amt) },
          kind: "topup",
          amount: amt,
          message: `تم شحن ${fmtSar(amt, cfg)}`,
          countsAsVisit: false,
        };
      }
      // the spend comes from the purchase field alone (MDE-5: a body without it used to deduct «qty» = 1 SAR)
      const amt = purchase;
      if (amt <= 0) return { ok: false, error: SPEND_AMOUNT_TEXT };
      if (amt > r2(st.balance)) return { ok: false, error: "الرصيد غير كاف" };
      return {
        ok: true,
        update: { balance: r2(st.balance - amt), totalSpend: r2(st.totalSpend + amt), ...visit },
        kind: "redeem",
        amount: amt,
        message: `تم خصم ${fmtSar(amt, cfg)} من بطاقة الهدية`,
        countsAsVisit: true,
      };
    }
    case "coupon": {
      if (st.used) return { ok: false, error: "تم استخدام هذا الكوبون من قبل" };
      return {
        ok: true,
        update: { used: true, rewardsRedeemed: 1, totalSpend: r2(st.totalSpend + purchase), ...visit },
        kind: "redeem",
        amount: 1,
        message: `تم استخدام الكوبون: ${s.couponValue}`,
        countsAsVisit: true,
      };
    }
    case "multipass": {
      if (inp.action === "redeem") {
        // a new pack: the visits start again and, with a day-based validity, the pack is valid for its days from
        // now (or from the current end, when it has not passed yet), like a membership renewal (review 2026-12-21,
        // MDE-2: the second pack used to expire on the first pack's date, and an expired pack could not be renewed)
        const update: { visits: number; expiresAt?: Date | null } = { visits: 0 };
        let until = "";
        const expired = !!st.expiresAt && new Date(st.expiresAt) < now;
        // a fixed programme date that passed cannot be renewed into: the pack would stay expired (review R40-C2)
        if (expired && s.expiry.mode === "date") return { ok: false, error: "انتهت صلاحية هذه الباقة بتاريخ ثابت. غيّر تاريخ الانتهاء في إعدادات البطاقة قبل التجديد." };
        // no programme expiry (a link's own limit set the date): the new pack is open-ended
        if (expired && s.expiry.mode !== "days") update.expiresAt = null;
        if (s.expiry.mode === "days" && s.expiry.days > 0) {
          const base = st.expiresAt && new Date(st.expiresAt) > now ? new Date(st.expiresAt) : now;
          const exp = endOfRiyadhDayAfter(base, s.expiry.days);
          update.expiresAt = exp;
          until = ` حتى ${fmtDate(exp, cfg)}`;
        }
        return {
          ok: true,
          update,
          kind: "adjust",
          amount: s.visitsTotal,
          message: `تم تجديد الباقة (${arCount(s.visitsTotal, ["زيارة واحدة", "زيارتان", "زيارات", "زيارة"])})${until}`,
          countsAsVisit: false,
        };
      }
      if (st.visits >= s.visitsTotal) return { ok: false, error: "انتهت زيارات الباقة" };
      return {
        ok: true,
        update: { ...visit, totalSpend: r2(st.totalSpend + purchase) },
        kind: "visit",
        amount: 1,
        message: `تم استخدام زيارة — المتبقي ${s.visitsTotal - st.visits - 1}`,
        countsAsVisit: true,
      };
    }
  }
}
