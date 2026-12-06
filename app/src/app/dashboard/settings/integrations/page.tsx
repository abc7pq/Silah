import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { effectivePlan } from "@/lib/limits";
import { CopyButton } from "@/components/dash/CopyButton";
import { regenerateApiKey } from "../../actions";
import { EmptyState } from "@/components/ui/States";
import { PlanLock } from "@/components/dash/PlanLock";

export default async function Integrations() {
  const m = await requireMerchant();
  const plan = effectivePlan(m);
  const hasApi = plan.features.includes("api");
  return (
    <Main>
      <h1 className="h1 mb-3.5">التكاملات</h1>
      <div className="grid gap-3.5 md:grid-cols-2 [&>*]:min-w-0">
        <div className="box">
          <div className="kl flex justify-between"><span>الباقة</span><span>المتاح</span></div>
          <div className="mt-2.5 flex justify-between"><div className="kv">{plan.name}</div><div className="kv">{hasApi ? 3 : 0}</div></div>
        </div>
        <div className="box">
          <div className="kl">مفتاح API</div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className={`kv min-w-0 truncate text-[18px] ${hasApi ? "en" : ""}`}>{hasApi ? `${m.apiKey.slice(0, 6)}••••••••${m.apiKey.slice(-4)}` : "غير متاح في باقتك"}</div>
            {hasApi && (
              <span className="flex gap-2">
                <CopyButton text={m.apiKey} />
                <form action={regenerateApiKey}><button className="btn btn-gh">تجديد</button></form>
              </span>
            )}
          </div>
          {hasApi ? <p className="sub">الـ API العام قيد التطوير؛ المفتاح محفوظ للاستخدام لاحقًا.</p> : <PlanLock feature="api" className="mt-3" />}
        </div>
      </div>
      <h2 className="h2 mb-2.5 mt-5">التطبيقات النشطة <span className="bd bd-gr ms-1">قريبًا</span></h2>
      <EmptyState
        icon="link"
        testId="integrations-empty"
        title="لا توجد تطبيقات مرتبطة بعد"
        body="الربط مع أنظمة الكاشير مثل Foodics قادم قريبًا، وسيظهر هنا عند توفره. حتى ذلك الحين يمكنك استقبال الأحداث في نظامك عبر Webhook."
        action={{ href: "/dashboard/settings/webhooks", label: "إعداد Webhook", icon: "link" }}
      />
    </Main>
  );
}
