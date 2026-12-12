import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { RFM_DEFAULTS, type RfmSeg } from "@/lib/rfm";
import { RfmEditor } from "@/components/dash/RfmEditor";
import { saveSettingsPatch } from "../../actions";
import { jsonObject } from "@/lib/jsonObject";

export default async function Rfm({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const segs = (jsonObject(m.settings).rfm as RfmSeg[] | undefined) ?? RFM_DEFAULTS;
  return (
    <Main>
      <h1 className="h1">شرائح العملاء (RFM)</h1>
      <p className="sub">التكرار = عدد الزيارات. الحداثة = عدد الأيام منذ آخر زيارة.</p>
      {sp.saved && <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">تم الحفظ.</div>}
      <div className="box my-3">تغيير الإعدادات يعيد حساب كل الشرائح</div>
      <RfmEditor initial={segs} action={saveSettingsPatch} />
    </Main>
  );
}
