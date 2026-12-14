"use client";

// One date picker for the whole app: segmented dd / mm / yyyy (+ optional HH:MM, 24h), always LTR digits,
// independent of the browser locale. Values in and out are ISO: "yyyy-mm-dd" or "yyyy-mm-ddTHH:MM".
// Incomplete or impossible dates emit "" (and show an Arabic hint), never a half-filled string.
// Pass `name` to also render a hidden input for plain <form action={serverAction}> usage.

import { latinDigits } from "@/lib/digits";
import { useEffect, useId, useMemo, useRef, useState } from "react";

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const WEEK = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

type Parts = { d: string; m: string; y: string; hh: string; mi: string };

function fromIso(v: string | undefined | null): Parts {
  const s = String(v ?? "");
  const mt = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!mt) return { d: "", m: "", y: "", hh: "", mi: "" };
  return { y: mt[1], m: mt[2], d: mt[3], hh: mt[4] ?? "", mi: mt[5] ?? "" };
}

function validDate(y: number, m: number, d: number) {
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1)) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toIso(p: Parts, withTime: boolean): string {
  if (p.d.length < 1 || p.m.length < 1 || p.y.length !== 4) return "";
  const y = +p.y, m = +p.m, d = +p.d;
  if (!validDate(y, m, d)) return "";
  const date = `${p.y}-${pad(m)}-${pad(d)}`;
  if (!withTime) return date;
  const hh = p.hh === "" ? NaN : +p.hh, mi = p.mi === "" ? 0 : +p.mi;
  if (!(hh >= 0 && hh <= 23 && mi >= 0 && mi <= 59)) return "";
  return `${date}T${pad(hh)}:${pad(mi)}`;
}

/** "yyyy-mm-dd[THH:MM]" → "dd/mm/yyyy[ HH:MM]" for display. */
export function formatIsoDmy(v: string | null | undefined) {
  const p = fromIso(v);
  if (!p.y) return "";
  return `${p.d}/${p.m}/${p.y}${p.hh ? ` ${p.hh}:${p.mi || "00"}` : ""}`;
}

