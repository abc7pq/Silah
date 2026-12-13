import Link from "next/link";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { devProbe } from "@/lib/devProbe";
import { Main } from "@/components/dash/ui";
import { Stars } from "@/components/customers/Modal";
import { fixTanween, fmtDate } from "@/lib/cardModel";
import { EmptyState } from "@/components/ui/States";

export default async function Feedback() {
  const m = await requireMerchant();
  await devProbe("customers");
  // newest 200 only: the page rendered every feedback row of the merchant (no `take`); one extra row tells us whether
  // anything was cut off, without a second count query
  const FEEDBACK_PAGE = 200;
  const all = await db.feedback.findMany({ where: { merchantId: m.id }, include: { customer: true }, orderBy: { createdAt: "desc" }, take: FEEDBACK_PAGE + 1 });
  const truncated = all.length > FEEDBACK_PAGE;
  const rows = truncated ? all.slice(0, FEEDBACK_PAGE) : all;
  return (
    <Main>
      <h1 className="h1 mb-3.5">التقييمات</h1>
      {rows.length === 0 ? (
        <EmptyState
          icon="star"
          testId="feedback-empty"
          title="لا توجد تقييمات بعد"
          body="بعد أول زيارة يظهر لعملائك طلب تقييم في صفحة بطاقتهم، وتصل تقييماتهم وتعليقاتهم إلى هنا."
          action={{ href: "/dashboard/cards", label: "أضف رابط تقييمات Google لبطاقتك", icon: "card" }}
        />
      ) : (
      <>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>العميل</th><th>التاريخ</th><th>التقييم</th><th>التعليق</th><th>البطاقة</th></tr></thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.id} className={f.rating <= 2 ? "bg-bad-soft/40" : ""}>
                <td><Link href={`/dashboard/customers/${f.customerId}`} className="line-clamp-2 inline-block max-w-[240px] whitespace-normal break-words text-navy hover:underline max-md:py-3" dir="auto" title={f.customer.name}>{f.customer.name}</Link></td>
                <td>{fmtDate(f.createdAt)}</td>
                <td><Stars value={f.rating} /></td>
                <td className="quote min-w-[200px] whitespace-normal" dir="auto">{f.comment ? <>«{fixTanween(f.comment)}»</> : "—"}</td>
                <td>{f.cardName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sub mt-2">{truncated ? `يُعرض آخر ${FEEDBACK_PAGE} تقييم.` : `${rows.length} تقييم.`} التقييمات المنخفضة (نجمتان أو أقل) مظللة لتنتبه لها.</p>
      </>
      )}
    </Main>
  );
}
