import { parseRiyadhLocal, promoPushAt, type CardConfig, type FormField } from "./cardModel";
import { CARD_TYPES } from "@/config/cardTypes";
import { cleanName } from "./phone";

const MAX_UPLOAD = 450_000;
/** Everything but the image data URLs (bounded by MAX_UPLOAD each) must fit in this many JSON characters. */
const MAX_CONFIG_JSON = 600_000;

/** A request body the card model cannot store; the routes answer it with 400 + this Arabic message. */
export class CardInputError extends Error {
  status = 400;
}

/* ---------------- coercers ----------------
 * The stored JSON (Card.design / settings / info) is parsed by configFromRow on the join page, in the scanner, in every
 * pass build and in the card list, so one non-string `info.msgStamp` (a number: `.replace` throws) or a non-array
 * `rewardTiers` used to take all of them down with a 500. Every KNOWN field is coerced to its type and bounded; unknown
 * keys are dropped; keys absent from the body stay absent (configFromRow fills the defaults, and the old partial rows
 * keep round-tripping unchanged). */
type Obj = Record<string, unknown>;
type Coerce = (v: unknown) => unknown;
type Schema = Record<string, Coerce>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (n: number): Coerce => (v) => (typeof v === "string" ? v : v === null || v === undefined ? "" : typeof v === "object" ? "" : String(v)).slice(0, n);
const bool: Coerce = (v) => (typeof v === "string" ? v === "true" : !!v);
/** A finite number inside [min, max]; anything else becomes `fallback`. Never rounded (points / SAR may carry decimals). */
const num = (min: number, max: number, fallback: number): Coerce => (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const int = (min: number, max: number, fallback: number): Coerce => {
  const n = num(min, max, fallback);
  return (v) => Math.round(n(v) as number);
};
const oneOf = (values: readonly string[], fallback: string): Coerce => (v) => (typeof v === "string" && values.includes(v) ? v : fallback);
/** Apply `schema` to the known keys of an object (absent keys stay absent); a non-object becomes `{}`. */
const shape = (schema: Schema): Coerce => (v) => {
  const src = isObj(v) ? v : {};
  const out: Obj = {};
  for (const k of Object.keys(schema)) if (k in src) out[k] = schema[k](src[k]);
  return out;
};
/** A full object: every key of the schema is written (absent → coerced undefined, i.e. the field's fallback). */
const full = (schema: Schema): Coerce => (v) => {
  const src = isObj(v) ? v : {};
  const out: Obj = {};
  for (const k of Object.keys(schema)) out[k] = schema[k](src[k]);
  return out;
};
const list = (max: number, item: Coerce): Coerce => (v) => (Array.isArray(v) ? v.slice(0, max).map(item) : []);

const MAX_NUM = 1_000_000_000;
/** Hex colours only (#rgb, #rrggbb, #rrggbbaa); anything else is dropped and the card's default colour applies
 *  (QA 2026-12-08 M1: «red;}</style>…» was stored as a background). */
const color: Coerce = (v) => (typeof v === "string" && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v.trim()) ? v.trim() : undefined);
const label = str(120);
const message = str(500);
const longText = str(4000);
const url = str(2000);
/** One term per line, at most 50 lines. */
const terms: Coerce = (v) => (longText(v) as string).split("\n").slice(0, 50).join("\n");

const BARCODES = ["qr", "pdf417", "none", "code128"] as const;
const EARN_MODES = ["visit", "amount", "manual"] as const;
const THOUSANDS = [",", ".", " ", "", "٬"] as const;
const DECIMALS = [".", ",", "٫"] as const;
const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "DD.MM.YYYY"] as const;
const IMAGE_KEYS = ["logo", "pushIcon", "stripImage", "stampIconOn", "stampIconOff"] as const;

