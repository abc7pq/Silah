import type { CardType } from "./cardTypes";
import type { CardConfig } from "@/lib/cardModel";
import { defaultConfig } from "@/lib/cardModel";
import { SA_INDUSTRY_TEMPLATES, fillBrand } from "./industries-sa";

export { BRAND_TOKEN, fillBrand } from "./industries-sa";

export type Template = {
  key: string;
  title: string;
  business: string;
  type: CardType;
  /** The card config with every {brandName} filled with `brand` (falls back to the generic business word). */
  build: (brand?: string) => CardConfig;
};

export type IndustryTemplate = Template & { category: TemplateCategory; icon: string };

type Over = {
  design?: Partial<CardConfig["design"]>;
  settings?: Partial<CardConfig["settings"]>;
  info?: Partial<CardConfig["info"]>;
};

function t(key: string, title: string, business: string, type: CardType, o: Over): Template {
  return {
    key,
    title,
    business,
    type,
    build: (brand?: string) => {
      const c = defaultConfig(type, title);
      const settings = { ...c.settings, ...o.settings };
      if (o.settings?.rewardName && !o.settings.rewardTiers) settings.rewardTiers = [{ name: o.settings.rewardName, kind: "custom", value: o.settings.rewardValue ?? 0 }];
      const cfg: CardConfig = {
        ...c,
        design: { ...c.design, ...o.design },
        settings,
        info: { ...c.info, ...o.info },
      };
      return fillBrand(cfg, brand, business);
    },
  };
}

/**
 * One showcase template per card type (used by the landing page and the seed — keep exactly one per type).
 * Each card's four slots show four different facts (see passView): the header number, the offer sentence on the
 * strip (design.offerText), and two detail fields. Three of the eight use a light background so the set reads as
 * eight different businesses, not one template.
 */
