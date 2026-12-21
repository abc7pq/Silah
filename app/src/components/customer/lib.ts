// Pure helpers for the customer-facing pages (issue page, PWA card). Safe on client and server.
import type { CardConfig, FormField } from "@/lib/cardModel";

export type Device = "iPhone" | "Android" | "Desktop";

export function deviceFromUA(ua: string | null | undefined): Device {
  const s = ua ?? "";
  if (/iPhone|iPad|iPod/i.test(s)) return "iPhone";
  if (/Android/i.test(s)) return "Android";
  return "Desktop";
}

/** An in-app browser (Instagram, Facebook, Snapchat, TikTok, X, LINE, the Google app, an Android WebView): the Apple /
 * Google Wallet hand-off cannot complete there, so the join issues a web card and says how to open the real browser. */
export function inAppBrowser(ua: string | null | undefined): boolean {
  const s = ua ?? "";
  return /Instagram|FBAN|FBAV|FB_IAB|Snapchat|TikTok|BytedanceWebview|musical_ly|Twitter|Line\/|GSA\/|; wv\)/i.test(s);
}

/**
 * Explicit direction for a short value ("9 من 10", "120 ر.س", "Gold"): rtl when its first strong letter is Arabic,
 * else ltr. Used instead of dir="auto", which Safari/WebKit resolves to RTL in style but lays out left-to-right
 * inside a <bdi> (it showed "9 من 10" as "10 من 9" on iPhone while Chrome was right).
 */
export function textDir(s: string | null | undefined): "rtl" | "ltr" {
  const m = RTL_OR_LTR.exec(String(s ?? ""));
  return m && RTL.test(m[0]) ? "rtl" : "ltr";
}
// Hebrew + Arabic blocks (incl. presentation forms) / Latin letters
const RTL = /[א-ת؀-ۿݐ-ݿࢠ-ࣿﭐ-ﷻﹰ-ﻼ]/;
const RTL_OR_LTR = /[A-Za-zÀ-ɏא-ת؀-ۿݐ-ݿࢠ-ࣿﭐ-ﷻﹰ-ﻼ]/;

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits -> 0-9: an iPhone set to Arabic types them on the number pad. */
import { latinDigits } from "@/lib/digits";
export { latinDigits };

export type Country = { iso: string; flag: string; dial: string; name: string; len: number };

/** Phone country picker: GCC first, then a few common neighbours. `len` = typical national number length. */
export const COUNTRIES: Country[] = [
  { iso: "SA", flag: "🇸🇦", dial: "+966", name: "السعودية", len: 9 },
  { iso: "AE", flag: "🇦🇪", dial: "+971", name: "الإمارات", len: 9 },
  { iso: "KW", flag: "🇰🇼", dial: "+965", name: "الكويت", len: 8 },
  { iso: "QA", flag: "🇶🇦", dial: "+974", name: "قطر", len: 8 },
  { iso: "BH", flag: "🇧🇭", dial: "+973", name: "البحرين", len: 8 },
  { iso: "OM", flag: "🇴🇲", dial: "+968", name: "عُمان", len: 8 },
  { iso: "EG", flag: "🇪🇬", dial: "+20", name: "مصر", len: 10 },
  { iso: "JO", flag: "🇯🇴", dial: "+962", name: "الأردن", len: 9 },
  { iso: "IQ", flag: "🇮🇶", dial: "+964", name: "العراق", len: 10 },
  { iso: "YE", flag: "🇾🇪", dial: "+967", name: "اليمن", len: 9 },
  { iso: "SD", flag: "🇸🇩", dial: "+249", name: "السودان", len: 9 },
  { iso: "MA", flag: "🇲🇦", dial: "+212", name: "المغرب", len: 9 },
  { iso: "TR", flag: "🇹🇷", dial: "+90", name: "تركيا", len: 10 },
  { iso: "PK", flag: "🇵🇰", dial: "+92", name: "باكستان", len: 10 },
  { iso: "IN", flag: "🇮🇳", dial: "+91", name: "الهند", len: 10 },
  { iso: "GB", flag: "🇬🇧", dial: "+44", name: "المملكة المتحدة", len: 10 },
  { iso: "US", flag: "🇺🇸", dial: "+1", name: "الولايات المتحدة", len: 10 },
];

