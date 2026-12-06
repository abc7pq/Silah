// Pricing is NOT decided yet. Every plan price and limit lives here, in one place.
// Prices are placeholder SAR amounts per month. Change them here and the landing page,
// settings page and limit checks all follow.

export type PlanId = "start" | "grow" | "business";

export type Plan = {
  id: PlanId;
  name: string; // Arabic display name
  nameEn: string;
  tagline: string;
  priceMonthly: number; // SAR / month, billed monthly
  priceYearly: number; // SAR / month, billed yearly
  limits: { cards: number; scanners: number; locations: number };
  features: FeatureKey[]; // keys from FEATURE_LIST that are included
};

export const CURRENCY = "ر.س";
/** The SAR prices below are placeholders until the owner decides; every price shown carries the «سعر مبدئي» note. */
export const PRICES_ARE_PLACEHOLDER = true;
export const PLACEHOLDER_NOTE = "سعر مبدئي";
export const TRIAL_DAYS = 14;
/** Plan used during the free trial, so the merchant can try everything. */
export const TRIAL_PLAN: PlanId = "business";

export type FeatureKey = "unlimited_customers" | "unlimited_push" | "reviews" | "custom_fields" | "referral" | "auto_push" | "custom_push" | "api" | "staff_roles";

/** Same order and split as the reference's ⊕/⊖ lists (Start → Grow → Business). */
export const FEATURE_LIST: { key: FeatureKey; label: string }[] = [
  { key: "unlimited_customers", label: "عملاء بلا حدود" },
  { key: "unlimited_push", label: "إشعارات مجانية بلا حدود" },
  { key: "reviews", label: "جمع التقييمات" },
  { key: "custom_fields", label: "أسماء حقول مخصصة على البطاقة" },
  { key: "referral", label: "برنامج الإحالة" },
  { key: "auto_push", label: "4 إشعارات تلقائية جاهزة" },
  { key: "custom_push", label: "منشئ الإشعارات التلقائية المخصصة" },
  { key: "api", label: "واجهة API" },
  { key: "staff_roles", label: "صلاحيات مخصصة لكل موظف" },
];

export const PLANS: Plan[] = [
  {
    id: "start",
    name: "البداية",
    nameEn: "Start",
    tagline: "للمشاريع الصغيرة التي تخطط للنمو",
    priceMonthly: 59,
    priceYearly: 49,
    limits: { cards: 1, scanners: 1, locations: 1 },
    features: ["unlimited_customers", "unlimited_push", "reviews"],
  },
  {
    id: "grow",
    name: "النمو",
    nameEn: "Grow",
    tagline: "للمشاريع التي لديها أكثر من نقطة بيع",
    priceMonthly: 119,
    priceYearly: 99,
    limits: { cards: 3, scanners: 10, locations: 3 },
    features: ["unlimited_customers", "unlimited_push", "reviews", "custom_fields", "referral", "auto_push"],
  },
  {
    id: "business",
    name: "الأعمال",
    nameEn: "Business",
    tagline: "للمشاريع التي تريد الريادة في سوقها",
    priceMonthly: 229,
    priceYearly: 189,
    limits: { cards: 10, scanners: 50, locations: 10 },
    features: FEATURE_LIST.map((f) => f.key),
  },
];

/** The largest yearly saving across plans, rounded DOWN so «وفّر حتى N%» never promises more than any plan saves (189 vs 229 = 17.47% → 17%). */
export function maxYearlySaving(): number {
  return Math.floor(Math.max(...PLANS.map((p) => (1 - p.priceYearly / p.priceMonthly) * 100)));
}

export function getPlan(id: string | null | undefined): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[PLANS.length - 1];
}

/** The cheapest plan that includes a feature (for the «متاحة في باقة …» upgrade prompt). */
export function minPlanFor(feature: FeatureKey): Plan {
  return PLANS.find((p) => p.features.includes(feature)) ?? PLANS[PLANS.length - 1];
}

export function featureLabel(feature: FeatureKey): string {
  return FEATURE_LIST.find((f) => f.key === feature)?.label ?? feature;
}

/**
 * Arabic upgrade prompt naming the plan that unlocks a feature:
 * «ميزة «برنامج الإحالة» متاحة في باقة النمو وما فوقها. انتقل إليها من الإعدادات ← الباقة لتفعيلها.»
 * Pure: safe in client components.
 */
export function lockedMessage(feature: FeatureKey) {
  const p = minPlanFor(feature);
  const top = p.id === PLANS[PLANS.length - 1].id;
  return `ميزة «${featureLabel(feature)}» متاحة في باقة ${p.name}${top ? "" : " وما فوقها"}. انتقل إليها من الإعدادات ← الباقة لتفعيلها.`;
}

/* ---------- plan limits (active cards / scanner logins / geo-push addresses) ---------- */
export type LimitKind = keyof Plan["limits"];

const LIMIT_NOUN: Record<LimitKind, [string, string, string, string]> = {
  cards: ["بطاقة نشطة واحدة", "بطاقتان نشطتان", "بطاقات نشطة", "بطاقة نشطة"],
  scanners: ["حساب واحد للماسح", "حسابان للماسح", "حسابات للماسح", "حسابًا للماسح"],
  locations: ["موقع واحد", "موقعان", "مواقع", "موقعًا"],
};

/** «بطاقة نشطة واحدة» / «3 بطاقات نشطة» / «50 حسابًا للماسح». Pure: safe in client components. */
export function limitText(kind: LimitKind, n: number) {
  const [one, two, few, many] = LIMIT_NOUN[kind];
  if (n === 1) return one;
  if (n === 2) return two;
  const k = n % 100;
  return `${n} ${k >= 3 && k <= 10 ? few : many}`;
}

/** The cheapest plan with a higher limit than `current` (null on the top plan). */
export function nextPlanForLimit(kind: LimitKind, current: Plan): Plan | null {
  return PLANS.find((p) => p.limits[kind] > current.limits[kind]) ?? null;
}

/**
 * Arabic refusal when a plan limit is reached, naming the plan that raises it:
 * «باقة البداية تسمح ببطاقة نشطة واحدة. أوقف بطاقة أخرى أو انتقل إلى باقة النمو (حتى 3 بطاقات نشطة).»
 */
export function limitMessage(kind: LimitKind, current: Plan) {
  const n = current.limits[kind];
  const head =
    kind === "cards"
      ? `باقة ${current.name} تسمح ${n === 1 ? "ببطاقة نشطة واحدة" : `بـ${limitText(kind, n)}`}. أوقف بطاقة أخرى أو`
      : `وصلت إلى حد ${kind === "scanners" ? "حسابات الماسح" : "المواقع"} في باقة ${current.name} (${limitText(kind, n)}).`;
  const next = nextPlanForLimit(kind, current);
  if (!next) return kind === "cards" ? `${head} تواصل معنا إن احتجت أكثر.` : `${head} هذا أعلى حد متاح، تواصل معنا إن احتجت أكثر.`;
  return kind === "cards"
    ? `${head} انتقل إلى باقة ${next.name} (حتى ${limitText(kind, next.limits[kind])}).`
    : `${head} انتقل إلى باقة ${next.name} لتصل إلى ${limitText(kind, next.limits[kind])}.`;
}