/* ---------------- images ----------------
 * An image field holds "", an icon-library name (stamp icons), a file under public/ ("/samples/x.svg"), an https URL
 * or a data URL. The data URL must be PNG / JPEG / WebP (what the builder's canvas emits) AND start with that format's
 * magic bytes: an SVG (scripts, external references, billion-laughs) or any other document is refused with 400, it
 * would otherwise be rendered by librsvg inside every pass build. Oversized uploads are still dropped silently (the
 * builder keeps them under the limit; see ui.tsx LIMIT). */
const DATA_URL_RE = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]*)$/;
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  png: (b) => b.length >= 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a,
  jpeg: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};
/** True when `v` is a data URL whose declared raster type matches its first bytes. */
export function isRasterDataUrl(v: string): boolean {
  const m = DATA_URL_RE.exec(v);
  if (!m) return false;
  const kind = m[1] === "jpg" ? "jpeg" : m[1];
  // the first 24 base64 characters decode to the first 18 bytes: enough for every magic number above
  const head = Buffer.from(m[2].replace(/\s+/g, "").slice(0, 24), "base64");
  return MAGIC[kind](head);
}
const ICON_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const PUBLIC_PATH_RE = /^\/[A-Za-z0-9_\-./]{1,200}$/;
const FIELD_AR: Record<(typeof IMAGE_KEYS)[number], string> = { logo: "الشعار", pushIcon: "أيقونة البطاقة", stripImage: "صورة الشريط", stampIconOn: "أيقونة الختم", stampIconOff: "أيقونة الختم الفارغ" };

function imageField(key: (typeof IMAGE_KEYS)[number], v: unknown): string {
  const fallback = key.startsWith("stampIcon") ? "star" : "";
  if (v === null || v === undefined) return fallback;
  if (typeof v !== "string") throw new CardInputError(`${FIELD_AR[key]}: قيمة غير صالحة`);
  const s = v.trim();
  if (!s) return fallback;
  if (s.length > MAX_UPLOAD) return fallback; // the builder never sends these; a hand-made body loses the image, not the save
  if (s.startsWith("data:")) {
    if (isRasterDataUrl(s)) return s;
    throw new CardInputError(`${FIELD_AR[key]}: الصيغة غير مدعومة — استخدم صورة PNG أو JPG أو WebP`);
  }
  // images on other sites are refused: they load on every customer's card and join page, so a link could track
  // visitors or change after review (QA 2026-12-08 M1). Uploads (data URLs) and our own /samples paths only.
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) throw new CardInputError(`${FIELD_AR[key]}: ارفع الصورة من جهازك بدل رابط من موقع آخر`);
  if (PUBLIC_PATH_RE.test(s) && !s.includes("..")) return s;
  if (key.startsWith("stampIcon") && ICON_NAME_RE.test(s)) return s;
  throw new CardInputError(`${FIELD_AR[key]}: قيمة غير صالحة`);
}

const DESIGN: Schema = {
  bg: color,
  text: color,
  stampBg: color,
  outline: color,
  stampOn: color,
  stampOff: color,
  stripBg: color,
  stampCount: (v) => Math.min(30, Math.max(1, Math.round(Number(v) || 10))),
  stampIconOn: (v) => imageField("stampIconOn", v),
  stampIconOff: (v) => imageField("stampIconOff", v),
  logo: (v) => imageField("logo", v),
  pushIcon: (v) => imageField("pushIcon", v),
  stripImage: (v) => imageField("stripImage", v),
  offerText: str(200),
  labelLeft: label,
  labelRight: label,
  showLogoOnForm: bool,
  showBgOnForm: bool,
};

