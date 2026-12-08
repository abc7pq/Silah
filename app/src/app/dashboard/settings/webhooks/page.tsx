import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { ConfirmSubmit } from "@/components/ui/ConfirmSubmit";
import { Main, PageHead } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { relTime } from "@/components/dashboard/time";
import { webhookOp, saveWebhookEvents } from "../actions";
import { WEBHOOK_EVENTS } from "./events";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";

const SAVED: Record<string, string> = {
  created: "تمت إضافة الرابط.",
  deleted: "تم حذف الرابط.",
  toggled: "تم تحديث حالة الرابط.",
  test: "تم تسجيل طلب اختبار في سجل الإرسال (وضع الاختبار — لم يُرسل الطلب فعليًا إلى الرابط).",
  events: "تم حفظ الأحداث المرسلة.",
};
const ERR: Record<string, string> = {
  url: "أدخل رابطًا عامًا يبدأ بـ https:// (لا تُقبل روابط http ولا العناوين الداخلية).",
  limit: "الحد الأقصى 10 روابط.",
  missing: "الرابط غير موجود.",
};

export default async function Webhooks({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const m = await requireMerchant();
  await devProbe("settings");
  const sp = await searchParams;
  const [rows, logs] = await Promise.all([
    db.webhook.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" } }),
    db.outboxLog.findMany({ where: { merchantId: m.id, channel: "http" }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  let enabled: string[] = WEBHOOK_EVENTS.map(([k]) => k);
  try {
    const s = JSON.parse(m.settings || "{}").webhookEvents;
    if (Array.isArray(s)) enabled = s;
  } catch {}
  return (
    <Main>
      <PageHead title="روابط Webhook" sub="روابط تستقبل أحداث المنصة بطلب POST بصيغة JSON.">
        <form action={webhookOp} className="flex w-full flex-wrap gap-2 sm:w-auto">
          <input type="hidden" name="op" value="create" />
          <input name="url" type="url" required placeholder="https://example.com/hook" className="inp en min-w-0 flex-1 py-2 sm:w-72" aria-label="رابط Webhook" />
          <button className="btn">إضافة Webhook</button>
        </form>
      </PageHead>
      {sp.saved && SAVED[sp.saved] && <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">{SAVED[sp.saved]}</div>}
      {sp.error && <div className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{ERR[sp.error] ?? "حدث خطأ."}</div>}
      {rows.length === 0 ? (
        <EmptyState icon="link" testId="webhooks-empty" title="لا توجد روابط Webhook بعد" body="الـ Webhook يرسل كل حدث (تسجيل عميل، ختم، صرف مكافأة) إلى نظامك فور حدوثه. الصق رابط الخادم في الحقل أعلى الصفحة ثم اضغط «إضافة Webhook»." />
      ) : (
      <div className="relative overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>الرابط</th><th>الحالة</th><th>عدد الأحداث</th><th>أضيف</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id}>
                <td className="en max-w-[320px] truncate" title={w.url}>{w.url}</td>
                <td>
                  <form action={webhookOp}>
                    <input type="hidden" name="op" value="toggle" />
                    <input type="hidden" name="id" value={w.id} />
                    <button className="flex items-center gap-2" role="switch" aria-checked={w.status === "active"} aria-label="تفعيل الرابط">
                      <span className={`tg ${w.status === "active" ? "on" : ""}`} />
                      <span className="text-xs">{w.status === "active" ? "نشط" : "متوقف"}</span>
                    </button>
                  </form>
                </td>
                <td>{w.events}</td>
                <td className="text-xs text-mut">{relTime(w.createdAt)}</td>
                <td>
                  <span className="flex items-center gap-1.5">
                    <form action={webhookOp}>
                      <input type="hidden" name="op" value="test" />
                      <input type="hidden" name="id" value={w.id} />
                      <button className="btn btn-gh px-3 py-1.5 text-xs"><Icon name="play" size={13} />إرسال اختبار</button>
                    </form>
                    <form action={webhookOp}>
                      <input type="hidden" name="op" value="delete" />
                      <input type="hidden" name="id" value={w.id} />
                      <ConfirmSubmit className="chip p-1.5 text-bad" label="حذف" title="حذف الرابط" body={`سيُحذف الرابط ${w.url} ولن تصله أحداث بعد الآن.`}><Icon name="trash" size={15} /></ConfirmSubmit>
                    </form>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      <div className="mt-4 grid gap-3.5 lg:grid-cols-2">
        <form action={saveWebhookEvents} className="box">
          <h2 className="h2">الأحداث المرسلة</h2>
          <p className="sub mb-2">اختر الأحداث التي تريد استقبالها على الروابط النشطة.</p>
          {WEBHOOK_EVENTS.map(([k, l]) => (
            <label key={k} className="relative flex min-h-11 cursor-pointer items-center justify-between gap-3 border-b border-line py-2.5 text-sm last:border-0">
              <span>{l} <span className="en text-xs text-mut">{k}</span></span>
              <input type="checkbox" name={k} defaultChecked={enabled.includes(k)} className="peer sr-only" />
              <span className="tg peer-checked:bg-navy peer-checked:after:start-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber" aria-hidden="true" />
            </label>
          ))}
          <button className="btn mt-3">حفظ</button>
          <p className="sub mt-2">إرسال الأحداث الحقيقية تلقائيًا قريبًا؛ حاليًا يمكنك تجربة الرابط بزر «إرسال اختبار».</p>
        </form>
        <div className="box">
          <h2 className="h2">آخر الطلبات (سجل الاختبار)</h2>
          {logs.length === 0 ? (
            <p className="py-6 text-center text-sm text-mut">لا توجد طلبات بعد.</p>
          ) : (
            <ul className="mt-2 text-xs">
              {logs.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 border-b border-line py-2 last:border-0">
                  <span className="en min-w-0 truncate">{l.subject} → {l.to}</span>
                  <span className="shrink-0 text-mut">{relTime(l.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Main>
  );
}
