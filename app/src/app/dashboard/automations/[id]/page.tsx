import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant, hookToken } from "@/lib/auth";
import { origin } from "@/lib/origin";
import { RFM_DEFAULTS, type RfmSeg } from "@/lib/rfm";
import { parseGraph } from "@/lib/automations";
import { LazyAutomationEditor } from "@/components/automations/EditorLoader";
import { hasFeature } from "@/lib/limits";

export const dynamic = "force-dynamic";
export const metadata = { title: "محرر الأتمتة — صِلة" };

export default async function AutomationEditorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ log?: string }> }) {
  const m = await requireMerchant();
  const { id } = await params;
  const openLog = (await searchParams).log === "1";
  const a = await db.automation.findFirst({ where: { id, merchantId: m.id } });
  if (!a) notFound();
  const [cards, customers] = await Promise.all([
    db.card.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, type: true } }),
    db.customer.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, name: true, phone: true, email: true } }),
  ]);
  let segs: RfmSeg[] = RFM_DEFAULTS;
  try {
    const s = JSON.parse(m.settings || "{}");
    if (Array.isArray(s.rfm) && s.rfm.length) segs = s.rfm;
  } catch {}
  return (
    <main aria-labelledby="automation-editor-title" className="relative">
      <h1 id="automation-editor-title" className="sr-only top-2 right-2">محرر الأتمتة: {a.name}</h1>
      <LazyAutomationEditor
        id={a.id}
        name={a.name}
        enabled={a.enabled}
        graph={parseGraph(a.graph)}
        cards={cards}
        customers={customers}
        segments={[...new Set(segs.map((s) => s.name))]}
        webhookUrl={`${await origin()}/api/automations/hook/${a.id}?token=${hookToken(a.id)}`}
        openLog={openLog}
        locked={!hasFeature(m, "custom_push")}
      />
    </main>
  );
}
