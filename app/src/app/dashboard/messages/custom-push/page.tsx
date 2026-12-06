import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { PageHead } from "@/components/dash/ui";
import { WithPreview } from "@/components/messages/Preview";
import { OutboxPanel } from "@/components/messages/OutboxPanel";
import { RunNowButton } from "@/components/messages/RunNow";
import { CustomRules, type CustomRuleRow } from "@/components/messages/CustomRules";
import { parseConfig } from "@/lib/pushRules";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";
import { DEV_TOOLS } from "@/components/ui/devTools";
import { hasFeature } from "@/lib/limits";
import { PlanLock } from "@/components/dash/PlanLock";

export default async function CustomPush() {
  const m = await requireMerchant();
  await devProbe("messages");
  const [cards, rows] = await Promise.all([
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true }, orderBy: { createdAt: "asc" } }),
    db.autoPushRule.findMany({ where: { merchantId: m.id, kind: "custom" }, orderBy: { createdAt: "desc" } }),
  ]);
  const rules: CustomRuleRow[] = rows.map((r) => {
    const config = parseConfig(r.config);
    if (!config.cardIds?.length && r.cardId) config.cardIds = [r.cardId];
    return { id: r.id, name: r.name, trigger: r.trigger, message: r.message, enabled: r.enabled, config };
  });
  return (
    <WithPreview>
      <PageHead title="إشعارات مخصصة" badge="مجاني!" sub="أنشئ قواعدك الخاصة: اختر الحدث، وحدد متى يُرسل الإشعار بعده أو قبله، واكتب الرسالة." />
      {/* plan gate (Business): existing rules stay visible and can be switched off; creating / editing / switching on is refused by the server */}
      {!hasFeature(m, "custom_push") && (
        <PlanLock feature="custom_push" className="mb-3.5">
          <p className="text-xs">يمكنك الاطلاع على القواعد الحالية وإيقافها، لكن إنشاء قاعدة أو تعديلها يحتاج إلى الترقية.</p>
        </PlanLock>
      )}
      {cards.length === 0 ? (
        <EmptyState icon="bell" testId="custom-push-no-cards" title="لا توجد بطاقة لإضافة قواعد لها" body="القاعدة المخصصة ترسل إشعارًا تلقائيًا لعملاء بطاقة معيّنة عند تحقق شرط تختاره. أنشئ بطاقتك الأولى ثم أضف قواعدها." action={{ href: "/dashboard/cards/new", label: "أنشئ بطاقتك الأولى", icon: "plus" }} />
      ) : (
        <CustomRules cards={cards} rules={rules} />
      )}
      {DEV_TOOLS && <RunNowButton />}
      <OutboxPanel merchantId={m.id} channels={["push"]} />
    </WithPreview>
  );
}
