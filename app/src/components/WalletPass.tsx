// Wallet-style pass + phone frames + lock-screen notification. Pure presentational (server- and client-safe).
import { easeGradient } from "@/lib/easeGradient";
import { Icon } from "./Icon";
import type { CardConfig, CardState } from "@/lib/cardModel";
import { EMPTY_STATE } from "@/lib/cardModel";
import { passViewFor } from "./customer/view";
import { StampGrid } from "./customer/StampGrid";
import { OfferChips } from "./customer/OfferChips";

export { StampGrid, OfferChips };
import { StampIcon } from "./builder/stampIcons";
import { QrSlot } from "./builder/QrSlot";
import { LazyLinear } from "./builder/LazyBarcode";
import { SAMPLE_DATE, SAMPLE_DATE_HIJRI, SAMPLE_TIME } from "@/config/samples";
import { mutedOn } from "./ui/color";

/** Sample serial shown in previews (builder, templates) when the pass has no real serial yet. */
export const SAMPLE_SERIAL = "100245-883-120";

type PassProps = {
  cfg: CardConfig;
  state?: CardState;
  brand?: string;
  /** Real, scannable QR image (data URL). Used when the card's barcode is QR. */
  qr?: string | null;
  /** Card serial: encoded in PDF417 / Code128 and shown under the barcode. Previews fall back to SAMPLE_SERIAL. */
  code?: string;
  variant?: "apple" | "google";
  /** Text encoded in the preview QR when no `qr` image is given (e.g. the short link). */
  link?: string;
};



function BarcodeBox({ cfg, qr, code, link, label, compact, hint }: { cfg: CardConfig; qr?: string | null; code?: string; link?: string; label?: string; compact?: boolean; hint?: string }) {
  const mode = cfg.settings.barcode;
  const serial = code || SAMPLE_SERIAL;
  if (mode === "none") {
    // no barcode: the serial is the identifier — staff type it into the scanner search
    return (
      <div className="mt-3 flex flex-col items-center" data-barcode="none">
        <div className="rounded-lg bg-white px-3 py-2 text-center shadow-sm">
          <div className="text-[8.5px] text-slate-500">رقم البطاقة</div>
          <div className="en zero text-[14px] font-semibold tracking-[0.14em] text-slate-800">{serial}</div>
        </div>
        <div className="mt-1.5 max-w-[210px] text-center text-[9.5px] leading-snug opacity-70">يبحث الموظف عن البطاقة بهذا الرقم في الماسح</div>
      </div>
    );
  }
  let body: React.ReactNode;
  if (mode === "pdf417" || mode === "code128") {
    body = <LazyLinear sym={mode} text={serial} width={compact ? 168 : 186} />;
  } else if (qr) {
    // eslint-disable-next-line @next/next/no-img-element
    body = <img src={qr} alt="رمز البطاقة" width={104} height={104} className="block h-[104px] w-[104px]" />;
  } else {
    body = <QrSlot text={link || code || `silah:${cfg.name}`} size={compact ? 92 : 104} />;
  }
  return (
    <div className="mt-3 flex flex-col items-center">
      <div className="rounded-lg bg-white px-2 py-2 shadow-sm">
        {body}
        {(code || mode !== "qr") && <div className="en zero mt-1 text-center text-[10px] font-medium tracking-[0.18em] text-slate-600">{serial}</div>}
        {(!code || code === SAMPLE_SERIAL) && <span className="sr-only">باركود للمعاينة</span>}
      </div>
      {label ? <div className="mt-1.5 text-center text-[10px]" style={{ color: hint }}>{label}</div> : null}
    </div>
  );
}


function initial(cfg: CardConfig, brand?: string) {
  return (brand || cfg.info.companyName || cfg.name || "ص").trim().charAt(0) || "ص";
}