export const TEMPLATES: Template[] = [
  t("coffee-stamps", "القهوة العاشرة علينا", "مقهى", "stamp", {
    design: { bg: "#2B1A12", stripBg: "#4A2E20", stampBg: "#3A2418", stampOn: "#F59E0B", stampIconOn: "coffee", stampIconOff: "coffee", stripImage: "/samples/coffee.svg", stampCount: 10 },
    settings: { rewardName: "قهوة مجانية", earnMode: "visit", oncePerDay: true },
    info: { description: "اجمع 10 أختام في {brandName} واحصل على قهوة مجانية.", howToEarn: "ختم مع كل زيارة.", rewardDetails: "أي مشروب ساخن بحجم وسط." },
  }),
  t("bakery-coupon", "خصم أول طلب", "مخبز وحلويات", "coupon", {
    // light card: cream background, dark text
    design: { bg: "#FFF4E0", text: "#4A2A0A", stripBg: "#F3D9A8", stampOn: "#B45309", outline: "#B45309", stripImage: "/samples/bakery.svg", offerText: "خصم 20% على أول طلب" },
    settings: { couponValue: "خصم 20% على أول طلب", expiry: { mode: "days", date: "", days: 365 } },
    info: { description: "كوبون ترحيبي من {brandName} لعملائنا الجدد.", rewardDetails: "خصم 20% على أول طلب بحد أدنى 30 ر.س." },
  }),
  t("barber-multipass", "باقة 10 حلاقات", "صالون حلاقة", "multipass", {
    design: { bg: "#111827", stripBg: "#1F2937", stampBg: "#1F2937", stampOn: "#E5E7EB", stampIconOn: "scissors", stampIconOff: "scissors", stripImage: "/samples/barber.svg" },
    settings: { visitsTotal: 10 },
    info: { description: "ادفع مرة واحدة في {brandName} واستمتع بـ10 زيارات.", rewardDetails: "10 حلاقات شعر عادية خلال 6 أشهر." },
  }),
  t("restaurant-points", "نقاط السدرة", "مطعم", "reward", {
    design: { bg: "#14532D", stripBg: "#166534", stampOn: "#FCD34D", stripImage: "/samples/restaurant.svg", offerText: "كل 1 ر.س = 1 نقطة" },
    settings: { pointsPerSar: 1, rewards: [{ name: "حلى مجاني", cost: 150 }, { name: "طبق رئيسي", cost: 400 }] },
    info: { description: "نقطة عن كل ريال تنفقه في {brandName}، استبدلها بأطباقك المفضلة.", rewardDetails: "حلى مجاني عند 150 نقطة، وطبق رئيسي عند 400 نقطة." },
  }),
  t("flowers-cashback", "رصيد الورد", "متجر ورد", "cashback", {
    // light card: blush background, plum text
    design: { bg: "#FDF2F8", text: "#831843", stripBg: "#F9A8D4", stampOn: "#BE185D", outline: "#BE185D", stripImage: "/samples/flowers.svg", offerText: "7% من كل طلب تعود لك رصيدًا" },
    settings: { cashbackPercent: 7 },
    info: { description: "7% من كل باقة من {brandName} تعود رصيدًا في بطاقتك.", rewardDetails: "الرصيد يُستخدم في أي طلب قادم." },
  }),
  t("beauty-discount", "خصمك المتدرّج", "صالون تجميل", "discount", {
    design: { bg: "#4C1D95", stripBg: "#5B21B6", stampOn: "#F5D0FE", stripImage: "/samples/beauty.svg", offerText: "فضي 5% · ذهبي 10% · ماسي 15%" },
    settings: { discountTiers: [{ spend: 0, percent: 5 }, { spend: 800, percent: 10 }, { spend: 2000, percent: 15 }] },
    info: { description: "خصمك في {brandName} يرتفع مع كل زيارة.", rewardDetails: "خصم حتى 15% حسب مجموع مشترياتك." },
  }),
  t("gym-membership", "عضوية نَبض الذهبية", "نادي رياضي", "membership", {
    design: { bg: "#0F172A", stripBg: "#1E293B", stampOn: "#22D3EE", stripImage: "/samples/gym.svg", offerText: "حصص غير محدودة + جلسة مدرب شهريًا" },
    settings: { membershipDays: 30, membershipTier: "ذهبي" },
    info: { description: "دخول غير محدود إلى {brandName} لمدة شهر.", rewardDetails: "دخول غير محدود + حصة تدريب شخصي شهريًا." },
  }),
  t("spa-gift", "بطاقة هدية السبا", "سبا ومساج", "gift", {
    // light card: mint background, deep teal text
    design: { bg: "#ECFDF5", text: "#134E4A", stripBg: "#99F6E4", stampOn: "#0F766E", outline: "#0F766E", stripImage: "/samples/spa.svg" },
    settings: { giftBalance: 250, giftFrom: "نورة", giftMessage: "كل عام وأنت بخير", expiry: { mode: "days", date: "", days: 365 } },
    info: { description: "قدّم لمن تحب هدية: لحظة استرخاء في {brandName}.", rewardDetails: "رصيد 250 ر.س لأي جلسة أو منتج." },
  }),
];

// --------------------------------------------------------------------------------------------
// Industry gallery (Cards › Templates). Each opens the builder prefilled.
// Strips: our own SVGs in /public/samples (8 illustrated + generated tpl-*.svg patterns).
// --------------------------------------------------------------------------------------------
export const TEMPLATE_CATEGORIES = [
  ["all", "الكل"],
  ["food", "طعام ومشروبات"],
  ["beauty", "جمال وعناية"],
  ["health", "صحة ولياقة"],
  ["services", "خدمات"],
  ["home", "خدمات منزلية"],
  ["retail", "تجزئة"],
  ["leisure", "ترفيه وتعليم"],
  ["outdoor", "رحلات وتخييم"],
] as const;
export type TemplateCategory = Exclude<(typeof TEMPLATE_CATEGORIES)[number][0], "all">;

type Row = [
  key: string,
  business: string,
  category: TemplateCategory,
  type: CardType,
  title: string,
  icon: string,
  bg: string,
  accent: string,
  reward: string,
  strip?: string, // existing illustrated sample, otherwise /samples/tpl-{key}.svg
];

