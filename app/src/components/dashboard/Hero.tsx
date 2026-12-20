"use client";
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import type { StateAction } from "@/components/ui/States";
import { LineChart, type Series } from "./LineChart";
import { InfoTip, Money } from "./charts";

const C = { blue: "#1D4ED8", amber: "#B98322", pink: "#DB2777", green: "#047857", amberSoft: "#D9A441" };
const n = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Number.isFinite(v) ? Math.round(v) : 0);

type Point = { label: string; full: string; gross: number; loyalty: number; returning: number; referral: number; newOnly: number; newV: number; repeatV: number; refs: number };
type HeroData = { gross: number; loyalty: number; returning: number; referral: number; newOnly: number; newVisits: number; repeatVisits: number; referrals: number };

const HELP =
  "إيرادات الولاء = إيرادات العملاء العائدين (زيارتهم الثانية فأكثر على البطاقة نفسها) + إيرادات الإحالات (كل مشتريات من انضم برابط عميل آخر). إجمالي الإيرادات = إيرادات الولاء + إيرادات العملاء الجدد (أول زيارة على البطاقة نفسها).";

export function Hero({ title, hero, chart, emptyAction }: { title: string; hero: HeroData; chart: Point[]; emptyAction?: StateAction }) {
  const [metric, setMetric] = useState<"revenue" | "visits">("revenue");
  const labels = chart.map((p) => p.label);
  const tips = chart.map((p) => p.full);
  // one colour per idea everywhere on the dashboard: blue = total, amber = loyalty / returning, pink = referrals, green = new customers
  const series: Series[] =
    metric === "revenue"
      ? [
          { name: "إجمالي الإيرادات", color: C.blue, values: chart.map((p) => p.gross) },
          { name: "إيرادات الولاء", color: C.amber, values: chart.map((p) => p.loyalty) },
          { name: "العملاء العائدون", color: C.amberSoft, values: chart.map((p) => p.returning), tipOnly: true, sub: true },
          { name: "الإحالات", color: C.pink, values: chart.map((p) => p.referral), tipOnly: true, sub: true },
          { name: "إيرادات العملاء الجدد", color: C.green, values: chart.map((p) => p.newOnly) },
        ]
      : [
          { name: "زيارات العملاء الجدد", color: C.green, values: chart.map((p) => p.newV) },
          { name: "زيارات العملاء العائدين", color: C.amber, values: chart.map((p) => p.repeatV) },
          { name: "الإحالات", color: C.pink, values: chart.map((p) => p.refs) },
        ];
  const side: [number, string, string][] = [
    [hero.newVisits, "زيارات العملاء الجدد", C.green],
    [hero.repeatVisits, "زيارات العملاء العائدين", C.amber],
    [hero.referrals, "الإحالات", C.pink],
  ];
  return (
    <section className="box grid grid-cols-1 p-0 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]" aria-label="ملخص الفترة">
      <div className="min-w-0">
        <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-6">
          <h2 className="h2 font-medium">{title}</h2>
          <span className="flex items-center gap-3">
            <span className="flex gap-2" role="tablist" aria-label="المؤشر">
              {(["revenue", "visits"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={metric === k} onClick={() => setMetric(k)} className={`chip ${metric === k ? "chip-on" : "text-ink"}`}>
                  {k === "revenue" ? "الإيرادات" : "الزيارات"}
                </button>
              ))}
            </span>
            <InfoTip label="الإيرادات" text={HELP} />
          </span>
        </div>
        <div className="grid grid-cols-1 border-b border-line sm:grid-cols-3">
          {metric === "revenue" ? (
            <>
              <HeadCell label="إجمالي الإيرادات" color={C.blue}><Money v={hero.gross} /></HeadCell>
              <HeadCell label="إيرادات الولاء" color={C.amber} note={<>العائدون <Money v={hero.returning} cur="text-[1em]" /> + الإحالات <Money v={hero.referral} cur="text-[1em]" /></>}>
                <Money v={hero.loyalty} />
              </HeadCell>
              <HeadCell label="إيرادات العملاء الجدد" color={C.green}><Money v={hero.newOnly} /></HeadCell>
            </>
          ) : (
            side.map(([v, l, c]) => (
              <HeadCell key={l} label={l} color={c}><bdi className="en">{n(v)}</bdi></HeadCell>
            ))
          )}
        </div>
        <div className="px-4 py-4 sm:px-6">
          <LineChart
            labels={labels}
            tips={tips}
            series={series}
            unit={metric === "revenue" ? "sar" : "num"}
            emptyAction={
              emptyAction && (
                <Link href={emptyAction.href} className="btn" data-testid="hero-empty-action">
                  {emptyAction.icon && <Icon name={emptyAction.icon} size={15} />} {emptyAction.label}
                </Link>
              )
            }
          />
        </div>
      </div>
      <div className="grid grid-cols-3 border-t border-line lg:grid-cols-1 lg:border-s lg:border-t-0">
        {side.map(([v, l, c]) => (
          <div key={l} className="min-w-0 border-s border-line px-3 py-4 first:border-s-0 sm:px-6 sm:py-5 lg:border-s-0 lg:border-b lg:last:border-b-0">
            <div className="kv"><bdi className="en">{n(v)}</bdi></div>
            <div className="kl mt-2 flex items-start gap-1.5"><i className="mt-[5px] inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: c }} />{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function HeadCell({ label, color, note, children }: { label: string; color: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-line px-4 py-3 text-xs text-mut first:border-t-0 sm:block sm:border-s sm:border-t-0 sm:px-6 sm:py-5 sm:first:border-s-0">
      <span className="flex items-center gap-1.5"><i className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: color }} /><span className="truncate">{label}</span></span>
      <b className="kv block truncate text-[22px] font-light sm:mt-2 sm:text-[30px]">{children}</b>
      {note && <span className="block w-full text-[11px] leading-snug text-mut sm:mt-1">{note}</span>}
    </div>
  );
}