/** Brand mark: uploaded logo (wide, 480×150) or a coloured initial. */
function Logo({ cfg, size = 26, brand }: { cfg: CardConfig; size?: number; brand?: string }) {
  if (cfg.design.logo)
    // Apple Wallet logo slot: up to ~160×50 pt, drawn at the start of the header. The wordmark already spells the name.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={cfg.design.logo} alt={brand || cfg.info.companyName || ""} className="min-w-0 object-contain object-right" style={{ height: size, maxWidth: size * 4 }} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-[8px] font-bold" style={{ width: size, height: size, background: cfg.design.stampOn, color: cfg.design.bg, fontSize: size * 0.55 }}>
      {initial(cfg, brand)}
    </span>
  );
}

/** Round mark (Google Wallet / notifications): card icon → logo → initial. */
export function CircleMark({ cfg, size = 28, brand }: { cfg: CardConfig; size?: number; brand?: string }) {
  const src = cfg.design.pushIcon || cfg.design.logo;
  if (src)
    // pushIcon is square (cover); a wide logo is fitted whole on its card colour instead of being cropped to one letter
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={`shrink-0 rounded-full ${cfg.design.pushIcon ? "bg-white object-cover" : "object-contain p-[3px]"}`} style={{ width: size, height: size, background: cfg.design.pushIcon ? undefined : cfg.design.bg }} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-full font-bold" style={{ width: size, height: size, background: cfg.design.stampOn, color: cfg.design.bg, fontSize: size * 0.5 }}>
      {initial(cfg, brand)}
    </span>
  );
}

export function WalletPass({ cfg, state = EMPTY_STATE, brand, qr, code, variant = "apple", badge, link }: PassProps & { badge?: string }) {
  const d = cfg.design;
  const v = passViewFor(cfg, state);
  const title = brand || cfg.info.companyName || cfg.name;
  // two long values side by side (two dd/mm/yyyy dates on the multipass) overflow the mock-up's ~210px (≈11.5em at 16px);
  // estimate their width (digits/Latin ≈ .62em, Arabic ≈ .5em, spaces ≈ .3em) and step the size down only when they would not fit
  const em = (t: string) => [...t].reduce((n, ch) => n + (/[0-9A-Za-z]/.test(ch) ? 0.62 : /s/.test(ch) ? 0.3 : 0.5), 0);
  const valSize = v.fields.slice(0, 2).reduce((n, f) => n + em(String(f.value)), 0) > 11 ? "text-[13.5px]" : "text-[16px]";
  const hasImg = !!d.stripImage;
  const strip = (
    <div
      className="relative overflow-hidden"
      style={{
        background: hasImg ? `url("${d.stripImage}") center/cover, ${d.stripBg}` : easeGradient("135deg", d.stripBg, d.bg),
        minHeight: 96,
      }}
    >
      {hasImg && <div className="scrim-strip absolute inset-0" />}
      {badge && (
        <div className="absolute bottom-1.5 end-2 z-[1] flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[9.5px] text-white backdrop-blur">
          {badge}
          <StampIcon name={d.stampIconOn} size={11} />
        </div>
      )}
      <div className={`relative px-3 py-2.5 ${badge ? "pb-6" : ""}`}>
        {v.grid ? (
          <>
            <StampGrid cfg={cfg} total={v.grid.total} filled={v.grid.filled} onImage={hasImg} kind={v.grid.kind} />
            {v.offer && <div className="mt-2"><OfferChips text={v.offer} center /></div>}
          </>
        ) : (
          // the strip carries the offer sentence; the number lives in the header and the details in the two fields
          <div className="flex min-h-[76px] items-center px-0.5">{v.offer ? <OfferChips text={v.offer} /> : null}</div>
        )}
      </div>
    </div>
  );

  if (variant === "google") {
    return (
      <div className="overflow-hidden rounded-[22px] shadow-[0_6px_18px_rgba(14,59,67,.25)]" style={{ background: d.bg, color: d.text }}>
        <div className="flex items-center gap-2 px-4 pt-3.5 text-[12px]">
          {d.logo && !d.pushIcon ? (
            <Logo cfg={cfg} brand={title} size={26} />
          ) : (
            <>
              <CircleMark cfg={cfg} size={28} brand={brand} />
              <span className="truncate font-medium opacity-90"><bdi>{title}</bdi></span>
            </>
          )}
        </div>
        <div className="truncate px-4 pb-2 pt-2.5 text-[19px] font-semibold leading-snug"><bdi>{cfg.name}</bdi></div>
        <div className="grid grid-cols-2 gap-2 px-4 pb-1 text-[10px]">
          {v.fields.map((f, i) => (
            <div key={i} className={i ? "text-end" : ""}>
              <div style={{ color: mutedOn(d.text, d.bg) }}>{f.label}</div>
              <div className={`truncate ${valSize} font-medium`}><bdi dir="auto">{f.value}</bdi></div>
            </div>
          ))}
        </div>
        {v.notice && <div className="mx-4 mt-1 rounded-md bg-white/90 px-2 py-0.5 text-center text-[10px] font-semibold text-amber-800" data-stamp-notice>{v.notice}</div>}
        <div className="flex justify-center pb-3">
          <BarcodeBox cfg={cfg} qr={qr} code={code} link={link} compact />
        </div>
        {strip}
      </div>
    );
  }

  const muted = mutedOn(d.text, d.bg);
  return (
    <div className="overflow-hidden rounded-[14px] shadow-[0_4px_14px_rgba(14,59,67,.18)]" style={{ background: d.bg, color: d.text }}>
      <div className="flex min-h-[54px] items-center justify-between gap-3 px-3 pb-2 pt-2.5">
        <span className="flex min-w-0 items-center gap-2">
          <Logo cfg={cfg} brand={title} size={30} />
          {!d.logo && <span className="truncate text-[15px] font-semibold"><bdi>{title}</bdi></span>}
        </span>
        <span className="shrink-0 text-end leading-tight" data-header-field>
          <small className="block text-[10px] font-normal" style={{ color: muted }}>{v.headerLabel}</small>
          <span className="block whitespace-nowrap text-[16px] font-medium"><bdi dir="auto">{v.headerValue}</bdi></span>
        </span>
      </div>
      {strip}
      <div className="flex justify-between gap-3 px-3 pt-2.5">
        {v.fields.slice(0, 2).map((f, i) => (
          <div key={i} className={`min-w-0 ${i ? "text-end" : ""}`}>
            <div className="truncate text-[10px] leading-tight" style={{ color: muted }}>{f.label}</div>
            <div className={`overflow-hidden text-ellipsis whitespace-nowrap ${valSize} font-medium leading-snug`}><bdi dir="auto">{f.value}</bdi></div>
          </div>
        ))}
      </div>
      {v.notice && <div className="mx-3 mt-2 rounded-md bg-white/90 px-2 py-0.5 text-center text-[10px] font-semibold text-amber-800" data-stamp-notice>{v.notice}</div>}
      <div className="px-3 pb-3">
        <BarcodeBox cfg={cfg} qr={qr} code={code} link={link} label="اضغط ••• للتفاصيل" hint={muted} compact />
      </div>
    </div>
  );
}

