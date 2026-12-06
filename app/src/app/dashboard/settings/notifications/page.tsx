import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { saveSettingsPatch } from "../../actions";
import { jsonObject } from "@/lib/jsonObject";

/** One switch row (module-level component). */
function Row({ name, label, on }: { name: string; label: string; on: boolean }) {
  return (
    <label className="relative flex min-h-11 cursor-pointer items-center justify-between py-2.5 text-sm">
      {label}
      <input type="checkbox" name={name} defaultChecked={on} className="peer sr-only" />
      <span className="tg peer-checked:bg-navy peer-checked:after:start-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber" aria-hidden="true" />
    </label>
  );
}

export default async function Notifications({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const n = { weeklyEmail: true, weeklyTelegram: false, transactional: true, ...(jsonObject(m.settings).notifications as Partial<{ weeklyEmail: boolean; weeklyTelegram: boolean; transactional: boolean }> | undefined) };
  return (
    <Main>
      <h1 className="h1 mb-3.5">الإشعارات</h1>
      {sp.saved && <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">تم الحفظ.</div>}
      <form action={saveSettingsPatch} className="box max-w-2xl">
        <input type="hidden" name="section" value="notifications" />
        <input type="hidden" name="back" value="/dashboard/settings/notifications" />
        <h2 className="h2">إشعاراتك</h2>
        <Row name="weeklyEmail" label="التقرير الأسبوعي (بريد)" on={n.weeklyEmail} />
        <Row name="weeklyTelegram" label="التقرير الأسبوعي (تيليجرام)" on={n.weeklyTelegram} />
        <p className="sub">لاستلام التقرير عبر تيليجرام اربط البوت بحساب شركتك من «الخدمات».</p>
        <h2 className="h2 mt-4">إشعارات العملاء</h2>
        <Row name="transactional" label="رسائل البريد التشغيلية" on={n.transactional} />
        <button className="btn mt-3">حفظ</button>
      </form>
    </Main>
  );
}
