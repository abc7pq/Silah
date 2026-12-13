import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { arCount } from "./plural";
import { EmptyState, type StateAction } from "@/components/ui/States";

/** Validated categorical palette (light surface): blue, amber, pink, green + neutral gray. */
export const C = { blue: "#1D4ED8", amber: "#B98322", pink: "#DB2777", gray: "#94A3B8", teal: "#0D9488", green: "#047857" };

export const fmtN = (n: number, digits = 0) => new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(Number.isFinite(n) ? n : 0);
/** Money number per the glossary: whole riyals without «.00»; `exact` keeps halalas as two digits («37.50»). */
export const fmtSar = (n: number, exact = false) => {
  const v = Number.isFinite(n) ? n : 0;
  if (!exact || Math.abs(v - Math.round(v)) < 0.005) return fmtN(Math.round(v));
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
};
/** Plain-text money («1,200 ر.س», no-break space) for titles / aria labels. */
export const fmtS = (n: number, exact = false) => `${fmtSar(n, exact)} ر.س`;

/**
 * Money for display: the number first in reading order (on the right in RTL), the currency after it,
 * as the glossary writes «1,200 ر.س». The number is an isolated LTR run so separators never flip.
 */
export function Money({ v, exact, digits, className = "", cur = "text-[0.62em]" }: { v: number; exact?: boolean; digits?: number; className?: string; cur?: string }) {
  return (
    <span dir="rtl" className={`inline-flex items-baseline gap-[0.25em] whitespace-nowrap ${className}`}>
      <bdi className="en">{digits !== undefined ? fmtN(v, digits) : fmtSar(v, exact)}</bdi>
      {/* round 22: the currency is small, so never the big number's light weight (no thin small text) */}
      <span className={`font-normal ${cur}`}>ر.س</span>
    </span>
  );
}

export const VISIT_FORMS: [string, string, string, string] = ["زيارة واحدة", "زيارتان", "زيارات", "زيارة"];
export const CUSTOMER_FORMS: [string, string, string, string] = ["عميل واحد", "عميلان", "عملاء", "عميلا"];

/**
 * Info icon with a popover (hover, keyboard focus and tap). The popover is laid out against the nearest
 * positioned ancestor (the tile / header row, which must be `relative`) and drops below it at full width,
 * so it never runs off a phone screen; it is display:none until shown, so it never widens the page.
 */
export function InfoTip({ text, label }: { text: string; label: string }) {
  return (
    <span className="group/tip inline-flex">
      <button type="button" className="-m-1 grid h-6 w-6 place-items-center rounded-full text-mut outline-none hover:text-navy focus-visible:ring-2 focus-visible:ring-navy/40" aria-label={`عن «${label}»: ${text}`}>
        <Icon name="info" size={13} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute inset-x-2 top-full z-30 mt-1 hidden rounded-md bg-navy px-3 py-2 text-start text-[12px] font-normal leading-relaxed text-white shadow-lg group-focus-within/tip:block group-hover/tip:block"
      >
        {text}
      </span>
    </span>
  );
}

/** Empty chart: the shared empty state (compact) with one sentence of context and ONE next action. */
export function NoData({ text = "لا توجد بيانات كافية بعد", body, icon = "star", action }: { text?: string; body?: ReactNode; icon?: string; action?: StateAction | ReactNode }) {
  return <EmptyState bare compact heading="p" icon={icon} title={text} body={body} action={action} testId="chart-empty" />;
}

