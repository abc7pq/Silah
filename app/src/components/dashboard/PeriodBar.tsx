"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DateField } from "@/components/ui/DateField";

export function PeriodBar({ periods, period, from, to, max, full = false }: { periods: readonly (readonly [string, string])[]; period: string; from: string; to: string; max: string; /** the short home was opened in full with «اعرض التقارير الآن» (?full=1): every period link keeps it (QA 2026-12-20 SIL-08) */ full?: boolean }) {
  const router = useRouter();
  const keep = full ? "&full=1" : "";
  const [open, setOpen] = useState(period === "custom");
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const err = !a || !b ? "اختر تاريخ البداية والنهاية." : a > b ? "تاريخ البداية بعد تاريخ النهاية." : "";
  return (
    // md:mt-7: the title row sits ~56px under the header like the reference; the margin vanishes once the bar sticks
    <div className="sticky top-0 z-20 -mx-4 mb-4 border-b md:mt-7 border-line bg-canvas/95 px-4 py-2.5 backdrop-blur md:-mx-[26px] md:px-[26px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">لوحة التحكم</h1>
        <nav className="no-scrollbar -mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1" aria-label="الفترة">
          {periods.map(([k, t]) =>
            k === "custom" ? (
              <button key={k} onClick={() => setOpen(!open)} className={`chip ${period === "custom" ? "chip-on" : ""}`} aria-expanded={open}>
                {t} ▾
              </button>
            ) : (
              <Link key={k} href={`/dashboard?period=${k}${keep}`} scroll={false} className={`chip ${k === period ? "chip-on" : ""}`} aria-current={k === period ? "page" : undefined}>
                {t}
              </Link>
            ),
          )}
        </nav>
      </div>
      {open && (
        <form
          className="mt-2 flex flex-wrap items-end justify-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!err) router.push(`/dashboard?period=custom&from=${a}&to=${b}${keep}`, { scroll: false });
          }}
        >
          <div className="text-xs text-mut">
            من
            <DateField className="mt-1" size="sm" label="من" value={a} max={max} onChange={setA} />
          </div>
          <div className="text-xs text-mut">
            إلى
            <DateField className="mt-1" size="sm" label="إلى" value={b} max={max} onChange={setB} />
          </div>
          <button className="btn py-2" disabled={!!err} title={err || undefined}>تطبيق</button>
          {err && <span className="w-full text-end text-xs text-bad">{err}</span>}
        </form>
      )}
    </div>
  );
}
