// Silah's price and plan, in one place (round 20, owner 2026-12-13): ONE plan with every feature, no limits shown,
// 69.99 SAR a month or 499.99 SAR a year. The price is final (nothing is added on top). Change it here and the landing
// page, the settings page, the subscribe form, /admin and the terms all follow.

export type PlanId = "full";

export type Plan = {
  id: PlanId;
  name: string; // Arabic display name
  nameEn: string;
  tagline: string;
  priceMonthly: number; // SAR for one month
  priceYearly: number; // SAR for one year (paid at once)
  limits: { cards: number; scanners: number; locations: number };
  features: FeatureKey[];
};

export const CURRENCY = "ر.س";
export const TRIAL_DAYS = 14;

/**
 * Fair use, not a product limit: the plan is «بلا حدود» and no screen shows a number. These only stop runaway use
 * (a script creating cards in a loop); a real business never meets them. Apple Wallet itself shows at most 10
 * locations on one pass (lib/wallet/locations.ts), whatever this number is.
 */
export const FAIR_USE = 1000;

/** Still read by the gates (lib/limits.ts): every key is included; a locked account has none (lib/access.ts). */
export type FeatureKey = "unlimited_customers" | "unlimited_push" | "reviews" | "custom_fields" | "referral" | "auto_push" | "custom_push" | "staff_roles";
export const FEATURE_KEYS: FeatureKey[] = ["unlimited_customers", "unlimited_push", "reviews", "custom_fields", "referral", "auto_push", "custom_push", "staff_roles"];

/** What the plan includes, as the landing page and the settings page list it. Only things that work today. */
export const PLAN_INCLUDES: string[] = [
  "بطاقات ولاء بلا حدود (8 أنواع و118 قالبًا)",
  "Apple Wallet وGoogle Wallet وبطاقة ويب",
  "عملاء بلا حدود",
  "إشعارات مجانية بلا حدود",
  "فروع ومواقع بلا حدود",
  "حسابات الماسح للموظفين بلا حدود، بصلاحيات لكل موظف",
  "رسائل تلقائية جاهزة ومنشئ رسائل تلقائية مخصص",
  "برنامج الإحالة وبطاقات الهدية",
  "جمع التقييمات وأعياد الميلاد والمناسبات",
  "التقارير وتصدير العملاء واستيرادهم",
];

export const PLAN: Plan = {
  id: "full",
  name: "الباقة الكاملة",
  nameEn: "Full",
  tagline: "كل المزايا بلا حدود، بسعر واحد",
  priceMonthly: 69.99,
  priceYearly: 499.99,
  limits: { cards: FAIR_USE, scanners: FAIR_USE, locations: FAIR_USE },
  features: [...FEATURE_KEYS],
};
export const PLANS: Plan[] = [PLAN];
/** The trial runs on the same plan: every feature. */
export const TRIAL_PLAN: PlanId = "full";

/** Every stored plan id (old rows said start / grow / business) is the one plan. */
export function getPlan(id?: string | null): Plan {
  void id;
  return PLAN;
}

/** «69.99» (always two decimals, Latin digits). */
export const fmtPrice = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** The yearly price per month, two decimals: 499.99 / 12 = 41.67. */
export const yearlyPerMonth = (p: Plan = PLAN) => Math.round((p.priceYearly / 12) * 100) / 100;
/** What a year costs paid monthly. */
export const monthlyForYear = (p: Plan = PLAN) => Math.round(p.priceMonthly * 12 * 100) / 100;
/** The yearly saving, rounded DOWN so «وفّر N%» never promises more than it saves (499.99 vs 839.88 → 40%). */
export function yearlySaving(p: Plan = PLAN): number {
  return Math.floor((1 - p.priceYearly / monthlyForYear(p)) * 100);
}

/** The message a locked account sees where a feature or a limit refuses (an active account never meets one). */
export const LOCKED_MESSAGE = "حسابك متوقف حاليًا. اشترك من الإعدادات ← الاشتراك لتعود كل المزايا.";

export function lockedMessage(feature?: FeatureKey) {
  void feature;
  return LOCKED_MESSAGE;
}

export type LimitKind = keyof Plan["limits"];

/** Refusal when a limit is reached: the locked account (limit 0), or the fair-use ceiling (contact us). */
export function limitMessage(kind: LimitKind, current: Plan) {
  if (current.limits[kind] <= 0) return LOCKED_MESSAGE;
  const what = kind === "cards" ? "البطاقات النشطة" : kind === "scanners" ? "حسابات الماسح" : "المواقع";
  return `وصلت إلى حد الاستخدام العادل لـ${what} (${current.limits[kind].toLocaleString("en-US")}). تواصل معنا إن احتجت أكثر.`;
}
