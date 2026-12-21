import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { PageHead } from "@/components/dash/ui";
import { PushComposer } from "@/components/dash/PushComposer";
import { WithPreview } from "@/components/messages/Preview";
import { OutboxPanel } from "@/components/messages/OutboxPanel";
import { ScheduledPanel } from "@/components/messages/ScheduledPanel";
import { builderFields, builderExtra } from "@/components/messages/fields";
import { parseAudience, rulesSummary } from "@/components/messages/ops";
import { fmtDateTime } from "@/components/messages/time";
import { parseRules } from "@/lib/segments";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";
import { fixTanween } from "@/lib/cardModel";
import { SKIPPED_HINT } from "@/lib/sendGuard";

export default async function Push({ searchParams }: { searchParams: Promise<{ rules?: string; text?: string; card?: string }> }) {
  const m = await requireMerchant();
  await devProbe("messages");
  const sp = await searchParams; // ?rules=[…]&text=… prefill the segment and the draft (dashboard «ملخص الأسبوع» actions)
  const [cards, history] = await Promise.all([
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true }, orderBy: { createdAt: "asc" } }),
    db.pushMessage.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const fields = builderFields(["cardId"]);
  const extra = builderExtra(cards);
  const rfmLabels = Object.fromEntries((extra.rfm ?? []).map((o) => [o.value, o.label]));
  const cardName = Object.fromEntries(cards.map((c) => [c.id, c.name]));
  // ?card= preselects the card (the weekly «close to a reward» link: its audience is counted on that card, round 40)
  const defaultCardId = cards.find((c) => c.id === sp.card)?.id ?? cards.find((c) => c.status === "active")?.id ?? cards[0]?.id ?? "";
  return (
    <WithPreview>
      <PageHead title="إرسال إشعار" badge="بلا تكلفة رسائل" sub="تظهر الرسالة على شاشة قفل جوال العميل وعلى ظهر بطاقته في المحفظة." />
      <section className="box">
        <h2 className="h2">إشعار جديد</h2>
        {cards.length === 0 ? (
          <EmptyState bare icon="bell" testId="push-no-cards" title="لا توجد بطاقة لإرسال إشعاراتها" body="الإشعار يصل إلى عملاء بطاقة معيّنة على شاشة قفل جوالهم. أنشئ بطاقتك الأولى ثم عُد إلى هنا." action={{ href: "/dashboard/cards/new", label: "أنشئ بطاقتك الأولى", icon: "plus" }} />
        ) : (
          <PushComposer cards={cards} fields={fields} extra={extra} defaultCardId={defaultCardId} initialRules={parseRules(sp.rules).filter((r) => fields.some((f) => f.id === r.field))} initialText={(sp.text ?? "").slice(0, 300)} />
        )}
      </section>

      <section className="mt-3.5">
        <h2 className="h2 mb-2" id="push-history-title">الإشعارات المرسلة</h2>
        {/* focusable so keyboard users can scroll the wide table on phones */}
        {history.length === 0 ? (
          <EmptyState icon="bell" testId="push-history-empty" title="لم تُرسل أي إشعارات بعد" body={cards.length ? "يظهر هنا كل إشعار ترسله مع عدد مستلميه وحالته. اكتب أول إشعار في النموذج أعلاه." : "يظهر هنا كل إشعار ترسله مع عدد مستلميه وحالته."} />
        ) : (
        <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-labelledby="push-history-title">
          <table className="tbl" data-testid="push-history">
            <thead>
              <tr><th>التاريخ</th><th>البطاقة</th><th>الجمهور</th><th>الرسالة</th><th>المستلمون</th><th>الحالة</th></tr>
            </thead>
            <tbody>
              {history.map((h) => {
                const a = parseAudience(h.audience);
                return (
                  <tr key={h.id}>
                    <td className="en text-xs text-mut">{fmtDateTime(h.scheduledAt ?? h.createdAt)}</td>
                    <td>{h.cardId ? cardName[h.cardId] ?? "بطاقة محذوفة" : "كل البطاقات"}</td>
                    <td className="max-w-[200px] truncate text-xs" title={rulesSummary(a.rules, fields, rfmLabels)}>
                      {h.audience.startsWith("customer:") ? "عميل واحد (من ملفه)" : a.type === "all" ? "كل العملاء" : rulesSummary(a.rules, fields, rfmLabels)}
                    </td>
                    <td className="max-w-[260px] truncate" title={fixTanween(h.message)} dir="auto">{fixTanween(h.message)}</td>
                    <td className="en">{h.recipients.toLocaleString("en-US")}</td>
                    <td>
                      <span className={`bd ${h.status === "sent" ? "bd-ok" : h.status === "skipped" ? "bd-gr" : "bd-am"}`} title={h.status === "skipped" ? SKIPPED_HINT : undefined}>{h.status === "sent" ? "أُرسل" : h.status === "skipped" ? "لم تُرسل" : h.status === "sending" ? "قيد الإرسال" : "مجدول"}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
        <p className="sub">الإشعارات المجدولة تُرسل تلقائيًا عند حلول موعدها، وتصل فعليًا إلى أجهزة العملاء الذين فعّلوا الإشعارات.</p>
      </section>

      <ScheduledPanel merchantId={m.id} take={8} />
      <OutboxPanel merchantId={m.id} channels={["push"]} />
    </WithPreview>
  );
}
