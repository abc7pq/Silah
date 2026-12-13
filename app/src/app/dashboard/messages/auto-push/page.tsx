import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { PageHead } from "@/components/dash/ui";
import { WithPreview } from "@/components/messages/Preview";
import { OutboxPanel } from "@/components/messages/OutboxPanel";
import { RunNowButton } from "@/components/messages/RunNow";
import { ScheduledPanel } from "@/components/messages/ScheduledPanel";
import { CardPicker, DisableAll, PresetBlocks, type PresetState } from "@/components/messages/PresetBlocks";
import { ALL_PRESETS, parseConfig, presetKey } from "@/lib/pushRules";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";
import { DEV_TOOLS } from "@/components/ui/devTools";
import { hasFeature } from "@/lib/limits";
import { PlanLock } from "@/components/dash/PlanLock";

function hasBirthdayField(formFields: string) {
  try {
    const f = JSON.parse(formFields || "[]") as { key?: string; type?: string }[];
    return Array.isArray(f) && f.some((x) => x.key === "birthday" || /birth|dob/i.test(x.key ?? ""));
  } catch {
    return false;
  }
}

export default async function AutoPush({ searchParams }: { searchParams: Promise<{ card?: string }> }) {
  const m = await requireMerchant();
  await devProbe("messages");
  const sp = await searchParams;
  const cards = await db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true, formFields: true }, orderBy: { createdAt: "asc" } });
  const card = cards.find((c) => c.id === sp.card) ?? cards.find((c) => c.status === "active") ?? cards[0];
  const rows = card ? await db.autoPushRule.findMany({ where: { merchantId: m.id, kind: "preset", cardId: card.id } }) : [];
  const states: PresetState[] = ALL_PRESETS.map((d) => {
    const r = rows.find((x) => presetKey(x.trigger, parseConfig(x.config, d).segment) === d.key);
    const c = r ? parseConfig(r.config, d) : null;
    return { key: d.key, enabled: r?.enabled ?? false, message: r?.message || d.message, amount: c?.amount ?? d.amount, saved: !!r };
  });
  const anyOn = states.some((s) => s.enabled);
  return (
    <WithPreview>
      <PageHead title="أتمتة الإشعارات" sub="إشعارات تلقائية جاهزة لكل بطاقة: تهنّئ العميل في المناسبات، وتطلب تقييمه، وتدعوه للعودة." />
      {/* locked account only (one plan since round 20): settings stay visible, switching a push on is refused by the server */}
      {!hasFeature(m, "auto_push") && (
        <PlanLock feature="auto_push" className="mb-3.5">
          <p className="text-xs">يمكنك الاطلاع على الإشعارات وإيقافها، لكن تفعيلها يحتاج إلى اشتراك ساري.</p>
        </PlanLock>
      )}
      {!card ? (
        <EmptyState icon="bolt" testId="auto-push-no-cards" title="لا توجد بطاقة لتفعيل إشعاراتها التلقائية" body="الإشعارات التلقائية (عيد الميلاد، طلب التقييم، دعوة العودة) تعمل لكل بطاقة على حدة. أنشئ بطاقتك الأولى ثم فعّلها من هنا." action={{ href: "/dashboard/cards/new", label: "أنشئ بطاقتك الأولى", icon: "plus" }} />
      ) : (
        <>
          <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
            <CardPicker cards={cards} value={card.id} />
            <DisableAll cardId={card.id} anyOn={anyOn} />
          </div>
          {card.status !== "active" && (
            <div className="mb-3 rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber-800" role="alert">
              {card.status === "paused" ? <>البطاقة «{card.name}» موقوفة: يمكنك ضبط الإشعارات وحفظها، لكنها لن تُرسل حتى تعيد تفعيلها.</> : <>البطاقة «{card.name}» غير مفعّلة: يمكنك ضبط الإشعارات وحفظها، لكنها لن تُرسل حتى تفعيل البطاقة.</>}
            </div>
          )}
          <PresetBlocks cardId={card.id} states={states} hasBirthday={hasBirthdayField(card.formFields)} locked={!hasFeature(m, "auto_push")} />
        </>
      )}
      {DEV_TOOLS && <RunNowButton />}
      <ScheduledPanel merchantId={m.id} />
      <OutboxPanel merchantId={m.id} channels={["push"]} />
    </WithPreview>
  );
}