/**
 * Lock-screen content with one notification bubble ("BRAND · الآن / text"); `also` adds more bubbles under it (a
 * promotion's start and end). Put inside <PhoneFrame wallet={false}>.
 */
export function NotificationPreview({ cfg, brand, text, when = "الآن", also = [] }: { cfg?: CardConfig; brand: string; text: string; when?: string; also?: { text: string; when: string }[] }) {
  return (
    <div className="pt-4">
      <div className="text-center text-[12px] font-medium text-white/85">{SAMPLE_DATE} · {SAMPLE_DATE_HIJRI}</div>
      <div className="en text-center text-[58px] font-light leading-none text-white">{SAMPLE_TIME}</div>
      <div className="mt-10 space-y-2">
        {[{ text, when }, ...also].map((n, k) => (
          <div key={k} className="flex gap-2.5 rounded-[16px] bg-white/85 px-3 py-2.5 text-[11.5px] text-slate-900 shadow-lg backdrop-blur">
            {cfg ? (
              <CircleMark cfg={cfg} size={30} brand={brand} />
            ) : (
              <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[8px] bg-navy text-white">
                <Icon name="bell" size={15} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="mb-0.5 flex items-center justify-between gap-2 text-[10.5px]">
                <b className="truncate font-semibold">{brand}</b>
                <span className="shrink-0 text-slate-500">{n.when}</span>
              </div>
              <div className="break-words leading-snug">{n.text}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Realistic phone frame. iPhone: dynamic island, status bar clock (SAMPLE_TIME), wallet "تم" + "•••". */
export function PhoneFrame({
  children,
  variant = "apple",
  width = 280,
  wallet = true,
  bg,
}: {
  children: React.ReactNode;
  variant?: "apple" | "google";
  width?: number;
  wallet?: boolean;
  bg?: string;
}) {
  const h = Math.round(width * 2.05);
  const dark = !!bg;
  const status = (
    <div className={`en flex items-center justify-between px-6 pt-3 text-[12px] font-semibold ${dark ? "text-white" : "text-slate-900"}`} dir="ltr">
      <span>{SAMPLE_TIME}</span>
      <span className="flex items-center gap-1">
        <svg width="16" height="10" viewBox="0 0 16 10" fill="currentColor"><rect x="0" y="6" width="3" height="4" rx="1" /><rect x="4.3" y="4" width="3" height="6" rx="1" /><rect x="8.6" y="2" width="3" height="8" rx="1" /><rect x="12.9" y="0" width="3" height="10" rx="1" /></svg>
        <svg width="14" height="10" viewBox="0 0 14 10" fill="currentColor"><path d="M7 2.2c2 0 3.8.8 5.2 2.1l1-1.1A8.9 8.9 0 0 0 7 .7 8.9 8.9 0 0 0 .8 3.2l1 1.1A7.4 7.4 0 0 1 7 2.2Z" /><path d="M7 5.1c1.2 0 2.3.5 3.2 1.3l1-1.1A6 6 0 0 0 7 3.6a6 6 0 0 0-4.2 1.7l1 1.1A4.6 4.6 0 0 1 7 5.1Z" /><path d="M7 7.9c.5 0 .9.2 1.2.5L7 9.7 5.8 8.4c.3-.3.7-.5 1.2-.5Z" /></svg>
        <svg width="22" height="11" viewBox="0 0 22 11" fill="none" stroke="currentColor"><rect x=".5" y=".5" width="18" height="10" rx="3" /><rect x="2" y="2" width="13" height="7" rx="1.6" fill="currentColor" /><path d="M20.5 4v3" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </span>
    </div>
  );
  return (
    <div
      className="relative shrink-0 rounded-[44px] bg-[#16181d] p-[6px] shadow-[0_18px_44px_-14px_rgba(14,59,67,.32),0_2px_6px_rgba(14,59,67,.08),inset_0_0_0_1.5px_#3a3f4a]"
      style={{ width, height: h }}
    >
      <div className="relative h-full overflow-hidden rounded-[38px]" style={{ background: bg ?? (variant === "apple" ? "#F2F2F7" : "#F1F3F4") }}>
        {variant === "apple" ? (
          <div className="absolute left-1/2 top-[9px] z-10 h-[24px] w-[84px] -translate-x-1/2 rounded-full bg-black" />
        ) : (
          <div className="absolute left-1/2 top-[11px] z-10 h-[11px] w-[11px] -translate-x-1/2 rounded-full bg-black" />
        )}
        {status}
        {wallet && variant === "apple" && (
          <div className="flex items-center justify-between px-4 pb-2 pt-3 text-[14px]">
            <span className="font-semibold text-[#0060df]">تم</span>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[#0060df]/12 text-[#0060df]">
              <Icon name="dots" size={16} strokeWidth={2.4} />
            </span>
          </div>
        )}
        {wallet && variant === "google" && (
          <div className="flex items-center justify-between px-4 pb-2 pt-3 text-[13px] text-slate-700">
            <Icon name="x" size={18} />
            <span className="font-medium">المحفظة</span>
            <Icon name="dots" size={18} />
          </div>
        )}
        <div className="px-3">{children}</div>
        <div className={`absolute bottom-[7px] left-1/2 h-[4px] w-[100px] -translate-x-1/2 rounded-full ${dark ? "bg-white/80" : "bg-black/80"}`} />
      </div>
    </div>
  );
}
