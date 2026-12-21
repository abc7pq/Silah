// Customer-side pass pieces (server- and client-safe). Built on passView + StampGrid from the builder's model.
import { easeGradient } from "@/lib/easeGradient";
import { OfferChips } from "./OfferChips";
import type { CardConfig, CardState } from "@/lib/cardModel";
import { fmtDate, fmtOpts, EMPTY_STATE, type FmtSource } from "@/lib/cardModel";
import { mutedOn } from "@/components/ui/color";
import { passViewFor } from "./view";
import { fmtHijri } from "@/lib/hijri";

export { passViewFor };
import { StampGrid } from "./StampGrid";
import { Code128Svg, Pdf417Svg } from "@/components/builder/Barcodes";
import { BarcodeZoom } from "./BarcodeZoom";
import { textDir } from "./lib";

/** `wide`: a logo keeps its own shape up to 3.5× as wide as tall (a wordmark squeezed into a square was unreadable, QA 2026-12-08). */
export function BrandMark({ cfg, size = 28, brand, wide = false }: { cfg: CardConfig; size?: number; brand?: string; wide?: boolean }) {
  if (cfg.design.logo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={cfg.design.logo} alt="" className="shrink-0 rounded-lg object-contain" style={wide ? { height: size, width: "auto", maxWidth: size * 3.5 } : { width: size, height: size }} />;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[9px] font-bold"
      style={{ width: size, height: size, background: cfg.design.stampOn, color: cfg.design.bg, fontSize: size * 0.52 }}
    >
      {(brand || cfg.info.companyName || cfg.name || "ص").trim().charAt(0)}
    </span>
  );
}