export function DateField({
  value,
  onChange,
  name,
  withTime = false,
  min,
  max,
  label = "التاريخ",
  id,
  invalid = false,
  size = "md",
  className = "",
  testId,
  required = false,
}: {
  value?: string | null;
  onChange?: (iso: string) => void;
  name?: string;
  withTime?: boolean;
  min?: string;
  max?: string;
  label?: string;
  id?: string;
  invalid?: boolean;
  size?: "sm" | "md";
  className?: string;
  testId?: string;
  required?: boolean;
}) {
  const auto = useId();
  const baseId = id ?? `df-${auto}`;
  const [parts, setParts] = useState<Parts>(() => fromIso(value));
  const lastEmit = useRef<string>(toIso(fromIso(value), withTime));
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const refs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  // follow external value changes (reset / preset buttons) without clobbering what the user is typing
  useEffect(() => {
    const ext = String(value ?? "");
    if (ext !== lastEmit.current) {
      lastEmit.current = ext;
      setParts(fromIso(ext));
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const iso = toIso(parts, withTime);
  const dateOnly = iso.slice(0, 10);
  const touched = Object.values(parts).some(Boolean);
  const incomplete = touched && !iso;
  const outOfRange = !!dateOnly && ((min && dateOnly < min.slice(0, 10)) || (max && dateOnly > max.slice(0, 10)));
  const hint = incomplete
    ? withTime ? "أكمل التاريخ والوقت بصيغة يوم/شهر/سنة ساعة:دقيقة" : "أكمل التاريخ بصيغة يوم/شهر/سنة"
    : outOfRange
      ? min && dateOnly < min.slice(0, 10) ? `التاريخ يجب ألا يسبق ${formatIsoDmy(min.slice(0, 10))}` : `التاريخ يجب ألا يتجاوز ${formatIsoDmy(max!.slice(0, 10))}`
      : "";

  function emit(next: Parts) {
    setParts(next);
    const out = toIso(next, withTime);
    lastEmit.current = out;
    onChange?.(out);
  }

  const order: (keyof Parts)[] = withTime ? ["d", "m", "y", "hh", "mi"] : ["d", "m", "y"];
  const maxLen: Record<keyof Parts, number> = { d: 2, m: 2, y: 4, hh: 2, mi: 2 };
  const aria: Record<keyof Parts, string> = { d: "اليوم", m: "الشهر", y: "السنة", hh: "الساعة", mi: "الدقيقة" };
  const ph: Record<keyof Parts, string> = { d: "يوم", m: "شهر", y: "سنة", hh: "س", mi: "د" }; // Arabic hints; the hour and minute boxes are 2.1em wide, so the short forms

  const bad = invalid || !!hint;
  const h = size === "sm" ? "h-8 text-[13px] max-md:h-11" : "h-10 text-sm max-md:h-11";
  const seg = (k: keyof Parts, i: number) => (
    <input
      key={k}
      ref={refs[i]}
      id={i === 0 ? baseId : undefined}
      inputMode="numeric"
      autoComplete="off"
      aria-label={`${label} — ${aria[k]}`}
      aria-invalid={bad || undefined}
      placeholder={ph[k]}
      value={parts[k]}
      data-testid={testId ? `${testId}-${k}` : undefined}
      onChange={(e) => {
        const v = latinDigits(e.target.value).replace(/\D/g, "").slice(0, maxLen[k]);
        emit({ ...parts, [k]: v });
        if (v.length === maxLen[k] && i < order.length - 1) refs[i + 1].current?.focus();
      }}
      onKeyDown={(e) => {
        if (e.key === "Backspace" && !parts[k] && i > 0) { e.preventDefault(); refs[i - 1].current?.focus(); }
        if ((e.key === "/" || e.key === ":" || e.key === "-") && i < order.length - 1) { e.preventDefault(); refs[i + 1].current?.focus(); }
      }}
      onBlur={() => {
        // 7 → 07 for day/month/hour/minute once the user leaves the segment
        if (k !== "y" && parts[k].length === 1) emit({ ...parts, [k]: pad(+parts[k]) });
      }}
      className={`en w-full min-w-0 bg-transparent text-center outline-none placeholder:text-slate-400 ${k === "y" ? "max-w-[3.4em]" : "max-w-[2.1em]"}`}
    />
  );

  return (
    <div ref={wrap} className={`relative ${className}`} data-testid={testId}>
      <div
        dir="ltr"
        role="group"
        aria-label={label}
        className={`inline-flex ${h} max-w-full items-center gap-0.5 rounded-md border bg-white ps-2 pe-1 transition focus-within:ring-2 focus-within:ring-amber/30 ${bad ? "border-bad" : "border-line focus-within:border-amber"}`}
      >
        {seg("d", 0)}<span className="text-slate-400">/</span>{seg("m", 1)}<span className="text-slate-400">/</span>{seg("y", 2)}
        {withTime && (<><span className="mx-1 h-4 w-px bg-line" aria-hidden />{seg("hh", 3)}<span className="text-slate-400">:</span>{seg("mi", 4)}</>)}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`${label} — فتح التقويم`}
          aria-expanded={open}
          className="ms-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-mut hover:bg-canvas hover:text-navy max-md:-me-1 max-md:h-11 max-md:w-11"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
        </button>
      </div>
      {name && <input type="hidden" name={name} value={iso} required={required} />}
      {hint && <p className="mt-1 text-[11.5px] text-bad" role="alert">{hint}</p>}
      {open && (
        <Calendar
          value={dateOnly}
          min={min?.slice(0, 10)}
          max={max?.slice(0, 10)}
          onPick={(d) => {
            const [y, m, dd] = d.split("-");
            emit({ ...parts, y, m, d: dd, hh: withTime ? parts.hh || "09" : "", mi: withTime ? parts.mi || "00" : "" });
            setOpen(false);
            refs[0].current?.focus();
          }}
        />
      )}
    </div>
  );
}

function Calendar({ value, min, max, onPick }: { value: string; min?: string; max?: string; onPick: (iso: string) => void }) {
  // "today" is the Riyadh calendar day (UTC+3), whatever the browser's time zone
  const [todayIso] = useState(() => {
    const today = new Date(Date.now() + 3 * 3600 * 1000);
    return `${today.getUTCFullYear()}-${pad(today.getUTCMonth() + 1)}-${pad(today.getUTCDate())}`;
  });
  const start = value || todayIso;
  const [ym, setYm] = useState({ y: +start.slice(0, 4), m: +start.slice(5, 7) });
  const cells = useMemo(() => {
    const first = new Date(Date.UTC(ym.y, ym.m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
    return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)] as (number | null)[];
  }, [ym]);
  const step = (n: number) => setYm(({ y, m }) => { const t = m - 1 + n; return { y: y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 + 1 }; });
  return (
    <div className="absolute start-0 top-full z-50 mt-1 w-[248px] rounded-xl border border-line bg-white p-2.5 shadow-lg max-md:w-[min(320px,calc(100vw-32px))]" role="dialog" aria-label="اختيار التاريخ">
      <div className="mb-1.5 flex items-center justify-between">
        <button type="button" onClick={() => step(-1)} aria-label="الشهر السابق" className="grid h-7 w-7 place-items-center rounded-md hover:bg-canvas max-md:h-11 max-md:w-11">›</button>
        <span className="text-[13px] font-semibold text-navy">{MONTHS[ym.m - 1]} <span className="en">{ym.y}</span></span>
        <button type="button" onClick={() => step(1)} aria-label="الشهر التالي" className="grid h-7 w-7 place-items-center rounded-md hover:bg-canvas max-md:h-11 max-md:w-11">‹</button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10.5px] text-mut">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="mt-0.5 grid grid-cols-7 gap-0.5">
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const iso = `${ym.y}-${pad(ym.m)}-${pad(d)}`;
          const off = (min && iso < min) || (max && iso > max);
          const on = iso === value;
          return (
            <button
              key={iso}
              type="button"
              disabled={!!off}
              title={off ? "خارج النطاق المسموح" : undefined}
              onClick={() => onPick(iso)}
              aria-label={`${d} ${MONTHS[ym.m - 1]} ${ym.y}`}
              aria-pressed={on}
              className={`en h-7 rounded-md text-[12px] max-md:h-11 max-md:text-[13px] ${on ? "bg-navy font-semibold text-white" : iso === todayIso ? "ring-1 ring-amber" : ""} ${off ? "cursor-not-allowed text-slate-300" : on ? "" : "hover:bg-canvas"}`}
            >
              {d}
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => onPick(todayIso)} disabled={!!((min && todayIso < min) || (max && todayIso > max))} className="mt-1.5 w-full rounded-md py-1 text-[12px] text-navy hover:bg-canvas disabled:text-slate-300 max-md:min-h-11">اليوم</button>
    </div>
  );
}

/** 24h HH:MM segments, independent of locale (no AM/PM). Value "HH:MM". */
export function TimeField({ value, onChange, label = "الوقت", invalid = false, className = "", name }: { value?: string; onChange?: (v: string) => void; label?: string; invalid?: boolean; className?: string; name?: string }) {
  const [hh0, mi0] = String(value ?? "").split(":");
  const [p, setP] = useState({ hh: hh0 ?? "", mi: mi0 ?? "" });
  const last = useRef(String(value ?? ""));
  useEffect(() => {
    const ext = String(value ?? "");
    if (ext !== last.current) { last.current = ext; const [a, b] = ext.split(":"); setP({ hh: a ?? "", mi: b ?? "" }); }
  }, [value]);
  const r0 = useRef<HTMLInputElement>(null), r1 = useRef<HTMLInputElement>(null);
  const out = (q: { hh: string; mi: string }) => (q.hh !== "" && +q.hh <= 23 && q.mi !== "" && +q.mi <= 59 ? `${pad(+q.hh)}:${pad(+q.mi)}` : "");
  const emit = (q: { hh: string; mi: string }) => { setP(q); const o = out(q); last.current = o; onChange?.(o); };
  const bad = invalid || ((p.hh !== "" || p.mi !== "") && !out(p));
  const one = (k: "hh" | "mi", ref: React.RefObject<HTMLInputElement | null>, next?: React.RefObject<HTMLInputElement | null>, prev?: React.RefObject<HTMLInputElement | null>) => (
    <input
      ref={ref}
      inputMode="numeric"
      placeholder={k === "hh" ? "س" : "د"}
      aria-label={`${label} — ${k === "hh" ? "الساعة" : "الدقيقة"}`}
      value={p[k]}
      onChange={(e) => { const v = latinDigits(e.target.value).replace(/\D/g, "").slice(0, 2); emit({ ...p, [k]: v }); if (v.length === 2) next?.current?.focus(); }}
      onKeyDown={(e) => { if (e.key === "Backspace" && !p[k]) prev?.current?.focus(); if (e.key === ":") { e.preventDefault(); next?.current?.focus(); } }}
      onBlur={() => { if (p[k].length === 1) emit({ ...p, [k]: pad(+p[k]) }); }}
      className="en w-[2.1em] bg-transparent text-center outline-none placeholder:text-slate-400"
    />
  );
  return (
    <span className={className}>
      <span dir="ltr" role="group" aria-label={label} className={`inline-flex h-10 items-center rounded-md border bg-white px-2 text-sm focus-within:ring-2 focus-within:ring-amber/30 ${bad ? "border-bad" : "border-line focus-within:border-amber"}`}>
        {one("hh", r0, r1)}<span className="text-slate-400">:</span>{one("mi", r1, undefined, r0)}
      </span>
      {name && <input type="hidden" name={name} value={out(p)} />}
    </span>
  );
}
