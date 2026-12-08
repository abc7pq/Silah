import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Main, PageHead } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { fmtSar } from "@/lib/cardModel";
import { savePromotion, promotionStatus } from "../../actions";
import { DateField } from "@/components/ui/DateField";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";
import { fmtHijri, isoDay, nextOccurrence, OCCASIONS } from "@/lib/hijri";

// DD/MM/YYYY on the Riyadh calendar (the server runs in UTC: a promotion starting at 00:00 Riyadh showed the day before;
// the year matters for Ramadan / Eid presets a year ahead, QA 2026-12-08 R2)
const d = (x: Date | null) => {
  if (!x) return "…";
  const r = new Date(x.getTime() + 3 * 36e5);
  return `${String(r.getUTCDate()).padStart(2, "0")}/${String(r.getUTCMonth() + 1).padStart(2, "0")}/${r.getUTCFullYear()}`;
};
/** module-level so the render stays pure (react-hooks/purity) */
const clock = () => Date.now();
/** What the merchant sees: paused, scheduled (starts later), ended, or running now (QA 2026-12-08 R2). */
function promoState(p: { status: string; startsAt: Date | null; endsAt: Date | null }, now: number): [string, string] {
  if (p.status !== "active") return ["موقوف", "bd-gr"];
  if (p.startsAt && p.startsAt.getTime() > now) return ["مجدول", "bd-am"];
  if (p.endsAt && p.endsAt.getTime() < now) return ["انتهى", "bd-gr"];
  return ["نشط", "bd-ok"];
}
const ERR: Record<string, string> = {
  range: "تاريخ نهاية العرض قبل تاريخ بدايته. صحّح التاريخين ثم أعد المحاولة.",
  date: "تاريخ غير صحيح. اختر التاريخ من التقويم.",
};

export default async function Promotions({ searchParams }: { searchParams: Promise<{ occasion?: string; error?: string; name?: string; description?: string; startsAt?: string; endsAt?: string }> }) {
  const m = await requireMerchant();
  await devProbe("cards");
  // ?occasion=ramadan prefills the quick form with the next Umm al-Qura / calendar window of that occasion
  const sp = await searchParams;
  const { occasion } = sp;
  const now = clock();
  // after a refused save the form comes back with what was typed (QA 2026-12-08 R3: it was cleared silently)
  const kept = sp.error ? { name: sp.name ?? "", description: sp.description ?? "", startsAt: sp.startsAt ?? "", endsAt: sp.endsAt ?? "" } : null;
  const preset = OCCASIONS.find((o) => o.key === occasion);
  const win = preset ? nextOccurrence(preset) : null;
  const rows = await db.promotion.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" } });
  const cards = new Map((await db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const img = (cfg: string) => {
    try {
      return String(JSON.parse(cfg || "{}").image || "");
    } catch {
      return "";
    }
  };
  return (
    <Main>
      <PageHead title="العروض"><a href="#new" className="btn">إنشاء عرض</a></PageHead>
      {rows.length === 0 ? (
        <EmptyState
          icon="gift"
          testId="promotions-empty"
          title="لا توجد عروض بعد"
          body="العرض يمنح عملاءك سببًا للعودة: أختام مضاعفة في رمضان أو خصم في اليوم الوطني. اختر مناسبة من النموذج أدناه لتبدأ بسرعة."
          action={{ href: "#new", label: "أنشئ عرضك الأول", icon: "plus" }}
        />
      ) : (
      <div className="relative overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>الاسم</th><th>البطاقة</th><th>الوصف</th><th>الحالة</th><th>التاريخ</th><th>العملاء</th><th>مرات الاستخدام</th><th>الإيرادات</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <span className="flex items-center gap-2">
                    {img(p.config) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img(p.config)} alt="" className="h-7 w-[54px] rounded object-cover" />
                    ) : null}
                    {p.name}
                  </span>
                </td>
                <td>{p.cardId ? <a className="text-info" href={`/dashboard/cards/${p.cardId}/edit?step=settings`}>{cards.get(p.cardId) ?? "—"}</a> : "كل البطاقات"}</td>
                <td>{p.description || "—"}</td>
                <td>{(() => { const [l, t] = promoState(p, now); return <span className={`bd ${t}`}>{l}</span>; })()}</td>
                <td className="en">{d(p.startsAt)} – {d(p.endsAt)}</td>
                <td>{p.customers}</td>
                <td>{p.usages}</td>
                <td>{fmtSar(p.revenue)}</td>
                <td>
                  <span className="flex gap-1.5">
                    <form action={promotionStatus}><input type="hidden" name="id" value={p.id} /><button className="chip p-1.5" title={p.status === "active" ? "إيقاف العرض" : "تفعيل العرض"} aria-label={p.status === "active" ? `إيقاف العرض ${p.name}` : `تفعيل العرض ${p.name}`}><Icon name={p.status === "active" ? "x" : "play"} size={15} /></button></form>
                    <form action={promotionStatus}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="op" value="delete" /><button className="chip p-1.5 text-bad" title="حذف" aria-label={`حذف العرض ${p.name}`}><Icon name="trash" size={15} /></button></form>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <form id="new" action={savePromotion} className="box mt-5 scroll-mt-4">
        <h2 className="h2">عرض جديد</h2>
        {sp.error && <p role="alert" className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{ERR[sp.error] ?? "تعذّر إنشاء العرض. راجع البيانات ثم أعد المحاولة."}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="kl me-1">مناسبة سعودية:</span>
          {OCCASIONS.map((o) => {
            const w = nextOccurrence(o);
            return (
              <a key={o.key} href={`?occasion=${o.key}#new`} className={`chip ${preset?.key === o.key ? "chip-on" : ""}`} title={`${isoDay(w.start)} – ${isoDay(w.end)}`}>
                {o.name} <span className="en text-[10px] opacity-70">{isoDay(w.start).slice(8, 10)}/{isoDay(w.start).slice(5, 7)}</span>
              </a>
            );
          })}
        </div>
        {preset && win && <p className="kl mt-1.5">{preset.name}: {fmtHijri(win.start)} – {fmtHijri(win.end)} (تقويم أم القرى)</p>}
        <div key={preset?.key ?? "blank"} className="mt-2 grid gap-2.5 md:grid-cols-4">
          <input name="name" required placeholder="اسم العرض *" aria-label="اسم العرض" className="inp" defaultValue={kept?.name || (preset?.title ?? "")} />
          <input name="description" placeholder="الوصف (مثال: أختام مضاعفة 3–5 عصرًا)" aria-label="الوصف" className="inp md:col-span-3" defaultValue={kept?.description || (preset?.description ?? "")} />
          <div><span className="kl">من</span><DateField name="startsAt" label="تاريخ بداية العرض" value={kept?.startsAt || (win ? isoDay(win.start) : undefined)} /></div>
          <div><span className="kl">إلى</span><DateField name="endsAt" label="تاريخ نهاية العرض" value={kept?.endsAt || (win ? isoDay(win.end) : undefined)} /></div>
        </div>
        <button className="btn mt-3">إنشاء العرض</button>
        <p className="sub">لإنشاء عرض بصورة وإشعارات وحدود استخدام لبطاقة محددة: افتح البطاقة ← الإعدادات ← «العروض الترويجية».</p>
      </form>
    </Main>
  );
}