export function countryForDial(dial: string | undefined) {
  const d = (dial ?? "").replace(/[^\d+]/g, "");
  return COUNTRIES.find((c) => c.dial === d) ?? COUNTRIES[0];
}

/**
 * Normalise a phone number to +<country><national> (strips spaces, leading zeros, 00 prefix). A number typed with its
 * country code but no "+" ("966501234567") and a trunk zero kept after the code ("+966 0501234567") both become the
 * same +966501234567: before this each spelling created a second customer the scanner could not find by phone.
 */
export function normPhone(raw: string, dial: string) {
  let d = String(raw ?? "").replace(/[^\d+]/g, "");
  const cc = dial.replace(/[^\d+]/g, "");
  const ccDigits = cc.replace(/\D/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (!d.startsWith("+")) {
    d = d.replace(/^0+/, "");
    // the country code typed without "+" (at least 8 digits must follow it to be a number, not a national one that happens to start so)
    d = ccDigits && d.startsWith(ccDigits) && d.length - ccDigits.length >= 8 ? "+" + d : cc + d;
  }
  if (ccDigits && d.startsWith("+" + ccDigits + "0")) d = "+" + ccDigits + d.slice(ccDigits.length + 1).replace(/^0+/, "");
  return d;
}

/**
 * Saudi mobile number check shared by the landing lead form and its API: 9 digits starting with 5, with an optional
 * +966 / 00966 / 0 prefix and any spaces or dashes; Arabic-Indic digits are accepted. Returns "+9665XXXXXXXX" or null.
 */
export const LEAD_ERRORS = {
  name: "أدخل اسمك (حرفان على الأقل)",
  phone: "أدخل رقم جوال سعودي صحيح، مثل 05X XXX XXXX",
} as const;

export function saudiMobile(raw: string): string | null {
  let d = latinDigits(raw).replace(/\D/g, "");
  if (d.startsWith("00966")) d = d.slice(5);
  else if (d.startsWith("966")) d = d.slice(3);
  d = d.replace(/^0+/, "");
  return /^5\d{8}$/.test(d) ? `+966${d}` : null;
}

export type FieldKind = "name" | "first" | "last" | "phone" | "email" | "dob" | "date" | "text" | "url" | "number" | "photo";

/** Map a builder form field (type strings may grow over time) to the input we render. */
export function fieldKind(f: Pick<FormField, "key" | "type">): FieldKind {
  const t = String(f.type ?? "").toLowerCase().replace(/[_\s-]/g, "");
  const k = String(f.key ?? "").toLowerCase();
  if (t === "phone" || k === "phone") return "phone";
  if (t === "email") return "email";
  if (t === "firstname" || k === "firstname" || k === "first_name") return "first";
  if (t === "lastname" || k === "lastname" || k === "last_name") return "last";
  if (t === "dob" || t === "birthday" || t === "birthdate" || t === "dateofbirth" || k === "birthday" || k === "dob") return "dob";
  if (t === "date") return "date";
  if (t === "url" || t === "link") return "url";
  if (t === "number" || t === "numeric") return "number";
  if (t === "photo" || t === "image" || t === "file") return "photo";
  if (k === "name" || t === "name" || t === "fullname") return "name";
  return "text";
}

/**
 * Birthday / date field check with a reason, so the form can say what is wrong:
 * "incomplete" (not dd/mm/yyyy yet), "invalid" (e.g. 31/02), "future" (dob only), or the parsed date.
 */
/** Oldest birthday year accepted: 110 years back (QA 2026-12-08: 1800 was accepted). */
export const DOB_MAX_AGE = 110;

export function checkDmy(v: string, opts: { noFuture?: boolean; now?: Date } = {}): { ok: true; d: number; m: number; y: number } | { ok: false; reason: "incomplete" | "invalid" | "future" | "old" } {
  v = latinDigits(v).trim(); // the server sees the raw input; the form converts as the customer types
  if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)) return { ok: false, reason: "incomplete" };
  const p = parseDmy(v);
  if (!p) return { ok: false, reason: "invalid" };
  if (opts.noFuture && new Date(p.y, p.m - 1, p.d) > (opts.now ?? new Date())) return { ok: false, reason: "future" };
  // birthdays only (noFuture): a year more than DOB_MAX_AGE back is a typo
  if (opts.noFuture && p.y < (opts.now ?? new Date()).getUTCFullYear() - DOB_MAX_AGE) return { ok: false, reason: "old" };
  return { ok: true, ...p };
}