const SETTINGS: Schema = {
  barcode: oneOf(BARCODES, "qr"),
  earnMode: oneOf(EARN_MODES, "visit"),
  amountPerStamp: num(0, MAX_NUM, 20),
  stampsPerAmount: num(1, 1000, 1),
  stampsPerVisit: num(1, 1000, 1),
  oncePerDay: bool,
  rewardName: label,
  rewardValue: num(0, MAX_NUM, 0),
  rewardTiers: list(20, full({ name: label, kind: oneOf(["amount", "percent", "custom"], "custom"), value: num(0, MAX_NUM, 0) })),
  happyHours: full({ enabled: bool, from: str(8), to: str(8), multiplier: num(1, 100, 2), days: list(7, int(0, 6, 0)) }),
  expiry: full({ mode: oneOf(["unlimited", "date", "days"], "unlimited"), date: str(32), days: int(0, 36_500, 365) }),
  stampLifeDays: int(0, 36_500, 0),
  locationIds: list(50, str(64)),
  language: oneOf(["ar", "en"], "ar"),
  dateFormat: oneOf(DATE_FORMATS, "DD/MM/YYYY"),
  thousandsSep: oneOf(THOUSANDS, ","),
  decimalSep: oneOf(DECIMALS, "."),
  countryCode: str(8),
  requirePurchase: bool,
  requireComment: bool,
  privacyPolicy: bool,
  privacyText: message,
  privacyFullText: longText,
  marketingConsent: bool,
  utmLinks: list(20, full({ source: str(60), welcomeStamps: int(-1, 1_000_000, -1), expiryDays: int(0, 36_500, 0) })),
  googleWalletBtn: bool,
  pwaBtn: bool,
  maxCards: int(0, MAX_NUM, 0),
  installViaLink: bool,
  maxPerDay: int(0, 1_000_000, 0),
  welcomeStamps: int(0, 1_000_000, 0),
  birthdayStamps: int(0, 1_000_000, 1),
  analyticsScript: str(8000),
  analytics: full({ ga: label, metaPixel: label, gtm: label, tiktok: label }),
  pointsPerSar: num(0, MAX_NUM, 1),
  rewards: list(20, full({ name: label, cost: num(0, MAX_NUM, 0) })),
  cashbackPercent: num(0, 100, 5),
  discountTiers: list(20, full({ spend: num(0, MAX_NUM, 0), percent: num(0, 100, 0) })),
  membershipDays: int(0, 36_500, 30),
  membershipTier: label,
  giftBalance: num(0, MAX_NUM, 100),
  giftFrom: label,
  giftMessage: message,
  selfJoinValue: bool,
  hijriDates: bool,
  visitsTotal: int(1, 10_000, 10),
  couponValue: str(200),
};

const INFO: Schema = {
  description: message,
  howToEarn: message,
  companyName: label,
  rewardDetails: message,
  msgStamp: message,
  msgReward: message,
  multiRewards: label,
  autoRedeem: bool,
  referral: full({ enabled: bool, referrer: int(0, 1_000_000, 1), newcomer: int(0, 1_000_000, 1), trigger: oneOf(["first_visit", "issue"], "first_visit") }),
  links: list(20, full({ kind: oneOf(["url", "phone", "email", "address"], "url"), value: str(500), label })),
  buttonsUnderCard: bool,
  reviewLink: url,
  feedbackLinks: list(20, full({ kind: oneOf(["google", "maps", "other"], "other"), url })),
  redirectUrl: url,
  termsEnabled: bool,
  terms,
  termsUrl: url,
  issuer: full({ name: label, email: label, phone: str(40) }),
};

const coerceDesign = shape(DESIGN);
const coerceSettings = shape(SETTINGS);
const coerceInfo = shape(INFO);

/**
 * Validate + serialise a CardConfig from a request body (any JSON value). Every stored field is coerced to its type
 * and bounded (see the schemas above), unknown keys are dropped, oversized uploads are stripped. Throws
 * CardInputError (→ 400) for a non-raster image or a config that is too large to store.
 */
