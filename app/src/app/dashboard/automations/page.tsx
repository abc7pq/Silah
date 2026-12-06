import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { AutomationList } from "@/components/automations/AutomationList";
import { fmtRiyadh } from "@/lib/pushRules";
import { devProbe } from "@/lib/devProbe";
import { hasFeature } from "@/lib/limits";

export const dynamic = "force-dynamic";


export default async function Automations() {
  const m = await requireMerchant();
  await devProbe("automations");
  const [rows, customers, waiting] = await Promise.all([
    db.automation.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" } }),
    db.customer.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, name: true, phone: true, email: true } }),
    // runs parked on a Wait step, per automation: how many + the next wake-up
    db.automationRun.groupBy({ by: ["automationId"], where: { merchantId: m.id, status: "waiting" }, _count: { _all: true }, _min: { resumeAt: true } }),
  ]);
  const wait = new Map(waiting.map((w) => [w.automationId, { n: w._count._all, next: w._min.resumeAt?.toISOString() ?? null }]));
  return (
    <Main>
      <AutomationList
        rows={rows.map((a) => ({ id: a.id, name: a.name, triggers: a.triggers, status: a.status, enabled: a.enabled, createdAt: a.createdAt.toISOString(), created: fmtRiyadh(a.createdAt), waiting: wait.get(a.id)?.n ?? 0, nextAt: wait.get(a.id)?.next ?? null }))}
        customers={customers}
        locked={!hasFeature(m, "custom_push")}
      />
    </Main>
  );
}
