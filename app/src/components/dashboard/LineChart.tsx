"use client";
import { useEffect, useRef, useState } from "react";

/** `tipOnly` rows appear in the tooltip (e.g. a breakdown) without drawing a line; `sub` indents them. */
export type Series = { name: string; color: string; values: number[]; tipOnly?: boolean; sub?: boolean };

const num = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Number.isFinite(n) ? Math.round(n) : 0);

/** Round y-axis ticks (1/2/2.5/5 × 10ⁿ, whole numbers only): 0, step, 2·step … ≥ max, 3–5 ticks. */
function niceTicks(v: number) {
  if (v <= 0) return [0, 1, 2, 3, 4];
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const step = Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 && p >= 10 ? 2.5 : n <= 5 ? 5 : 10) * p);
  const top = Math.ceil(v / step) * step;
  const out: number[] = [];
  for (let t = 0; t <= top + 1e-9; t += step) out.push(t);
  return out;
}

/**
 * Inline-SVG multi-line chart with a hover/touch crosshair + tooltip.
 * Time runs right → left (RTL): the first bucket is on the right, the latest on the left; the y-axis sits on the right.
 * All text (axes, unit, tooltip) is HTML laid over the SVG — Arabic inside SVG <text> renders badly in WebKit.
 */
export function LineChart({ labels, tips, series, unit, height = 220, emptyAction }: { labels: string[]; tips?: string[]; series: Series[]; unit: "sar" | "num"; height?: number; emptyAction?: React.ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const drawn = series.filter((s) => !s.tipOnly);
  const H = W < 480 ? Math.min(height, 180) : height;
  const n = labels.length;
  const ticks = niceTicks(Math.max(0, ...drawn.flatMap((s) => s.values)));
  const max = ticks[ticks.length - 1];
  const tickText = (t: number) => num(t);
  // the y-axis column is as wide as its longest label (≈6px per glyph at 10px)
  const padR = Math.max(30, 10 + Math.max(...ticks.map((t) => tickText(t).length)) * 6.2);
  const padL = 14, padT = unit === "sar" ? 18 : 10, padB = 24;
  const iw = W - padL - padR;
  const ih = H - padT - padB;
  const xx = (i: number) => (n <= 1 ? padL + iw / 2 : W - padR - (i / (n - 1)) * iw);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  // label every k-th bucket counted from the latest one, so "today" / the current month is always labelled
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(iw / 70))));
  const shown = (i: number) => (n - 1 - i) % every === 0;
  const empty = drawn.every((s) => s.values.every((v) => !v));
  const pct = (x: number) => `${(x / W) * 100}%`;
  const money = (v: number) => (
    <span dir="rtl" className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <bdi className="en">{num(v)}</bdi>
      {unit === "sar" && <span className="text-[0.85em] font-normal">ر.س</span>}
    </span>
  );

  function move(e: React.PointerEvent) {
    const svg = ref.current;
    if (!svg || n === 0) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = n <= 1 ? 0 : Math.round(((W - padR - px) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  const tipLeftPct = hover === null ? 0 : (xx(hover) / W) * 100;
  return (
    <div ref={wrap} className="relative" onPointerLeave={() => setHover(null)}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-pan-y select-none" role="img" aria-label="رسم بياني خطي" onPointerMove={move} onPointerDown={move}>
        {ticks.map((t, k) => (
          <line key={k} x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#E2E8F0" strokeWidth={1} strokeDasharray={k === 0 ? undefined : "3 4"} />
        ))}
        {hover !== null && <line x1={xx(hover)} x2={xx(hover)} y1={padT} y2={padT + ih} stroke="#94A3B8" strokeWidth={1} />}
        {/* draw the total first so the parts stay visible on top of it */}
        {drawn.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={s.values.map((v, i) => `${xx(i)},${y(v)}`).join(" ")} />
            {hover !== null && <circle cx={xx(hover)} cy={y(s.values[hover] ?? 0)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />}
          </g>
        ))}
      </svg>
      {/* y-axis (right) */}
      <div className="pointer-events-none absolute inset-0 text-[10px] leading-none text-mut" aria-hidden>
        {unit === "sar" && <span className="absolute top-0 text-left" style={{ right: 0, width: padR - 6 }}>ر.س</span>}
        {ticks.map((t, k) => (
          <span key={k} className="en absolute -translate-y-1/2 text-left" style={{ top: `${(y(t) / H) * 100}%`, right: 0, width: padR - 6 }}>{tickText(t)}</span>
        ))}
        {/* x-axis */}
        {labels.map((l, i) =>
          shown(i) ? (
            <span
              key={i}
              className={`absolute bottom-1 whitespace-nowrap ${n > 1 && i === n - 1 ? "" : n > 1 && i === 0 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: n > 1 && i === n - 1 ? pct(Math.max(0, xx(i) - 12)) : n > 1 && i === 0 ? pct(Math.min(W, xx(i) + 12)) : pct(xx(i)) }}
            >
              {l}
            </span>
          ) : null,
        )}
      </div>
      {empty && (
        <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-2.5 pb-6 text-center" data-testid="chart-empty">
          <p className="rounded bg-white/90 px-2 text-xs text-mut">لا توجد بيانات كافية بعد</p>
          {emptyAction && <div className="pointer-events-auto">{emptyAction}</div>}
        </div>
      )}
      {hover !== null && (
        <div
          dir="rtl"
          role="status"
          className="pointer-events-none absolute top-1 z-10 min-w-44 -translate-x-1/2 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: `${Math.min(82, Math.max(18, tipLeftPct))}%` }}
        >
          <b className="mb-1.5 block whitespace-nowrap text-navy">{tips?.[hover] ?? labels[hover]}</b>
          {series.map((s) => (
            <div key={s.name} className={`flex items-center justify-between gap-4 ${s.sub ? "ps-4 text-[11px]" : ""}`}>
              <span className="flex items-center gap-1.5 whitespace-nowrap text-mut">
                <i className={`inline-block shrink-0 rounded-full ${s.sub ? "h-1.5 w-1.5" : "h-2 w-2"}`} style={{ background: s.color }} />
                {s.name}
              </span>
              <b className={s.sub ? "font-medium text-mut" : "text-ink"}>{money(s.values[hover] ?? 0)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