export function serializeConfig(body: unknown) {
  const b = (isObj(body) ? body : {}) as Partial<Record<keyof CardConfig, unknown>>;
  const type = CARD_TYPES.some((t) => t.id === b.type) ? (b.type as CardConfig["type"]) : "stamp";
  const design = coerceDesign(b.design) as Obj;
  const settings = coerceSettings(b.settings) as Obj;
  // keep the legacy single-reward fields in sync with the first reward tier (scanner reads rewardName)
  const tiers = settings.rewardTiers as { name: string; value: number }[] | undefined;
  if (tiers?.[0]?.name) {
    settings.rewardName = tiers[0].name;
    settings.rewardValue = Number(tiers[0].value) || 0;
  }
  // one visit can never fill more than one card (QA 2026-12-08 M8: 99999 became 30 on a 10-stamp card)
  if (typeof settings.stampsPerVisit === "number" && typeof design.stampCount === "number") settings.stampsPerVisit = Math.min(settings.stampsPerVisit, design.stampCount);
  const info = coerceInfo(b.info) as Obj;
  const fb = info.feedbackLinks as { url: string }[] | undefined;
  if (fb?.length) info.reviewLink = fb[0].url;
  const FIELD_TYPES = ["text", "phone", "email", "date", "url", "number", "photo"] as const;
  const fields: FormField[] = (Array.isArray(b.formFields) ? (b.formFields as unknown[]).slice(0, 20) : []).filter(isObj).map((f) => ({
    key: (str(40)(f.key) as string) || `f${Math.random().toString(36).slice(2, 8)}`,
    label: str(60)(f.label) as string,
    type: FIELD_TYPES.includes(f.type as FormField["type"]) ? (f.type as FormField["type"]) : "text",
    required: !!f.required,
    unique: !!f.unique,
    ...(f.locked ? { locked: true } : {}),
  }));
  if (!fields.some((f) => f.key === "phone"))
    fields.unshift({ key: "phone", label: "رقم الجوال", type: "phone", required: true, unique: true, locked: true });
  const out = {
    // no bidi overrides or invisible-only names (review 2026-12-21C, INPUT-8)
    name: cleanName(str(400)(b.name) as string).slice(0, 80) || "بطاقة جديدة",
    type,
    design: JSON.stringify(design),
    settings: JSON.stringify(settings),
    info: JSON.stringify(info),
    formFields: JSON.stringify(fields.map((f) => (f.key === "phone" ? { ...f, type: "phone", required: true, unique: true, locked: true } : f))),
  };
  // the images are bounded one by one above; everything else together must stay far below what a page can parse per request
  const textOnly = JSON.stringify({ ...out, design: JSON.stringify({ ...design, ...Object.fromEntries(IMAGE_KEYS.map((k) => [k, typeof design[k] === "string" ? (design[k] as string).slice(0, 64) : ""])) }) });
  if (textOnly.length > MAX_CONFIG_JSON) throw new CardInputError("إعدادات البطاقة أكبر من الحد المسموح. قلّل النصوص الطويلة أو عدد العناصر ثم أعد الحفظ.");
  return out;
}

export type PromotionConfig = {
  pushStart: { at: string; text: string; active: boolean };
  pushEnd: { at: string; text: string; active: boolean };
  /** stored by promotions made before round 17 (customers never saw them; nothing reads them); new ones omit them */
  customFields?: { type: "text" | "number" | "date" | "url"; name: string; value: string }[];
  image?: string;
  limitPerMember?: number;
  maxUsages?: number;
};

export function serializePromotion(b: Record<string, unknown>) {
  const s = (v: unknown, n = 200) => String(v ?? "").trim().slice(0, n);
  // a push with no (or an incomplete) time goes out at 09:00 of the first day / 17:00 of the last (round 34, L10); the
  // builder fills the same default, but the stored config never depends on the client
  const push = (v: unknown, which: "start" | "end", day: unknown) => {
    const o = (v ?? {}) as Record<string, unknown>;
    return { at: promoPushAt(which, s(o.at, 30), s(day, 30)), text: s(o.text, 300), active: !!o.active };
  };
  // only what a promotion really does: its start and end pushes (round 17 removed the image, custom fields and limits)
  const cfg: PromotionConfig = { pushStart: push(b.pushStart, "start", b.startsAt), pushEnd: push(b.pushEnd, "end", b.endsAt) };
  // dates and push times are typed on the Riyadh clock
  return { name: cleanName(s(b.name, 80)), description: s(b.description, 300), startsAt: parseRiyadhLocal(b.startsAt), endsAt: parseRiyadhLocal(b.endsAt), config: cfg };
}
