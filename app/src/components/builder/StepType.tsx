"use client";
import { Icon } from "@/components/Icon";
import { CARD_TYPES, GROUP_BADGE, type CardType } from "@/config/cardTypes";
import type { Ctx } from "./types";

export function StepType({ ctx, onPick }: { ctx: Ctx; onPick: (t: CardType) => void }) {
  const cur = ctx.cfg.type;
  return (
    <>
      {/* page head with a 1px divider and ~48px below it, like the reference's split-pane pages */}
      <div className="mb-5 border-b border-line pb-4 md:mb-10 md:pb-5">
        <h1 className="h1 mb-1">نوع البطاقة</h1>
        <p className="sub" data-testid="type-hint">
          {ctx.typeLocked ? "لا يمكن تغيير نوع البطاقة بعد إصدار أول بطاقة منها. أنشئ بطاقة جديدة بالنوع الآخر." : "اختر نوع برنامج الولاء. يمكنك تغيير النوع لاحقًا قبل إصدار أول بطاقة."}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3" role="radiogroup" aria-label="نوع البطاقة">
        {CARD_TYPES.map((t) => {
          const b = GROUP_BADGE[t.group];
          const on = cur === t.id;
          const off = !!ctx.typeLocked && !on;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={off || undefined}
              disabled={off}
              data-type={t.id}
              onClick={() => onPick(t.id)}
              className={`grid min-h-[132px] content-center justify-items-center gap-2 rounded-xl border px-2.5 py-5 text-center transition ${
                on ? "border-navy bg-navy text-white shadow-lg" : off ? "cursor-not-allowed border-line bg-white opacity-50" : "border-line bg-white hover:-translate-y-0.5 hover:border-navy/40"
              }`}
            >
              <Icon name={t.icon} size={28} />
              <b className="text-[15px]">{t.name}</b>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${on ? "bg-white/90 " : ""}${b.cls}`}>{b.label}</span>
            </button>
          );
        })}
      </div>
      <div className="box mt-4 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-soft text-amber-800">
          <Icon name={CARD_TYPES.find((t) => t.id === cur)?.icon ?? "card"} size={18} />
        </span>
        <div>
          <b className="text-navy">{CARD_TYPES.find((t) => t.id === cur)?.showcaseName}</b>
          <p className="sub text-sm">{CARD_TYPES.find((t) => t.id === cur)?.description}</p>
        </div>
      </div>
    </>
  );
}
