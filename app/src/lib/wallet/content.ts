// Pure mapping from a customer card to the content both wallets show. No DB, no env: safe anywhere.
import { configFromRow, fmtDate, type CardConfig, type CardState, awaitingActivation } from "@/lib/cardModel";
import { formatScanCode } from "@/lib/ids";
import { passViewFor } from "@/components/customer/view";
import { cardInfoRows, termsText } from "@/components/customer/lib";
import { mutedOn } from "@/components/ui/color";
import { NO_EXPIRY } from "@/components/customer/Pass";

export type PassField = { key: string; label: string; value: string };

export type PassLocation = { lat: number; lng: number; text: string; radius: number };

export type PassContent = {
  brand: string;
  cardName: string;
  description: string;
  serial: string;
  holder: string;
  lang: "ar" | "en";
  header: PassField;
  /** The two type-specific fields (e.g. "متبقي للمكافأة" / "مكافآت جاهزة"). */
  fields: PassField[];
  /** Holder name and validity. */
  aux: PassField[];
  /** Back of the pass: how to earn, reward details, terms, links, issuer. */
  back: PassField[];
  links: { label: string; href: string }[];
  barcode: { format: "qr" | "pdf417" | "code128" | "none"; message: string; altText: string };
  /** An uploaded logo exists: Apple then shows the logo alone (no logoText), as the builder preview does. */
  hasLogo: boolean;
  colors: { bg: string; fg: string; label: string };
  expiresAt: Date | null;
  /** Expired or removed: the pass is shown greyed out / inactive. */
  voided: boolean;
  removed: boolean;
  locations: PassLocation[];
  /** Last push message sent to this card (shown as a changing back field so Apple Wallet raises a notification). */
  message: string;
  stampGrid: { total: number; filled: number; kind: "stamps" | "visits" } | null;
};

export type PassRow = {
  id: string;
  code: string;
  /** the barcode value since round 17C (null on rows made before the migration backfilled them) */
  scanCode?: string | null;
  cardId: string;
  customerId: string;
  status: string;
  expiresAt: Date | null;
  extra: string;
  createdAt: Date;
  stamps: number;
  points: number;
  balance: number;
  totalSpend: number;
  visits: number;
  rewardsAvailable: number;
  rewardsRedeemed: number;
  used: boolean;
  lastVisitAt: Date | null;
  card: { id: string; slug: string; name: string; type: string; status: string; design: string; settings: string; info: string; formFields: string; merchantId: string; merchant: { companyName: string; name: string } };
  customer: { name: string };
};

export type LocationRow = { lat: number | null; lng: number | null; message: string; radius: number; active: boolean; cardIds: string; name: string };

const hexOk = (h: string) => /^#[0-9a-f]{6}$/i.test(h);

export function brandOf(cfg: CardConfig, row: PassRow) {
  return cfg.info.companyName || row.card.merchant.companyName || row.card.name;
}

/** Locations of the merchant that apply to this card: assigned from /dashboard/locations (`Location.cardIds`) or
 * ticked in the builder's «المواقع» chips (`settings.locationIds`, read since round 40: they were written and never
 * read, review 2026-12-21, COPY-1). `LocationRow.id` is optional for callers that have no ids. */
export function passLocations(cardId: string, rows: (LocationRow & { id?: string })[], chosenIds: string[] = []): PassLocation[] {
  return rows
    .filter((l) => l.active && typeof l.lat === "number" && typeof l.lng === "number")
    .filter((l) => {
      if (l.id && chosenIds.includes(l.id)) return true;
      try {
        const ids = JSON.parse(l.cardIds || "[]");
        return Array.isArray(ids) && ids.includes(cardId);
      } catch {
        return false;
      }
    })
    .slice(0, 10)
    .map((l) => ({ lat: l.lat as number, lng: l.lng as number, text: (l.message || "").trim() || l.name, radius: Math.max(50, Math.min(1000, l.radius || 100)) }));
}

