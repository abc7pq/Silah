import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { Main, PageHead } from "@/components/dash/ui";
import { CURRENCY, getPlan, PLACEHOLDER_NOTE, PRICES_ARE_PLACEHOLDER } from "@/config/plans";
import { accessOf, daysText, fmtDateRiyadh, GRACE_DAYS } from "@/lib/access";
import { effectivePlan } from "@/lib/limits";
import { PlanGrid, type Period } from "./PlanGrid";

function billingPeriod(settings: string): Period {
  try {
    return JSON.parse(settings || "{}").billing === "yearly" ? "yearly" : "monthly";
  } catch {
    return "monthly";
  }
}

export default async function PlanPage() {
  const m = await requireMerchant();
  const a = accessOf(m);
  const current = effectivePlan(m);
  const chosen = getPlan(m.plan);
  const trialActive = a.state === "trial";
  const pending = await db.subscriptionRequest.findFirst({ where: { merchantId: m.id, status: { in: ["new", "contacted"] } }, orderBy: { createdAt: "desc" }, select: { plan: true, months: true, phone: true, createdAt: true, status: true } });
  const note = PRICES_ARE_PLACEHOLDER ? ` (${PLACEHOLDER_NOTE})` : "";

  const status =
    a.state === "trial"
      ? { title: `${current.name} (تجربة مجانية)`, sub: `تنتهي التجربة في ${fmtDateRiyadh(a.endsAt)}`, left: daysText(a.daysLeft), tone: "" }
      : a.state === "paid"
        ? { title: `${chosen.name} (مشترك)`, sub: a.endsAt ? `الاشتراك ساري حتى ${fmtDateRiyadh(a.endsAt)}` : "اشتراك بلا تاريخ انتهاء", left: a.daysLeft === null ? "—" : daysText(a.daysLeft), tone: a.daysLeft !== null && a.daysLeft <= 7 ? "text-amber-700" : "" }
        : a.state === "grace"
          ? {
              title: a.was === "trial" ? "انتهت التجربة المجانية" : "انتهى الاشتراك",
              sub: `انتهت في ${fmtDateRiyadh(a.endedAt)}. يبقى كل شيء يعمل ${daysText(GRACE_DAYS)} بعدها، ثم يتوقف الحساب حتى تجديد الاشتراك.`,
              left: `${daysText(a.daysLeft)} قبل التوقف`,
              tone: "text-bad",
            }
          : { title: "الحساب متوقف", sub: "", left: "—", tone: "text-bad" };

  return (
    <Main>
      <PageHead title="الباقة والاشتراك" />
      <div className="grid gap-3.5 md:grid-cols-2">
        <div className="box" data-testid="access-box">
          <div className="-mx-6 -mt-5 mb-4 border-b border-line px-6 py-3.5 text-sm font-medium text-ink">حالة الحساب</div>
          <div className="kv" data-testid="current-plan">{status.title}</div>
          <div className={`kl mt-1 leading-relaxed ${status.tone}`}>{status.sub}</div>
        </div>
        <div className="box">
          <div className="-mx-6 -mt-5 mb-4 flex justify-between border-b border-line px-6 py-3.5 text-sm font-medium text-ink"><span>المتبقي</span><span>سعر الباقة</span></div>
          <div className="flex justify-between gap-3">
            <div><div className={`kv ${status.tone}`} data-testid="days-left">{status.left}</div><div className="kl">{a.state === "grace" ? "مهلة" : "الأيام"}</div></div>
            <div className="text-end">
              <div className="kv">{trialActive ? "مجانًا" : <><bdi className="en">{chosen.priceMonthly}</bdi> {CURRENCY}</>}</div>
              <div className="kl">{trialActive ? "خلال التجربة" : `شهريًا${note}`}</div>
            </div>
          </div>
        </div>
      </div>
      <PlanGrid
        current={current.id}
        trialActive={trialActive}
        period={billingPeriod(m.settings)}
        phone={m.phone}
        pending={pending ? { ...pending, createdAt: pending.createdAt.toISOString() } : null}
      />
    </Main>
  );
}
