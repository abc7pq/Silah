/**
 * Customer source (UTM `source`) → Arabic label, from docs/GLOSSARY-AR.md («Customer sources»).
 * The ONE place for this mapping: customers table, profile, filters/segments chips and the CSV export.
 * Unknown values are shown as they are; the raw value always stays available (tooltip / export column).
 * Client-safe (no server imports).
 */
const LABELS: Record<string, string> = {
  referral: "إحالة",
  ref: "إحالة",
  google: "جوجل",
  qr: "رمز QR",
  qrcode: "رمز QR",
  instagram: "إنستقرام",
  snapchat: "سناب شات",
  tiktok: "تيك توك",
  x: "إكس",
  twitter: "إكس",
  whatsapp: "واتساب",
  facebook: "فيسبوك",
  website: "الموقع الإلكتروني",
  site: "الموقع الإلكتروني",
  store: "المتجر",
  shop: "المتجر",
  direct: "رابط مباشر",
  "(none)": "رابط مباشر",
  none: "رابط مباشر",
};

const norm = (raw: string) => raw.trim().toLowerCase().replace(/[\s_-]+/g, "");

/** Arabic label of a raw source ("google" → «جوجل»); unknown → the raw value; empty → "". */
export function sourceLabel(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  return LABELS[norm(v)] ?? LABELS[v.toLowerCase()] ?? v;
}

/** True when the raw value has a glossary label (so a tooltip with the raw value is useful). */
export const isKnownSource = (raw: string | null | undefined) => !!raw && sourceLabel(raw) !== raw.trim();

/** Raw values listed in the glossary (one per label), for filter suggestions. */
export const GLOSSARY_SOURCES = ["referral", "google", "qr", "instagram", "snapchat", "tiktok", "x", "whatsapp", "facebook", "website", "store", "direct"];

/** Tooltip text: «المصدر: google · الوسيط: cpc · الحملة: summer» (only the parts that exist). */
export function sourceTooltip(source: string, medium = "", campaign = "") {
  return [source && `المصدر: ${source}`, medium && `الوسيط: ${medium}`, campaign && `الحملة: ${campaign}`].filter(Boolean).join(" · ");
}