export function passContent(row: PassRow, opts: { cfg?: CardConfig; state?: CardState; locations?: LocationRow[] } = {}): PassContent {
  const cfg = opts.cfg ?? configFromRow(row.card);
  const st: CardState = opts.state ?? { ...row };
  const v = passViewFor(cfg, st);
  const brand = brandOf(cfg, row);
  const lang = cfg.settings.language === "en" ? "en" : "ar";
  const d = cfg.design;
  const bg = hexOk(d.bg) ? d.bg : "#0E3B43";
  const fg = hexOk(d.text) ? d.text : "#FFFFFF";
  // a membership joined from the public link without value expires at issue time, which means «بانتظار التفعيل» (staff
  // activate it with a renewal), not an expired pass: not voided, no expiry date, the validity field says so (round 35, M3)
  const awaiting = awaitingActivation(cfg.type, row.expiresAt, row.createdAt);
  const expiresAt = row.expiresAt && !awaiting ? new Date(row.expiresAt) : null;
  const expired = !!expiresAt && expiresAt < new Date();
  const removed = row.status === "removed";
  const T = lang === "en" ? { name: "Name", valid: "Valid until", noExp: "No expiry", awaiting: "Awaiting activation", desc: "About", earn: "How to earn", reward: "Reward", terms: "Terms", issuer: "Issuer", msg: "Latest message", serial: "Card number" } : { name: "الاسم", valid: "صالحة حتى", noExp: NO_EXPIRY, awaiting: "بانتظار التفعيل", desc: "عن البطاقة", earn: "طريقة الكسب", reward: "تفاصيل المكافأة", terms: "الشروط", issuer: "المُصدر", msg: "آخر رسالة", serial: "رقم البطاقة" };

  const rows = cardInfoRows(cfg, brand);
  const back: PassField[] = [];
  if (cfg.info.description) back.push({ key: "desc", label: T.desc, value: cfg.info.description });
  if (cfg.info.howToEarn) back.push({ key: "earn", label: T.earn, value: cfg.info.howToEarn });
  if (cfg.info.rewardDetails) back.push({ key: "reward", label: T.reward, value: cfg.info.rewardDetails });
  back.push({ key: "terms", label: T.terms, value: termsText(cfg) });
  const iss = rows.find((r) => r.label === "المُصدر");
  if (iss) back.push({ key: "issuer", label: T.issuer, value: iss.value });
  const links = rows.filter((r) => r.href).map((r) => ({ label: r.label, href: r.href as string }));
  // «رقم البطاقة» on the back = the number printed under the barcode (the scan code), never the serial, which is the
  // card's bearer key (review 2026-12-21, PH-2); rows made before round 17C's backfill keep their serial as both
  back.push({ key: "serial", label: T.serial, value: row.scanCode ? formatScanCode(row.scanCode) : row.code });

  let message = "";
  try {
    const ex = JSON.parse(row.extra || "{}");
    if (ex && typeof ex.walletMessage === "string") message = ex.walletMessage;
  } catch {}

  const barcode = cfg.settings.barcode;
  return {
    brand,
    cardName: cfg.name || row.card.name,
    description: cfg.info.description || `${brand} — ${cfg.name || row.card.name}`,
    serial: row.code,
    holder: row.customer.name,
    lang,
    header: { key: "hdr", label: v.headerLabel, value: v.headerValue },
    fields: v.fields.map((f, i) => ({ key: `f${i}`, label: f.label, value: f.value })),
    aux: [
      { key: "name", label: T.name, value: row.customer.name },
      { key: "valid", label: T.valid, value: awaiting ? T.awaiting : expiresAt ? fmtDate(expiresAt, cfg) : T.noExp },
    ],
    back,
    links,
    barcode: { format: barcode === "pdf417" || barcode === "code128" || barcode === "none" ? barcode : "qr", message: row.scanCode || row.code, altText: row.scanCode ? formatScanCode(row.scanCode) : row.code },
    hasLogo: !!(cfg.design.logo || "").trim(),
    colors: { bg, fg, label: mutedOn(fg, bg) },
    expiresAt,
    voided: expired || removed,
    removed,
    locations: passLocations(row.cardId, opts.locations ?? [], cfg.settings.locationIds),
    message,
    stampGrid: v.grid ? { total: v.grid.total, filled: v.grid.filled, kind: v.grid.kind ?? "stamps" } : null,
  };
}

/** Invisible right-to-left mark: toggled at the end of a repeated pass message (walletMessageValue). */
export const MESSAGE_TOGGLE_MARK = "‏";

/**
 * The value to store in `extra.walletMessage` for a new message, given the stored one. Apple Wallet raises the
 * lock-screen notification (changeMessage) only when the field's value changes, so a message with the same text as the
 * last one (a yearly birthday, a win-back that fires again, a re-sent campaign) was downloaded and shown nowhere: a
 * repeat toggles an invisible U+200F at the end, so every send changes the value (review 2026-12-21C, WALLETPROTO-2).
 * Google is not affected (addMessage always adds a message). Pure.
 */
export function walletMessageValue(text: string, prev: unknown): string {
  const strip = (s: string) => s.replace(/‏+$/u, "");
  const t = strip(text);
  const p = typeof prev === "string" ? prev : "";
  if (!p || strip(p) !== t) return t;
  return p.endsWith(MESSAGE_TOGGLE_MARK) ? t : t + MESSAGE_TOGGLE_MARK;
}

/** "#0E3B43" -> "rgb(14, 59, 67)" (Apple pass.json colour syntax). */
export function rgbOf(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "rgb(14, 59, 67)";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Stable short hash of the design (image cache-busting for Google, which caches image URLs). */
export function designVersion(row: Pick<PassRow, "card">) {
  let h = 2166136261;
  const s = row.card.design + "|" + row.card.info;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