/** The image strip with the stamp grid (or the headline value for non-stamp cards). */
export function PassStrip({ cfg, state = EMPTY_STATE, rounded = false, compact = false }: { cfg: CardConfig; state?: CardState; rounded?: boolean; compact?: boolean }) {
  const d = cfg.design;
  const v = passViewFor(cfg, state);
  const hasImg = !!d.stripImage;
  return (
    <div
      className={`relative overflow-hidden ${rounded ? "rounded-2xl" : ""}`}
      style={{ background: hasImg ? d.stripBg : easeGradient("135deg", d.stripBg, d.bg), minHeight: compact ? 70 : 104 }}
    >
      {/* A real <img> (not a CSS background) so the browser finds it in the HTML and fetches it first: it is usually the LCP element. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {hasImg && <img src={d.stripImage} alt="" aria-hidden="true" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
      {hasImg && <div className="scrim-strip absolute inset-0" />}
      <div className={`relative ${compact ? "p-2" : "p-3"}`}>
        {v.grid ? (
          <>
            <StampGrid cfg={cfg} total={v.grid.total} filled={v.grid.filled} onImage={hasImg} kind={v.grid.kind} />
            {v.offer && !compact && <div className="mt-2"><OfferChips text={v.offer} center /></div>}
          </>
        ) : (
          // the strip carries the offer sentence; the number is in the header and the details in the two fields
          <div className="flex items-center px-1" style={{ color: hasImg ? "#fff" : d.text, minHeight: compact ? 54 : 80 }}>
            <OfferChips text={v.offer} />
          </div>
        )}
      </div>
    </div>
  );
}

export const NO_EXPIRY = "بدون تاريخ انتهاء";

// the web card's own labels in the card language, like the wallet pass (lib/wallet/content.ts; review 2026-12-21C, A11Y-4)
const LABELS = {
  ar: { name: "الاسم", valid: "صالحة حتى", noExp: NO_EXPIRY },
  en: { name: "Name", valid: "Valid until", noExp: "No expiry" },
};
const labelsOf = (fmt?: FmtSource) => LABELS[fmtOpts(fmt).language === "en" ? "en" : "ar"];
/** `lang` for an English card's root (the page itself is lang="ar"), so screen readers use an English voice. */
const langOf = (cfg: CardConfig) => (cfg.settings.language === "en" ? "en" : undefined);

/** Expiry date in the card's date format (pass the card config), or «no expiry» in the card's language. */
export function validUntil(expiresAt: Date | string | null | undefined, fmt?: FmtSource) {
  return expiresAt ? fmtDate(expiresAt, fmt) : labelsOf(fmt).noExp;
}

/**
 * The card's identifier block, per the card's barcode setting: QR (server-rendered image), real PDF417 / Code128
 * (bwip-js, encodes the serial), or — for "none" — the serial alone with a note that staff search by number.
 */
export function PassBarcode({ cfg, qr, serial }: { cfg: CardConfig; qr: string | null; serial: string }) {
  const mode = cfg.settings.barcode;
  if (mode === "none")
    return (
      <div className="flex flex-col items-center" data-barcode="none">
        <div className="rounded-xl bg-white px-5 py-3 text-center shadow-sm">
          <div className="text-[11px] text-slate-500">رقم البطاقة</div>
          <div className="en zero mt-0.5 text-[20px] font-semibold tracking-[0.16em] text-slate-800">{serial}</div>
        </div>
        <p lang="ar" className="mt-2 max-w-[260px] text-center text-[11.5px] leading-5" style={{ color: mutedOn(cfg.design.text, cfg.design.bg) }}>اذكر هذا الرقم للموظف، ويبحث عن بطاقتك به في الماسح.</p>
      </div>
    );
  const linear = mode === "pdf417" || mode === "code128";
  if (!linear && !qr) return <div className="grid h-[150px] w-[150px] place-items-center rounded-xl bg-white text-xs text-slate-500">—</div>;
  const code = (w: number) => (mode === "pdf417" ? <Pdf417Svg text={serial} width={w} /> : <Code128Svg text={serial} width={w} />);
  // scanning comfort: ~75% of the card width on white, with a quiet zone (QR: 4 modules inside the image; linear:
  // 16px white padding ≥ 10 modules); tapping opens a full-screen version (BarcodeZoom)
  const small = linear ? (
    <div className="mx-auto w-[86%] rounded-xl bg-white px-4 pb-2 pt-3 shadow-sm">
      <div className="[&>svg]:h-auto [&>svg]:w-full">{code(300)}</div>
      <div className="en zero mt-1.5 text-center text-[12px] font-medium tracking-[0.18em] text-slate-700">{serial}</div>
    </div>
  ) : (
    <div className="mx-auto w-[80%] rounded-xl bg-white p-1 pb-2 shadow-sm">
      {/* inline SVG (server-generated): crisp at any size, no image decode, painted with the first frame */}
      <span role="img" aria-label="رمز البطاقة" className="block aspect-square w-full [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr! }} />
      <div className="en zero text-center text-[12px] font-medium tracking-[0.18em] text-slate-700">{serial}</div>
    </div>
  );
  const large = linear ? (
    <div className="w-[min(94vw,880px)] px-[3vw] [&>svg]:h-auto [&>svg]:max-h-[calc(100dvh-130px)] [&>svg]:w-full">{code(880)}</div>
  ) : (
    <span role="img" aria-label="رمز البطاقة مكبّرًا" className="block aspect-square w-[min(86vw,calc(100dvh-130px),560px)] [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr! }} />
  );
  return (
    <BarcodeZoom serial={serial} large={large}>
      {small}
    </BarcodeZoom>
  );
}

/** Wallet-style card for the PWA page: brand header, card name, strip, fields, validity and QR with serial. */
export function AppPass({
  cfg,
  state,
  brand,
  holder,
  qr,
  serial,
  dim = false,
}: {
  cfg: CardConfig;
  state: CardState;
  brand: string;
  holder: string;
  qr: string | null;
  serial: string;
  dim?: boolean;
}) {
  const d = cfg.design;
  const v = passViewFor(cfg, state);
  // labels in an explicit muted colour at ≥ 4.6:1 (the wallet pass rule), never an opacity that drops below it
  // (review 2026-12-21C, A11Y-2)
  const muted = { color: mutedOn(d.text, d.bg) };
  const L = labelsOf(cfg);
  return (
    <div lang={langOf(cfg)} className={`overflow-hidden rounded-[20px] shadow-[0_18px_40px_color-mix(in_oklch,var(--shadow-color)_45%,transparent)] ${dim ? "grayscale" : ""}`} style={{ background: d.bg, color: d.text }}>
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
        <span className="flex min-w-0 items-center gap-2.5">
          <BrandMark cfg={cfg} brand={brand} size={32} />
          <span className="line-clamp-2 min-w-0 break-words text-[16px] font-bold leading-[1.6]"><bdi>{brand}</bdi></span>
        </span>
        <span className="shrink-0 text-end leading-tight">
          <small className="block text-[10px]" style={muted}>{v.headerLabel}</small>
          <span className="whitespace-nowrap text-[16px] font-medium"><bdi dir={textDir(v.headerValue)}>{v.headerValue}</bdi></span>
        </span>
      </div>
      <div className="break-words px-4 pb-3 text-[13px]">
        <bdi style={muted}>{cfg.name}</bdi>
        {dim && <span lang="ar" className="ms-2 inline-block rounded-full bg-white px-2 py-0.5 align-middle text-[11px] font-semibold text-red-700">منتهية الصلاحية</span>}
      </div>
      <PassStrip cfg={cfg} state={state} />
      <div className="grid grid-cols-2 gap-x-3 gap-y-3 px-4 pt-3.5 text-[11px]">
        {v.fields.map((f, i) => (
          <div key={f.label + i} className={i % 2 ? "text-end" : ""}>
            <div style={muted}>{f.label}</div>
            <b className="block break-words text-[16px] font-medium"><bdi dir={textDir(f.value)}>{f.value}</bdi></b>
          </div>
        ))}
        <div>
          <div style={muted}>{L.name}</div>
          <b className="line-clamp-2 block break-words text-[14px] font-semibold leading-[1.6]"><bdi>{holder}</bdi></b>
        </div>
        <div className="text-end">
          <div style={muted}>{L.valid}</div>
          <b className={`block font-semibold ${state.expiresAt ? "en text-[14px]" : "text-[13px]"}`}>{validUntil(state.expiresAt, cfg)}</b>
          {cfg.settings.hijriDates && state.expiresAt && <span lang="ar" className="block text-[11px]" style={muted}>{fmtHijri(state.expiresAt)}</span>}
        </div>
      </div>
      {v.notice && (
        <div className="mx-4 mt-3 rounded-lg bg-white/90 px-3 py-1.5 text-center text-[12px] font-semibold text-amber-800" data-stamp-notice>
          {v.notice}
        </div>
      )}
      <div className="flex flex-col items-center px-4 pb-3 pt-4" lang="ar" data-pass-barcode>
        <PassBarcode cfg={cfg} qr={qr} serial={serial} />
      </div>
    </div>
  );
}

/** Small front-of-card used on the details (back) view and push page. */
export function MiniPass({ cfg, state, brand }: { cfg: CardConfig; state: CardState; brand: string }) {
  const d = cfg.design;
  const v = passViewFor(cfg, state);
  return (
    <div lang={langOf(cfg)} className="overflow-hidden rounded-2xl shadow-lg" style={{ background: d.bg, color: d.text }}>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-2">
          <BrandMark cfg={cfg} brand={brand} size={24} />
          <span className="truncate text-[13px] font-bold leading-[1.6]"><bdi>{brand}</bdi></span>
        </span>
        <span className="shrink-0 text-end text-[12px] font-semibold">
          <small className="ms-1 text-[9px] font-normal" style={{ color: mutedOn(d.text, d.bg) }}>{v.headerLabel}</small> <bdi dir={textDir(v.headerValue)}>{v.headerValue}</bdi>
        </span>
      </div>
      <PassStrip cfg={cfg} state={state} compact />
    </div>
  );
}
