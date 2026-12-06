import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { devProbe } from "@/lib/devProbe";
import { effectivePlan, hasFeature } from "@/lib/limits";
import { effectivePermissions } from "@/lib/permissions";
import { ManagersClient, type MgrRow } from "@/components/dashboard/ManagersClient";

export default async function Managers() {
  const m = await requireMerchant();
  await devProbe("managers");
  const [rows, locations] = await Promise.all([
    db.manager.findMany({ where: { merchantId: m.id }, include: { location: { select: { name: true } }, _count: { select: { transactions: true } } }, orderBy: { createdAt: "asc" } }),
    db.location.findMany({ where: { merchantId: m.id }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const roles = hasFeature(m, "staff_roles");
  const data: MgrRow[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    notes: r.notes,
    locationId: r.locationId,
    location: r.location?.name ?? null,
    active: r.active,
    createdAt: r.createdAt.toISOString(),
    scans: r._count.transactions,
    // what applies now: the stored list on Business (and during the trial), every permission on other plans
    permissions: effectivePermissions(r.permissions, roles),
  }));
  return <ManagersClient rows={data} locations={locations} limit={effectivePlan(m).limits.scanners} staffRoles={roles} />;
}
