import "server-only";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { weeklySummary, type Insight } from "./weekly";

const TONE: Record<Insight["tone"], string> = {
  up: "bg-ok-soft text-ok",
  down: "bg-bad-soft text-bad",
  warn: "bg-amber-soft text-amber-800",
  info: "bg-info/10 text-info",
};

/** «ملخص الأسبوع» — three plain-language insights, each with one action. Not tied to the period chips. */
export async function WeeklySummary({ merchantId, cardId }: { merchantId: string; cardId: string | null }) {
  const w = await weeklySummary(merchantId, cardId);
  return (
    <section className="box mb-3.5" aria-labelledby="weekly-title" data-testid="weekly-summary">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="weekly-title" className="h2 flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-amber-soft text-amber-800"><Icon name="bolt" size={15} /></span>
          ملخص الأسبوع
        </h2>
        <span className="kl">آخر 7 أيام مقارنة بالأسبوع الذي قبلها</span>
      </div>
      {w.state === "empty" ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[4px] bg-canvas px-4 py-3 text-sm text-mut" data-testid="weekly-empty">
          <p>سيظهر هنا ملخص أسبوعي بملاحظات عن عملائك بعد أن تتجمع زيارات كافية (10 زيارات على الأقل خلال آخر 4 أسابيع). شارك رابط بطاقتك ليبدأ عملاؤك بجمع الأختام.</p>
          <Link href="/dashboard/cards" className="btn btn-gh min-h-11 shrink-0 md:min-h-9">
            <Icon name="share" size={15} /> شارك رابط بطاقتك
          </Link>
        </div>
      ) : w.insights.length === 0 ? (
        <p className="mt-3 rounded-[4px] bg-canvas px-4 py-3 text-sm text-mut" data-testid="weekly-quiet">أسبوع هادئ: لا تغيّرات تستحق الانتباه مقارنة بالأسبوع الماضي.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          {w.insights.map((i) => (
            <li key={i.id} className="flex min-w-0 flex-col gap-3 rounded-[4px] border-[0.8px] border-line bg-canvas/50 p-3.5" data-insight={i.id}>
              <p className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${TONE[i.tone]}`} aria-hidden><Icon name={i.icon} size={16} /></span>
                <span className="min-w-0">{i.text}</span>
              </p>
              <Link href={i.action.href} className="btn btn-gh mt-auto min-h-11 self-start text-[13px] md:min-h-9">
                {i.action.label}
                <Icon name="chevL" size={14} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