export const DATE_ERRORS = {
  invalid: "تاريخ غير صحيح",
  future: "تاريخ الميلاد لا يمكن أن يكون في المستقبل",
  old: "سنة الميلاد غير منطقية. اكتبها بأربعة أرقام، مثل 1995",
} as const;

/** Validate a dd/mm/yyyy string. */
export function parseDmy(v: string): { d: number; m: number; y: number } | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(latinDigits(v).trim());
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { d, m: mo, y };
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

/** "source|medium|campaign" (empty parts kept so positions stay stable; all-empty -> ""). */
export function packUtm(u: { source?: string; medium?: string; campaign?: string }) {
  const clean = (s?: string) => String(s ?? "").replace(/\|/g, " ").trim().slice(0, 60);
  const parts = [clean(u.source), clean(u.medium), clean(u.campaign)];
  return parts.some(Boolean) ? parts.join("|") : "";
}

const plural = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;

/** Arabic relative time: "منذ لحظات", "منذ دقيقتين", "منذ 5 دقائق", "منذ 11 يومًا"… never undefined. */
export function arRelative(date: Date | string | null | undefined, now: Date = new Date()) {
  if (!date) return "غير متاح";
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return "غير متاح";
  const s = Math.max(0, Math.round((now.getTime() - t) / 1000));
  if (s < 45) return "منذ لحظات";
  const min = Math.round(s / 60);
  if (min < 60) return "منذ " + plural(min, "دقيقة", "دقيقتين", "دقائق", "دقيقة");
  const h = Math.round(min / 60);
  if (h < 24) return "منذ " + plural(h, "ساعة", "ساعتين", "ساعات", "ساعة");
  const d = Math.round(h / 24);
  if (d < 30) return "منذ " + plural(d, "يوم", "يومين", "أيام", "يومًا");
  const mo = Math.round(d / 30);
  if (mo < 12) return "منذ " + plural(mo, "شهر", "شهرين", "أشهر", "شهرًا");
  const y = Math.round(mo / 12);
  return "منذ " + plural(y, "سنة", "سنتين", "سنوات", "سنة");
}

type Loose = Record<string, unknown>;
const str = (o: Loose, keys: string[]) => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

/** Privacy consent line + full privacy text (builder fields if present, otherwise our own Arabic default). */
export function privacyTexts(cfg: CardConfig, brand: string) {
  const s = cfg.settings as unknown as Loose;
  const consent = str(s, ["privacyConsent", "privacyText", "consentText", "privacyShort"]) || "أوافق على الشروط وسياسة الخصوصية ومعالجة بياناتي لإصدار البطاقة.";
  // the offers sentence is fixed (not merchant text): it is what the customer agrees to by issuing the card (2026-12-20)
  const full =
    str(s, ["privacyFull", "privacyFullText", "privacyPolicyText", "privacyBody"]) ||
    `يجمع ${brand} البيانات التي تُدخلها في هذا النموذج (مثل الاسم ورقم الجوال) لإصدار بطاقة الولاء الرقمية الخاصة بك وتشغيلها فقط.\n\n` +
      "• نستخدم رقم الجوال للتعرّف على بطاقتك ومنع تكرارها.\n" +
      "• لا نبيع بياناتك ولا نشاركها مع أي طرف ثالث لأغراض تسويقية.\n" +
      "• تصلك العروض والرسائل التسويقية من النشاط التجاري على البطاقة، ويمكنك إيقافها في أي وقت من صفحة تفاصيل البطاقة.\n" +
      "• يمكنك إزالة البطاقة من صفحة التفاصيل، أو طلب حذف بياناتك بالتواصل مع النشاط التجاري.\n\n" +
      "تُشغَّل هذه البطاقة عبر منصة صِلة.";
  return { consent, full };
}

/** Under the consent box on every join form: issuing the card includes the offers, and the way out (2026-12-20, owner).
 *  The noun phrase is the one the card details switch uses («استلام العروض والرسائل التسويقية»), never «إشعارات»
 *  (those are the card updates the customer cannot stop). */
export const OFFERS_INCLUDED_TEXT = "تشمل الموافقة استلام العروض والرسائل التسويقية من النشاط التجاري على بطاقتك، ويمكنك إيقافها في أي وقت من صفحة تفاصيل البطاقة.";

