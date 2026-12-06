import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { saveSettingsPatch } from "../../actions";
import { jsonObject } from "@/lib/jsonObject";

const RULES = [
  ["oldest", "أقدم برنامج", "مكافأة واحدة لكل عميل، على بطاقة البرنامج الذي أُنشئ أولا."],
  ["last_used", "آخر بطاقة استُخدمت", "مكافأة واحدة على البطاقة المستخدمة مؤخرًا."],
  ["selected", "برنامج محدد", "مكافأة واحدة على بطاقة برنامج تختاره، وإن لم توجد فعلى آخر بطاقة استُخدمت."],
  ["all", "كل البرامج", "مكافأة منفصلة على كل بطاقة حسب إعداد كل برنامج."],
];

export default async function CardsSettings({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const cur = jsonObject(m.settings).birthdayRule ?? "oldest";
  return (
    <Main>
      <h1 className="h1 mb-3.5">الإعدادات</h1>
      {sp.saved && <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">تم الحفظ.</div>}
      <form action={saveSettingsPatch} className="box">
        <input type="hidden" name="section" value="birthday" />
        <input type="hidden" name="back" value="/dashboard/cards/settings" />
        <h2 className="h2">مكافأة عيد الميلاد</h2>
        <p className="sub">اختر البطاقة التي تحصل على مكافأة عيد الميلاد إذا كان لدى العميل بطاقات في أكثر من برنامج.</p>
        {RULES.map(([k, a, b]) => (
          <label key={k} className="flex cursor-pointer items-start gap-2.5 py-2.5">
            <input type="radio" name="birthdayRule" value={k} defaultChecked={cur === k} className="mt-1 h-4 w-4 accent-[#0E3B43]" />
            <span><b className="font-medium">{a}</b><span className="sub mt-0.5 block">{b}</span></span>
          </label>
        ))}
        <button className="btn mt-4">حفظ</button>
      </form>
    </Main>
  );
}
