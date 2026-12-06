import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Main, Pager } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { CampaignsClient } from "@/components/messages/CampaignsClient";
import { OutboxPanel } from "@/components/messages/OutboxPanel";
import { providersOf } from "@/components/messages/providers";
import { builderFields, builderExtra } from "@/components/messages/fields";
import { fmtDateTime } from "@/components/messages/time";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";
import { riyadhParts, riyadhTime } from "@/lib/pushRules";

const STATUS: Record<string, [string, string]> = {
  sent: ["أُرسلت (اختبار)", "bd-ok"],
  draft: ["مسودة", "bd-gr"],
  scheduled: ["مجدولة", "bd-am"],
};

export default async function Campaigns({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; size?: string }> }) {
  const m = await requireMerchant();
  await devProbe("messages");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const size = [10, 20, 50, 100].includes(Number(sp.size)) ? Number(sp.size) : 10;
  const page = Math.max(1, Number(sp.page) || 1);
  // the month on the Riyadh calendar, not the server's
  const rp = riyadhParts(new Date());
  const monthStart = riyadhTime(rp.y, rp.m, 1);
  const where = { merchantId: m.id, ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}) };
  const [customers, total, rows, cards, pushThisMonth] = await Promise.all([
    db.customer.count({ where: { merchantId: m.id } }),
    db.campaign.count({ where }),
    db.campaign.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * size, take: size }),
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true } }),
    db.pushMessage.aggregate({ where: { merchantId: m.id, status: "sent", createdAt: { gte: monthStart } }, _sum: { recipients: true } }),
  ]);
  return (
    <Main>
      <CampaignsClient
        customers={customers}
        pushThisMonth={pushThisMonth._sum.recipients ?? 0}
        providers={providersOf(m.settings)}
        fields={builderFields()}
        extra={builderExtra(cards)}
      />
      <form className="relative mb-2.5" role="search">
        <input name="q" defaultValue={q} placeholder="ابحث باسم الحملة" className="inp pe-10" aria-label="بحث في الحملات" />
        <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-mut"><Icon name="search" size={16} /></span>
      </form>
      {rows.length === 0 ? (
        q ? (
          <EmptyState icon="search" testId="campaigns-no-match" title={`لا توجد حملات تطابق «${q}»`} body="تأكّد من كتابة اسم الحملة أو جرّب كلمة أقصر." action={{ href: "/dashboard/messages/campaigns", label: "عرض كل الحملات", icon: "x" }} />
        ) : (
          <EmptyState icon="chat" testId="campaigns-empty" title="لا توجد حملات بعد" body="الحملة رسالة SMS أو بريد إلكتروني لعملائك أو لشريحة منهم. اربط مزود الرسائل ثم اضغط «إنشاء حملة» في أعلى الصفحة لكتابة أول حملة." />
        )
      ) : (
      <div className="overflow-x-auto">
        <table className="tbl" data-testid="campaigns-table">
          <thead>
            <tr><th>الاسم</th><th>تاريخ الإنشاء</th><th>المستلمون</th><th>نوع الحملة</th><th>الحالة</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const [label, tone] = STATUS[r.status] ?? [r.status, "bd-gr"];
              return (
                <tr key={r.id}>
                  <td className="font-semibold text-navy">{r.name}</td>
                  <td className="en text-xs text-mut">{fmtDateTime(r.createdAt)}</td>
                  <td className="en">{r.recipients.toLocaleString("en-US")}</td>
                  <td>{r.channel === "sms" ? "SMS" : "بريد إلكتروني"}</td>
                  <td><span className={`bd ${tone}`}>{label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
      <Pager total={total} page={page} size={size} base={q ? `/dashboard/messages/campaigns?q=${encodeURIComponent(q)}` : "/dashboard/messages/campaigns"} />
      <OutboxPanel merchantId={m.id} channels={["sms", "email"]} take={8} />
    </Main>
  );
}