/** % change pill: up = green, down = red; `invert` for metrics where lower is better. */
export function Pill({ v, invert = false }: { v: number | null; invert?: boolean }) {
  if (v === null) return <span className="bd bd-bl bg-info/10 text-info" title="لا توجد بيانات في الفترة السابقة للمقارنة">جديد</span>;
  const r = Math.round(v);
  if (r === 0) return <span className="bd bd-gr" title="بلا تغيير عن الفترة السابقة"><span className="en">0%</span></span>;
  const good = invert ? r < 0 : r > 0;
  return (
    <span className={`bd ${good ? "bd-ok" : "bd-red"}`} title={`${r > 0 ? "ارتفاع" : "انخفاض"} عن الفترة السابقة`}>
      <span className="en">{r > 0 ? "▲" : "▼"} {Math.abs(r) > 999 ? "999+" : Math.abs(r)}%</span>
      <span className="sr-only">{r > 0 ? " ارتفاع" : " انخفاض"} عن الفترة السابقة</span>
    </span>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mut">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  );
}

/** Donut with a 2px surface gap between segments; centre shows the total (HTML overlay — no Arabic inside SVG text). */
export function Donut({ items, center, sub, size = 150, money }: { items: { label: string; value: number; color: string }[]; center: ReactNode; sub: string; size?: number; money?: boolean }) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  const R = 52, w = 16, c = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={sub}>
          <circle cx={70} cy={70} r={R} fill="none" stroke="#F1F5F9" strokeWidth={w} />
          {total > 0 &&
            items.map((i) => {
              const len = (Math.max(0, i.value) / total) * c;
              const gap = items.filter((x) => x.value > 0).length > 1 ? 2 : 0;
              const el = len > 0 && (
                <circle key={i.label} cx={70} cy={70} r={R} fill="none" stroke={i.color} strokeWidth={w} strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-off} transform="rotate(-90 70 70)">
                  <title>{`${i.label}: ${money ? fmtS(i.value) : fmtN(i.value)}`}</title>
                </circle>
              );
              off += len;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center" aria-hidden>
          <b className="en text-[15px] leading-tight text-navy">{center}</b>
          <span className="text-[10px] text-mut">{sub}</span>
        </div>
      </div>
      <ul className="min-w-0 space-y-1.5 text-sm">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-2">
            <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: i.color }} />
            <span className="text-mut">{i.label}</span>
            <b className="ms-auto ps-3 text-ink">{money ? <Money v={i.value} /> : <bdi className="en">{fmtN(i.value)}</bdi>}</b>
            <span className="en w-10 text-end text-xs text-mut">{total ? Math.round((i.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars, one hue (magnitude). */
export function HBars({ rows, color = C.blue, fmt, forms }: { rows: { label: string; value: number }[]; color?: string; fmt?: "sar"; forms?: [string, string, string, string] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[110px_1fr_auto] items-center gap-2 text-xs sm:grid-cols-[130px_1fr_auto]">
          <span className="truncate text-mut" title={r.label}>{r.label}</span>
          <span className="h-3 overflow-hidden rounded-e bg-canvas" title={`${r.label}: ${fmt === "sar" ? fmtS(r.value) : forms ? arCount(r.value, forms) : fmtN(r.value)}`}>
            <span className="block h-full rounded-e" style={{ width: `${(r.value / max) * 100}%`, background: color, minWidth: r.value ? 4 : 0 }} />
          </span>
          <b className="min-w-8 text-end text-ink">{fmt === "sar" ? <Money v={r.value} /> : <bdi className="en">{fmtN(r.value)}</bdi>}</b>
        </li>
      ))}
    </ul>
  );
}

/**
 * Vertical bars over time with a hover/focus tooltip. Time runs right → left like the line chart
 * (RTL flex: the first bucket sits on the right). Axis labels sit under their own bar; the latest
 * bucket is always labelled.
 */
export function VBars({ labels, tips, values, color = C.blue, forms = VISIT_FORMS }: { labels: string[]; tips?: string[]; values: number[]; color?: string; forms?: [string, string, string, string] }) {
  const max = Math.max(1, ...values);
  const n = labels.length;
  // long labels (month names) get fewer ticks so they never touch at phone width
  const every = Math.max(1, Math.ceil(n / (Math.max(0, ...labels.map((l) => l.length)) > 6 ? 5 : 8)));
  const shown = (i: number) => (n - 1 - i) % every === 0;
  return (
    <div>
      <div className="flex h-36 items-end gap-[2px] border-b border-line" role="list" aria-label="رسم أعمدة">
        {values.map((v, i) => {
          const edge = i < n * 0.2 ? "right-0" : i > n * 0.8 ? "left-0" : "left-1/2 -translate-x-1/2";
          return (
            <div key={i} role="listitem" tabIndex={0} className="group relative flex h-full flex-1 items-end outline-none" aria-label={`${tips?.[i] ?? labels[i]}: ${arCount(v, forms)}`}>
              <i className="block w-full rounded-t-[3px] transition-opacity group-hover:opacity-80" style={{ height: `${(v / max) * 100}%`, background: color, minHeight: v ? 3 : 0 }} />
              <span className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded bg-navy px-2 py-1 text-[11px] text-white shadow group-hover:block group-focus:block ${edge}`}>
                {tips?.[i] ?? labels[i]}: <b>{arCount(v, forms)}</b>
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-mut" aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className="relative h-3.5 flex-1">
            {shown(i) && <span className={`absolute top-0 whitespace-nowrap ${i === n - 1 ? "left-0" : i === 0 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>{l}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Grouped horizontal bars: age group × gender. */
export function AgeGender({ rows }: { rows: { label: string; m: number; f: number }[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.m, r.f]));
  return (
    <div>
      <Legend items={[{ label: "ذكور", color: C.blue }, { label: "إناث", color: C.pink }]} />
      <ul className="mt-3 space-y-2.5">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[70px_1fr] items-center gap-2 text-xs">
            <span className="text-mut"><bdi>{r.label}</bdi></span>
            <span className="space-y-[2px]">
              {([["m", C.blue, "ذكور"], ["f", C.pink, "إناث"]] as const).map(([k, col, l]) => (
                <span key={k} className="flex items-center gap-1.5" title={`${r.label} · ${l}: ${r[k]}`}>
                  <span className="block h-2.5 rounded-e" style={{ width: `${(r[k] / max) * 85}%`, background: col, minWidth: r[k] ? 4 : 0 }} />
                  <span className="en text-[10px] text-mut">{r[k] || ""}</span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Stars({ n }: { n: number }) {
  return (
    <span className="text-amber" aria-label={`${n} من 5`}>
      {"★".repeat(Math.max(0, Math.min(5, n)))}
      <span className="text-line">{"★".repeat(5 - Math.max(0, Math.min(5, n)))}</span>
    </span>
  );
}