/** [key, business, category, type, card title, stamp icon, card bg, accent, reward] */
export const INDUSTRY_ROWS: Row[] = [
  ["cafe", "مقهى", "food", "stamp", "القهوة العاشرة علينا", "coffee", "#2B1A12", "#F59E0B", "قهوة مجانية بأي حجم", "coffee"],
  ["bakery", "مخبز", "food", "stamp", "مخبوزاتك المفضلة", "croissant", "#7C4A12", "#FDE68A", "معجنات مجانية", "bakery"],
  ["restaurant", "مطعم", "food", "stamp", "وجبتك العاشرة علينا", "star", "#14532D", "#FCD34D", "طبق رئيسي مجاني", "restaurant"],
  ["pizza", "مطعم بيتزا", "food", "stamp", "بيتزا مجانية", "pizza", "#7F1D1D", "#FBBF24", "بيتزا وسط مجانية"],
  ["burger", "برجر", "food", "stamp", "برجر الولاء", "burger", "#431407", "#FB923C", "برجر كلاسيك مجاني"],
  ["juice", "محل عصائر", "food", "stamp", "عصيرك الطازج", "juice", "#166534", "#FDE047", "عصير طازج مجاني"],
  ["icecream", "آيس كريم", "food", "stamp", "كرة مجانية", "icecream", "#9D174D", "#FBCFE8", "كوب آيس كريم مجاني"],
  ["sweets", "حلويات", "food", "stamp", "حلاكم علينا", "cake", "#581C87", "#F0ABFC", "قطعة حلى مجانية"],
  ["donuts", "دونات", "food", "stamp", "علبة الدونات", "donut", "#BE185D", "#FDE68A", "دونات مجانية"],
  ["karak", "شاي وكرك", "food", "stamp", "كوب الكرك العاشر", "tea", "#78350F", "#FCD34D", "كرك مجاني"],
  ["seafood", "مأكولات بحرية", "food", "stamp", "صيد اليوم", "fish", "#0C4A6E", "#7DD3FC", "طبق سمك مجاني"],
  ["healthy", "مطعم صحي", "food", "stamp", "وجبتك الصحية", "salad", "#14532D", "#86EFAC", "سلطة مجانية"],
  ["shawarma", "شاورما", "food", "stamp", "ساندويتش الولاء", "bread", "#7C2D12", "#FDBA74", "ساندويتش شاورما مجاني"],
  ["dates", "تمور وشوكولاتة", "food", "cashback", "رصيد التمور", "gift", "#422006", "#EAB308", "5% رصيد من كل طلب"],
  ["barber", "صالون حلاقة", "beauty", "stamp", "الحلاقة العاشرة علينا", "scissors", "#111827", "#E5E7EB", "حلاقة مجانية", "barber"],
  ["salon", "صالون تجميل", "beauty", "stamp", "جمالك يستحق", "lipstick", "#4C1D95", "#F5D0FE", "تسريحة مجانية", "beauty"],
  ["nails", "عناية بالأظافر", "beauty", "stamp", "مانيكير مجاني", "polish", "#831843", "#F9A8D4", "مانيكير مجاني"],
  ["spa", "سبا ومساج", "beauty", "stamp", "لحظة استرخاء", "lotus", "#134E4A", "#99F6E4", "جلسة مساج 30 دقيقة", "spa"],
  ["perfume", "عطور", "beauty", "discount", "عميل العطور المميز", "diamond", "#1E1B4B", "#C4B5FD", "خصم حتى 15%"],
  ["skincare", "عناية بالبشرة", "beauty", "stamp", "بشرة نضرة", "drop", "#9F1239", "#FECDD3", "جلسة تنظيف بشرة"],
  ["gym", "نادي رياضي", "health", "membership", "عضوية النادي", "dumbbell", "#0F172A", "#22D3EE", "دخول غير محدود", "gym"],
  ["yoga", "استوديو يوغا", "health", "multipass", "باقة 10 جلسات", "lotus", "#3B0764", "#E9D5FF", "10 جلسات يوغا"],
  ["dental", "عيادة أسنان", "health", "stamp", "ابتسامتك أولا", "tooth", "#0E7490", "#CFFAFE", "تنظيف أسنان مجاني"],
  ["pharmacy", "صيدلية", "health", "cashback", "رصيد الصحة", "pill", "#065F46", "#6EE7B7", "3% رصيد من كل فاتورة"],
  ["optics", "نظارات", "health", "discount", "نادي النظارات", "glasses", "#1E3A8A", "#93C5FD", "خصم حتى 20%"],
  ["cycling", "دراجات", "health", "stamp", "جولتك المجانية", "bike", "#365314", "#BEF264", "ساعة تأجير مجانية"],
  ["physio", "علاج طبيعي", "health", "multipass", "باقة العلاج", "heart", "#164E63", "#A5F3FC", "8 جلسات علاج"],
  ["carwash", "مغسلة سيارات", "services", "stamp", "الغسلة العاشرة علينا", "car", "#0C4A6E", "#38BDF8", "غسيل خارجي مجاني"],
  ["laundry", "مغسلة ملابس", "home", "stamp", "غسلتك العاشرة علينا", "shirt", "#1E3A8A", "#BFDBFE", "كي 5 قطع مجانًا"],
  ["dryclean", "تنظيف جاف", "services", "stamp", "نظافة مضمونة", "hanger", "#312E81", "#C7D2FE", "تنظيف بدلة مجانًا"],
  ["autoservice", "صيانة سيارات", "services", "stamp", "صيانتك الدورية", "wrench", "#18181B", "#FACC15", "تغيير زيت مجاني"],
  ["fuel", "محطة وقود", "services", "cashback", "رصيد المحطة", "fuel", "#7F1D1D", "#FCA5A5", "2% رصيد من كل تعبئة"],
  ["petshop", "متجر حيوانات أليفة", "services", "stamp", "أصدقاؤك الأليفون", "paw", "#713F12", "#FDE68A", "كيس طعام صغير مجاني"],
  ["vet", "عيادة بيطرية", "services", "stamp", "صحة حيوانك الأليف", "paw", "#115E59", "#5EEAD4", "فحص دوري مجاني"],
  ["photo", "استوديو تصوير", "services", "coupon", "جلستك الأولى", "camera", "#27272A", "#F4F4F5", "خصم 30% على أول جلسة"],
  ["phonefix", "صيانة جوالات", "services", "stamp", "صيانة أسرع", "bolt", "#1E293B", "#FDE047", "حماية شاشة مجانية"],
  ["cleaning", "تنظيف منازل", "home", "multipass", "باقة 4 زيارات", "home", "#0F766E", "#99F6E4", "4 زيارات تنظيف"],
  ["tailor", "خياط", "services", "stamp", "تفصيلك المميز", "scissors", "#3F3F46", "#FCD34D", "تعديل قطعة مجانًا"],
  ["flowers", "متجر ورد", "retail", "stamp", "باقتك المجانية", "flower", "#831843", "#FBCFE8", "باقة ورد صغيرة", "flowers"],
  ["books", "مكتبة", "retail", "stamp", "القارئ المميز", "book", "#3F2A1D", "#FCD34D", "كتاب مجاني حتى 50 ر.س"],
  ["boutique", "أزياء", "retail", "discount", "نادي الأناقة", "bag", "#1C1917", "#FDA4AF", "خصم حتى 15%"],
  ["grocery", "بقالة", "retail", "cashback", "رصيد البقالة", "leaf", "#14532D", "#BBF7D0", "2% رصيد من كل فاتورة"],
  ["jewelry", "مجوهرات", "retail", "gift", "بطاقة هدية المجوهرات", "diamond", "#0A0A0A", "#FDE68A", "رصيد هدية 500 ر.س"],
  ["toys", "ألعاب أطفال", "retail", "stamp", "لعبة مجانية", "game", "#1D4ED8", "#FDE047", "لعبة حتى 40 ر.س"],
  ["gifts", "هدايا", "retail", "gift", "هدية لمن تحب", "gift", "#6B21A8", "#F0ABFC", "رصيد هدية 200 ر.س"],
  ["cinema", "سينما", "leisure", "stamp", "تذكرتك المجانية", "film", "#18181B", "#F87171", "تذكرة فيلم مجانية"],
  ["gaming", "صالة ألعاب", "leisure", "stamp", "ساعة لعب مجانية", "game", "#2E1065", "#A78BFA", "ساعة لعب مجانية"],
  ["music", "مدرسة موسيقى", "leisure", "multipass", "باقة الدروس", "music", "#1E1B4B", "#FDE68A", "8 دروس موسيقى"],
  ["art", "مرسم ودورات فنية", "leisure", "stamp", "ورشتك المجانية", "palette", "#7C2D12", "#FED7AA", "ورشة رسم مجانية"],
  ["kids", "منطقة ألعاب أطفال", "leisure", "stamp", "مرح بلا حدود", "smile", "#0369A1", "#FDE047", "دخول مجاني"],
  ["hotel", "فندق وشقق", "outdoor", "reward", "نقاط الإقامة", "key", "#172554", "#FCD34D", "ليلة مجانية عند 1000 نقطة"],
  ["travel", "سفر وسياحة", "outdoor", "cashback", "رصيد الرحلات", "plane", "#0C4A6E", "#7DD3FC", "3% رصيد من كل حجز"],
];

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt))));
  const r = f((n >> 16) & 255),
    g = f((n >> 8) & 255),
    b = f(n & 255);
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
}

