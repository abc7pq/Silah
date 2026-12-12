import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Main, PageHead } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { promotionStatus } from "../../actions";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";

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

export default async function Promotions() {
  const m = await requireMerchant();
  await devProbe("cards");
  const now = clock();
  const rows = await db.promotion.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" } });
  const cardList = await db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  const cards = new Map(cardList.map((c) => [c.id, c.name]));
  return (
    <Main>
      <PageHead title="العروض"><a href="#new" className="btn">إنشاء عرض</a></PageHead>
      {rows.length === 0 ? (
        <EmptyState
          icon="gift"
          testId="promotions-empty"
          title="لا توجد عروض بعد"
          body="العرض يمنح عملاءك سببًا للعودة في رمضان أو اليوم الوطني: يصلهم إشعار عند بدايته ونهايته، وتطبّقه أنت عند الكاشير."
          action={{ href: "#new", label: "أنشئ عرضك الأول", icon: "plus" }}
        />
      ) : (
      <div className="relative overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>الاسم</th><th>البطاقة</th><th>الوصف</th><th>الحالة</th><th>التاريخ</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.cardId ? <a className="text-info" href={`/dashboard/cards/${p.cardId}/edit?step=settings`}>{cards.get(p.cardId) ?? "—"}</a> : "كل البطاقات"}</td>
                <td>{p.description || "—"}</td>
                <td>{(() => { const [l, t] = promoState(p, now); return <span className={`bd ${t}`}>{l}</span>; })()}</td>
                <td className="en">{d(p.startsAt)} – {d(p.endsAt)}</td>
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
      <section id="new" className="box mt-5 scroll-mt-4">
        <h2 className="h2">عرض جديد</h2>
        <p className="sub mt-1">
          يُنشأ العرض من إعدادات البطاقة، ومعه إشعار عند بدايته وآخر عند نهايته يصلان إلى شاشة قفل العميل. طبّق العرض نفسه
          عند الكاشير (مثلا أضف الختم الإضافي من الماسح).
        </p>
        {cardList.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {cardList.map((c) => (
              <li key={c.id}>
                <a href={`/dashboard/cards/${c.id}/edit?step=settings#promotions`} className="btn btn-gh">
                  <Icon name="plus" size={14} /> عرض لبطاقة «{c.name}»
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sub mt-3">أنشئ بطاقة أولا، ثم أضف لها عرضًا من إعداداتها.</p>
        )}
      </section>
    </Main>
  );
}
