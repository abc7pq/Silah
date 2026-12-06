import { requireMerchant } from "@/lib/auth";
import { Main, PageHead } from "@/components/dash/ui";
import { CURRENCY, getPlan, PLACEHOLDER_NOTE, PRICES_ARE_PLACEHOLDER, TRIAL_DAYS } from "@/config/plans";
import { effectivePlan } from "@/lib/limits";
import { fmtDate } from "@/lib/cardModel";
import { PlanGrid, type Period } from "./PlanGrid";

/** Whole days left until `d` (0 once passed); module-level so the render stays pure. */
const daysUntil = (d: Date) => Math.max(0, Math.ceil((d.getTime() - Date.now()) / 864e5));

function billingPeriod(settings: string): Period {
  try {
    return JSON.parse(settings || "{}").billing === "yearly" ? "yearly" : "monthly";
  } catch {
    return "monthly";
  }
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const chosen = getPlan(m.plan);
  const current = effectivePlan(m);
  const trialActive = !!(m.trial && m.trialEndsAt && m.trialEndsAt > new Date());
  const days = m.trialEndsAt ? daysUntil(m.trialEndsAt) : 0;
  const period = billingPeriod(m.settings);
  const price = period === "yearly" ? chosen.priceYearly : chosen.priceMonthly;
  const note = PRICES_ARE_PLACEHOLDER ? ` (${PLACEHOLDER_NOTE})` : "";
  return (
    <Main>
      <PageHead title="الباقة"><span className="chip">سجل المدفوعات (لا توجد مدفوعات)</span></PageHead>
      {sp.saved === "plan" && (
        <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">
          {`تم اختيار باقة ${chosen.name} (بدون دفع: الدفع الإلكتروني غير مفعّل بعد).`}
        </div>
      )}
      <div className="grid gap-3.5 md:grid-cols-2">
        <div className="box">
          <div className="-mx-6 -mt-5 mb-4 flex justify-between border-b border-line px-6 py-3.5 text-sm font-medium text-ink"><span>الباقة</span><span>السعر</span></div>
          <div className="mt-2.5 flex justify-between gap-3">
            <div>
              <div className="kv" data-testid="current-plan">{trialActive ? `${current.name} (تجربة)` : current.name}</div>
              <div className="kl">{trialActive ? `تجربة مجانية ${TRIAL_DAYS} يومًا · بعدها: ${chosen.name}` : period === "yearly" ? "دفع سنوي" : "دفع شهري"}</div>
            </div>
            <div className="text-end">
              <div className="kv">{trialActive ? "مجانًا" : `${price} ${CURRENCY}`}</div>
              <div className="kl">{trialActive ? `ثم ${price} ${CURRENCY} شهريًا${note}` : `شهريًا${note}`}</div>
            </div>
          </div>
        </div>
        <div className="box">
          <div className="-mx-6 -mt-5 mb-4 border-b border-line px-6 py-3.5 text-sm font-medium text-ink">{trialActive ? "نهاية التجربة" : "موعد الدفع القادم"}</div>
          <div className="my-2.5 flex flex-wrap gap-x-8 gap-y-2">
            <div><div className="kv en">{fmtDate(m.trialEndsAt)}</div><div className="kl">التاريخ</div></div>
            <div><div className="kv en" dir="ltr">{m.trialEndsAt ? new Date(m.trialEndsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" }) : "—"}</div><div className="kl">الوقت (الرياض)</div></div>
            <div><div className="kv">{trialActive ? days : "—"}</div><div className="kl">الأيام المتبقية</div></div>
          </div>
        </div>
      </div>
      <PlanGrid current={current.id} chosen={chosen.id} trialActive={trialActive} period={period} />
    </Main>
  );
}