// {brandName} is filled with the merchant's company name when the template is applied (see fillBrand).
const DESC: Record<CardType, (r: Row) => string> = {
  stamp: (r) => `اجمع 10 أختام في {brandName} واحصل على ${r[8]}.`,
  reward: (r) => `اكسب نقطة عن كل ريال تنفقه في {brandName} واستبدل نقاطك: ${r[8]}.`,
  membership: (r) => `عضوية {brandName} الشهرية تمنحك ${r[8]}.`,
  discount: (r) => `خصم {brandName} يرتفع مع مجموع مشترياتك — ${r[8]}.`,
  cashback: (r) => `${r[8]} يُضاف إلى بطاقتك ويُستخدم في زيارتك القادمة إلى {brandName}.`,
  coupon: (r) => `عرض ترحيبي من {brandName} لعملائنا الجدد: ${r[8]}.`,
  multipass: (r) => `ادفع مرة واحدة في {brandName} واحصل على ${r[8]}.`,
  // no amount in the text: the real balance is a live number on the card, the join headline must not promise 500 (QA 2026-12-20 SIL-09)
  gift: () => `قدّم لمن تحب هدية من {brandName}: رصيد يُخصم من مشترياته مع كل زيارة.`,
};

/** The strip / details line of a gift template: no fixed amount (the balance is live; QA 2026-12-20 SIL-09). */
export const GIFT_DETAILS = "بطاقة هدية من {brandName}: يُخصم رصيدها من مشترياتك حتى ينتهي.";