export function termsText(cfg: CardConfig) {
  const t = (cfg.info.terms || "").trim();
  if (t) {
    // auto-number lines that are not numbered yet
    const lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    return lines.map((l, i) => (/^\d+[.)-]/.test(l) ? l : `${i + 1}. ${l}`)).join("\n");
  }
  return [
    "1. البطاقة شخصية ومرتبطة برقم الجوال ولا يمكن تحويلها.",
    "2. تُضاف المكافآت حسب قواعد البرنامج الموضحة في البطاقة.",
    "3. لا يمكن استبدال المكافآت بمبالغ نقدية.",
    "4. يحق للنشاط التجاري تعديل البرنامج أو إيقافه مع إشعار مسبق.",
  ].join("\n");
}

export function termsLink(cfg: CardConfig) {
  const i = cfg.info as unknown as Loose;
  const v = str(i, ["termsLink", "termsUrl", "fullTermsLink"]);
  return /^https?:\/\//.test(v) ? v : "";
}

/** Welcome-bonus UTM links from the builder (settings.utmLinks), tolerant of field naming. */
export function utmBonus(cfg: CardConfig, source: string): { stamps: number; expiryDays: number; own: boolean } | null {
  const s = cfg.settings as unknown as Loose;
  const links = Array.isArray(s.utmLinks) ? (s.utmLinks as Loose[]) : [];
  const src = source.trim().toLowerCase();
  if (!src) return null;
  const l = links.find((x) => String(x.source ?? x.name ?? "").trim().toLowerCase() === src);
  if (!l) return null;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
  const raw = l.stamps ?? l.welcomeStamps ?? l.bonus;
  // own: the link sets its own welcome stamps (0 included) instead of «افتراضي البطاقة» (-1 / unset)
  const own = raw !== undefined && raw !== null && raw !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0;
  return { stamps: n(raw), expiryDays: n(l.expiryDays ?? l.expiry ?? l.days), own };
}

/** Referral settings, tolerant of the builder adding a trigger ("issue" | "first_visit"). */
export function referralCfg(cfg: CardConfig) {
  const r = (cfg.info.referral ?? {}) as unknown as Loose;
  const trig = String(r.trigger ?? "issue").toLowerCase();
  return {
    enabled: !!r.enabled,
    referrer: Math.max(0, Number(r.referrer) || 0),
    newcomer: Math.max(0, Number(r.newcomer) || 0),
    onIssue: !/visit/.test(trig),
  };
}

/** Counted unit phrase: "ختم واحد", "ختمين", "3 أختام", "11 ختمًا" (points for reward cards). */
export function unitPhrase(cfg: Pick<CardConfig, "type">, n: number) {
  if (cfg.type === "reward") return n === 1 ? "نقطة واحدة" : n === 2 ? "نقطتين" : n <= 10 ? `${n} نقاط` : `${n} نقطة`;
  return n === 1 ? "ختم واحد" : n === 2 ? "ختمين" : n <= 10 ? `${n} أختام` : `${n} ختمًا`;
}

export type InfoRow = { label: string; value: string; href?: string };

export function cardInfoRows(cfg: CardConfig, brand: string): InfoRow[] {
  const rows: InfoRow[] = [
    { label: "النشاط التجاري", value: brand },
    { label: "البطاقة", value: cfg.name },
    { label: "وصف البطاقة", value: cfg.info.description },
    { label: "طريقة الكسب", value: cfg.info.howToEarn },
    { label: "تفاصيل المكافأة", value: cfg.info.rewardDetails },
  ];
  for (const l of cfg.info.links.filter((x) => x.value)) {
    const href = l.kind === "phone" ? `tel:${l.value}` : l.kind === "email" ? `mailto:${l.value}` : l.kind === "address" ? `https://maps.google.com/?q=${encodeURIComponent(l.value)}` : /^https?:/.test(l.value) ? l.value : `https://${l.value}`;
    rows.push({ label: l.label || (l.kind === "phone" ? "الجوال" : l.kind === "email" ? "البريد" : l.kind === "address" ? "العنوان" : "رابط"), value: l.value, href });
  }
  const iss = cfg.info.issuer;
  if (iss.name || iss.email || iss.phone) rows.push({ label: "المُصدر", value: [iss.name, iss.email, iss.phone].filter(Boolean).join(" · ") });
  return rows.filter((r) => r.value && r.value.trim());
}

