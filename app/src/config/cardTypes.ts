export type CardType =
  | "stamp"
  | "reward"
  | "membership"
  | "discount"
  | "cashback"
  | "coupon"
  | "multipass"
  | "gift";

/** Card types the kiosk can record (one tap, nothing to type). The kiosk screen and the server use the same list
 *  (review 2026-12-19, L5). */
export const KIOSK_CARD_TYPES: readonly CardType[] = ["stamp", "multipass", "membership"];

/** What the type does for the merchant: keeps customers coming back, brings new ones, or is paid up front. */
export type CardGroup = "retention" | "acquisition" | "prepaid";

export type CardTypeInfo = {
  id: CardType;
  /** The one short name used everywhere: landing page, templates gallery, builder, dashboard, scanner. */
  name: string;
  /** @deprecated same as `name`; kept for older imports. */
  showcaseName: string;
  icon: string;
  group: CardGroup;
  description: string;
  sample: string; // /samples/*.svg strip image
};

const T = (id: CardType, name: string, icon: string, group: CardGroup, description: string, sample: string): CardTypeInfo => ({ id, name, showcaseName: name, icon, group, description, sample: `/samples/${sample}.svg` });

export const CARD_TYPES: CardTypeInfo[] = [
  T("stamp", "الأختام", "stamp", "retention", "ختم مع كل زيارة أو مبلغ شراء، وعند اكتمال الأختام يحصل العميل على مكافأته.", "coffee"),
  T("reward", "النقاط", "crown", "retention", "نقطة مقابل كل ريال، يستبدلها العميل بمكافآت تحددها أنت بتكلفة نقاط مختلفة.", "restaurant"),
  T("membership", "العضوية", "mgr", "retention", "اشتراك بمدة محددة يجدّده الموظف من الماسح، يناسب الأندية الرياضية والخدمات المتكررة.", "gym"),
  T("discount", "الخصم المتدرّج", "pct", "retention", "نسبة خصم ترتفع كلما زاد مجموع مشتريات العميل.", "beauty"),
  T("cashback", "الاسترداد النقدي", "coin", "retention", "نسبة من كل عملية شراء تعود رصيدًا في بطاقة العميل يستخدمه في زيارته القادمة.", "flowers"),
  T("coupon", "الكوبون", "ticket", "acquisition", "عرض لمرة واحدة لجذب عميل جديد عبر رمز QR أو إعلان.", "bakery"),
  T("multipass", "الباقة المسبقة", "pass", "prepaid", "زيارات مدفوعة مقدمًا تُخصم مع كل مسح؛ دخل مضمون وعميل ملتزم بالعودة.", "barber"),
  T("gift", "الهدية", "gift", "acquisition", "رصيد يهديه العميل لمن يحب، ويُخصم منه عند كل شراء.", "spa"),
];

export function cardTypeInfo(id: string): CardTypeInfo {
  return CARD_TYPES.find((t) => t.id === id) ?? CARD_TYPES[0];
}

export const BUSINESS_TYPES = [
  "مقهى",
  "مطعم",
  "مخبز وحلويات",
  "صالون حلاقة",
  "صالون تجميل",
  "سبا ومساج",
  "متجر ورد",
  "نادي رياضي",
  "متجر تجزئة",
  "عيادة",
  "مغسلة سيارات",
  "أخرى",
];

/** A business type from the list, else `fallback` (QA 2026-12-08: «cafe» sent through the API was stored as is). */
export function cleanBusinessType(v: unknown, fallback = ""): string {
  const s = String(v ?? "").trim();
  return (BUSINESS_TYPES as readonly string[]).includes(s) ? s : fallback;
}

export const STAMP_ICONS = ["coffee", "star", "heart", "check", "cup", "scissors", "flower", "croissant", "dumbbell", "leaf", "gift", "crown"];

/** The badge shown above a type's name (landing showcase, templates gallery, builder): one of three, never two on one card. */
export const GROUP_BADGE: Record<CardGroup, { label: string; cls: string; bd: string }> = {
  retention: { label: "يعزّز الولاء", cls: "bg-ok-soft text-ok", bd: "bd-ok" },
  acquisition: { label: "يجذب عملاء جدد", cls: "bg-blue-50 text-info", bd: "bd-bl" },
  prepaid: { label: "دخل مقدّم", cls: "bg-amber-soft text-amber-800", bd: "bd-am" },
};