function industry(r: Row): IndustryTemplate {
  const [key, business, category, type, title, icon, bg, accent, reward, strip] = r;
  const base = t(`ind-${key}`, title, business, type, {
    design: {
      bg,
      stripBg: shade(bg, 0.18),
      stampBg: shade(bg, -0.25),
      outline: shade(accent, 0.3),
      stampOn: accent,
      stampOff: shade(bg, 0.55),
      stampIconOn: icon,
      stampIconOff: icon,
      stripImage: strip ? `/samples/${strip}.svg` : `/samples/tpl-${key}.svg`,
      stampCount: 10,
    },
    settings: {
      rewardName: type === "gift" ? "رصيد هدية" : reward,
      ...(type === "multipass" ? { visitsTotal: Number(reward.match(/\d+/)?.[0]) || 10 } : {}),
      ...(type === "cashback" ? { cashbackPercent: Number(reward.match(/\d+/)?.[0]) || 5 } : {}),
      ...(type === "gift" ? { giftBalance: Number(reward.match(/\d+/)?.[0]) || 200 } : {}),
      // a coupon must close: valid 30 days from issue (validateConfig requires an end)
      ...(type === "coupon" ? { couponValue: reward, expiry: { mode: "days" as const, date: "", days: 30 } } : {}),
      ...(type === "membership" ? { membershipTier: "ذهبي" } : {}),
      ...(type === "reward" ? { rewards: [{ name: "مكافأة صغيرة", cost: 300 }, { name: reward.split(" عند")[0], cost: 1000 }] } : {}),
    },
    info: { description: DESC[type](r), rewardDetails: type === "gift" ? GIFT_DETAILS : reward, msgReward: "مبروك! مكافأتك من {brandName} جاهزة." },
  });
  return { ...base, category, icon };
}

