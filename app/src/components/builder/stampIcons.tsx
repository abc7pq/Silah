// Stamp icon library (inline SVG, 24×24 stroke icons) + <StampIcon/> renderer.
// A stamp icon value is either a library name, a name from the shared <Icon/> set, or a data URL (uploaded PNG).
import { Icon } from "@/components/Icon";

type Lib = Record<string, { label: string; kw: string; svg: string }>;

export const STAMP_LIBRARY: Lib = {
  pizza: { label: "بيتزا", kw: "pizza food مطعم", svg: '<path d="M12 3 4 19q8 3.5 16 0z"/><circle cx="10" cy="13" r="1.1"/><circle cx="14" cy="15.5" r="1.1"/><circle cx="12" cy="9" r=".9"/>' },
  burger: { label: "برجر", kw: "burger food وجبات", svg: '<path d="M4 10a8 6 0 0 1 16 0z"/><path d="M3.5 13.5h17"/><path d="M4 17h16v.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"/>' },
  icecream: { label: "آيس كريم", kw: "ice cream dessert حلويات", svg: '<path d="M7 10a5 5 0 0 1 10 0"/><path d="M6.5 10h11L12 22z"/>' },
  cake: { label: "كعكة", kw: "cake bakery حلويات مخبز", svg: '<path d="M4 21h16v-8H4z"/><path d="M4 16c2 1.5 4-1.5 6 0s4-1.5 6 0 4-1.5 4 0"/><path d="M12 13V9"/><path d="M12 6.5c.8-.8.8-1.7 0-2.5-.8.8-.8 1.7 0 2.5z"/>' },
  donut: { label: "دونات", kw: "donut dessert حلويات", svg: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M8 6.5l1 .5M15 6l.8.8M17.5 11l.8-.3M6 12.5l-.8.3M9 17l.6.8M15 17.5l.7-.6"/>' },
  juice: { label: "عصير", kw: "juice drink مشروبات", svg: '<path d="M7 7h10l-1.3 14H8.3z"/><path d="M12 7l2-5h3"/><path d="M7.5 12h9"/>' },
  tea: { label: "شاي", kw: "tea cup مشروب", svg: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3c-1 1 1 2 0 3M12 3c-1 1 1 2 0 3"/>' },
  bread: { label: "خبز", kw: "bread bakery مخبز", svg: '<path d="M6 11.5A4 4 0 0 1 7 4h10a4 4 0 0 1 1 7.5V20H6z"/><path d="M10 8l1 1.5M13.5 8l1 1.5"/>' },
  fish: { label: "سمك", kw: "fish seafood مأكولات بحرية", svg: '<path d="M3 12c3-5 10-6 14-2l4-3v10l-4-3c-4 4-11 3-14-2z"/><circle cx="8" cy="11" r=".8"/>' },
  salad: { label: "سلطة", kw: "salad healthy صحي", svg: '<path d="M3 12h18a9 9 0 0 1-18 0z"/><path d="M8 12c0-3 2-5 4-5M12 12c0-2.5 1.5-4.5 4-5"/>' },
  car: { label: "سيارة", kw: "car wash سيارات مغسلة", svg: '<path d="M3 16v-4l2-5h14l2 5v4z"/><circle cx="7" cy="16.5" r="2"/><circle cx="17" cy="16.5" r="2"/><path d="M5 12h14"/>' },
  drop: { label: "قطرة", kw: "water wash ماء غسيل", svg: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>' },
  fuel: { label: "وقود", kw: "fuel gas محطة", svg: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"/><path d="M3 21h13M4 10h11"/><path d="M15 8h2a2 2 0 0 1 2 2v7a1.5 1.5 0 0 0 3 0V9l-3-3"/>' },
  bike: { label: "دراجة", kw: "bike cycle رياضة", svg: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-8h5l3 8M10 8 8.5 5H7M12 16l3-8"/>' },
  paw: { label: "مخلب", kw: "pet paw حيوانات أليفة", svg: '<circle cx="7" cy="9" r="1.8"/><circle cx="11" cy="6" r="1.8"/><circle cx="15.5" cy="7" r="1.8"/><circle cx="18" cy="11" r="1.8"/><path d="M8 17c0-3 2.5-5 4.5-5s4.5 2 4.5 5c0 2-2 2.5-4.5 2.5S8 19 8 17z"/>' },
  tooth: { label: "سن", kw: "dental tooth أسنان عيادة", svg: '<path d="M7 3c-2.5 0-4 2-4 4.5 0 3 1.5 4.5 2 7 .5 3 1 6.5 2.5 6.5S9 17 12 17s3 4 4.5 4 2-3.5 2.5-6.5c.5-2.5 2-4 2-7C21 5 19.5 3 17 3c-2 0-3 1-5 1S9 3 7 3z"/>' },
  pill: { label: "دواء", kw: "pharmacy pill صيدلية", svg: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>' },
  shirt: { label: "قميص", kw: "laundry clothes ملابس مغسلة", svg: '<path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3c0 1.7-1.3 3-4 3S8 4.7 8 3z"/>' },
  hanger: { label: "علّاقة", kw: "dry clean laundry تنظيف", svg: '<path d="M10 5a2 2 0 1 1 2 2v1"/><path d="M12 8 3.4 15.6a1 1 0 0 0 .7 1.7h15.8a1 1 0 0 0 .7-1.7z"/>' },
  bag: { label: "حقيبة تسوّق", kw: "shopping bag retail تسوق", svg: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>' },
  book: { label: "كتاب", kw: "book library مكتبة تعليم", svg: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/>' },
  music: { label: "موسيقى", kw: "music موسيقى", svg: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>' },
  camera: { label: "كاميرا", kw: "photo camera تصوير", svg: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/>' },
  palette: { label: "ألوان", kw: "art paint فنون رسم", svg: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>' },
  polish: { label: "طلاء أظافر", kw: "nails beauty أظافر", svg: '<path d="M9 10h6v10a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/><path d="M10.5 10V3h3v7"/>' },
  lipstick: { label: "أحمر شفاه", kw: "makeup beauty مكياج", svg: '<path d="M8 13h8v8H8z"/><path d="M9.5 13V8l5-3v8"/>' },
  comb: { label: "مشط", kw: "comb barber حلاقة", svg: '<path d="M4 9h16v4H4z"/><path d="M6 13v6M9 13v6M12 13v6M15 13v6M18 13v6"/>' },
  lotus: { label: "لوتس", kw: "yoga spa يوغا سبا", svg: '<path d="M12 20c-4 0-8-2-9-6 3 0 6 1 9 4 3-3 6-4 9-4-1 4-5 6-9 6z"/><path d="M12 18c-2-2-3-5-3-8 1.2.6 2.3 1.5 3 2.6.7-1.1 1.8-2 3-2.6 0 3-1 6-3 8z"/>' },
  wrench: { label: "مفتاح ربط", kw: "repair service صيانة", svg: '<path d="M14.5 3.5a5 5 0 0 0 6 6l-10 10a2.1 2.1 0 0 1-3-3l10-10a5 5 0 0 1-3-3z"/>' },
  key: { label: "مفتاح", kw: "key rent تأجير", svg: '<circle cx="7.5" cy="15.5" r="4"/><path d="M10.5 12.5 20 3M16 7l3 3M14 9l2 2"/>' },
  home: { label: "منزل", kw: "home house منزل", svg: '<path d="M3 11l9-7 9 7v10H3z"/><path d="M9 21v-6h6v6"/>' },
  sun: { label: "شمس", kw: "sun tanning شمس", svg: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' },
  moon: { label: "هلال", kw: "moon night هلال", svg: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>' },
  diamond: { label: "ماسة", kw: "diamond jewelry مجوهرات", svg: '<path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18M9 3 7.5 9 12 21 16.5 9 15 3"/>' },
  smile: { label: "ابتسامة", kw: "smile happy سعادة", svg: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5h.01M15 9.5h.01"/>' },
  thumb: { label: "إعجاب", kw: "like thumb إعجاب", svg: '<path d="M7 10v11H3V10z"/><path d="M7 10l4-7c1.5 0 2.5 1 2.5 2.5V9h5.5a2 2 0 0 1 2 2.3l-1.3 7.5A2.5 2.5 0 0 1 17.2 21H7"/>' },
  plane: { label: "طائرة ورقية", kw: "travel delivery سفر توصيل", svg: '<path d="M2 12.5 22 4l-6.5 16-3.5-6.5z"/><path d="M12 13.5 22 4"/>' },
  game: { label: "ألعاب", kw: "game gaming ألعاب", svg: '<path d="M6 8h12a4 4 0 0 1 4 4v1a3.5 3.5 0 0 1-6.3 2.1L14.5 14h-5l-1.2 1.1A3.5 3.5 0 0 1 2 13v-1a4 4 0 0 1 4-4z"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".6"/><circle cx="17.5" cy="13" r=".6"/>' },
  glasses: { label: "نظارة", kw: "optics glasses نظارات", svg: '<circle cx="6.5" cy="14" r="3.5"/><circle cx="17.5" cy="14" r="3.5"/><path d="M10 14h4M3 14 4.5 7H7M21 14l-1.5-7H17"/>' },
  medal: { label: "ميدالية", kw: "medal award جائزة", svg: '<circle cx="12" cy="15" r="5"/><path d="M8.5 11 6 3h4l2 5 2-5h4l-2.5 8"/>' },
  film: { label: "سينما", kw: "cinema movie سينما", svg: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 6l2 4M12 6l2 4M17 6l2 4"/>' },
};

/** Names from the shared <Icon/> set that work as stamps. */
const SHARED: { name: string; label: string; kw: string }[] = [
  { name: "star", label: "نجمة", kw: "star" },
  { name: "heart", label: "قلب", kw: "heart love" },
  { name: "check", label: "صح", kw: "check" },
  { name: "coffee", label: "قهوة", kw: "coffee cafe مقهى" },
  { name: "cup", label: "كوب", kw: "cup drink مشروب" },
  { name: "scissors", label: "مقص", kw: "scissors barber salon حلاقة" },
  { name: "flower", label: "وردة", kw: "flower ورد" },
  { name: "croissant", label: "كرواسون", kw: "croissant bakery مخبز" },
  { name: "dumbbell", label: "دمبل", kw: "gym fitness نادي" },
  { name: "leaf", label: "ورقة", kw: "leaf organic طبيعي" },
  { name: "gift", label: "هدية", kw: "gift present" },
  { name: "crown", label: "تاج", kw: "crown vip" },
  { name: "bolt", label: "برق", kw: "bolt energy طاقة" },
  { name: "ticket", label: "تذكرة", kw: "ticket event" },
  { name: "stamp", label: "ختم", kw: "stamp" },
];

export const STAMP_ICON_LIST: { name: string; label: string; kw: string }[] = [
  ...SHARED,
  ...Object.entries(STAMP_LIBRARY).map(([name, v]) => ({ name, label: v.label, kw: v.kw })),
];

export function StampIcon({
  name,
  size = 18,
  strokeWidth = 1.8,
  style,
  className,
}: {
  name: string;
  size?: number;
  strokeWidth?: number;
  style?: React.CSSProperties;
  className?: string;
}) {
  if (name && (name.startsWith("data:") || name.startsWith("/"))) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={name} alt="" width={size} height={size} className={className} style={{ width: size, height: size, objectFit: "contain", ...style }} />;
  }
  const lib = STAMP_LIBRARY[name];
  if (lib)
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
        style={style}
        dangerouslySetInnerHTML={{ __html: lib.svg }}
      />
    );
  return <Icon name={name || "star"} size={size} strokeWidth={strokeWidth} style={style} className={className} />;
}