export const INDUSTRY_TEMPLATES: IndustryTemplate[] = [...INDUSTRY_ROWS.map(industry), ...SA_INDUSTRY_TEMPLATES];

/** Sign-up / onboarding business type → template gallery category ("all" when unknown or "أخرى"). */
const TYPE_CATEGORY: Record<string, TemplateCategory> = {
  "مقهى": "food",
  "مطعم": "food",
  "مخبز وحلويات": "food",
  "صالون حلاقة": "beauty",
  "صالون تجميل": "beauty",
  "سبا ومساج": "beauty",
  "متجر ورد": "retail",
  "نادي رياضي": "health",
  "متجر تجزئة": "retail",
  "عيادة": "health",
  "مغسلة سيارات": "services",
};
export function categoryForBusiness(type: string | null | undefined): TemplateCategory | "all" {
  const t = String(type ?? "").trim();
  if (!t) return "all";
  if (TYPE_CATEGORY[t]) return TYPE_CATEGORY[t];
  // a free-text type that names a template's business ("مطعم مندي", "صيدلية" …)
  const hit = INDUSTRY_TEMPLATES.find((x) => x.business === t) ?? INDUSTRY_TEMPLATES.find((x) => t.includes(x.business) || x.business.includes(t));
  return hit?.category ?? "all";
}

/** Hand-picked best matches for the sign-up business types (shown first in the gallery). */
const TYPE_PICKS: Record<string, string[]> = {
  "مقهى": ["cafe", "specialty", "karak", "roastery"],
  "مطعم": ["restaurant", "mandi", "grills", "burger", "shawarma"],
  "مخبز وحلويات": ["bakery", "samoli", "sweets", "kunafa", "donuts"],
  "صالون حلاقة": ["barber", "menspa"],
  "صالون تجميل": ["salon", "nails", "lashes", "henna", "makeup"],
  "سبا ومساج": ["spa", "menspa", "hammam"],
  "متجر ورد": ["flowers", "gifts"],
  "نادي رياضي": ["gym", "ladiesgym", "yoga", "padel"],
  "متجر تجزئة": ["grocery", "boutique", "mobiles"],
  "عيادة": ["dental", "physio", "lab", "nutrition"],
  "مغسلة سيارات": ["carwash", "detailing"],
};

/** Template keys that best match a business type (shown first in the gallery). */
export function templatesForBusiness(type: string | null | undefined): string[] {
  const t = String(type ?? "").trim();
  if (!t) return [];
  if (TYPE_PICKS[t]) return TYPE_PICKS[t].map((k) => `ind-${k}`);
  const first = t.split(/\s+/)[0];
  return INDUSTRY_TEMPLATES.filter((x) => x.business === t || x.business.includes(first) || t.includes(x.business)).map((x) => x.key);
}

export function getTemplate(key: string | null | undefined): Template | undefined {
  if (!key) return undefined;
  return TEMPLATES.find((x) => x.key === key) ?? INDUSTRY_TEMPLATES.find((x) => x.key === key);
}
