import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { devProbe } from "@/lib/devProbe";
import { effectivePlan, limitMessage } from "@/lib/limits";
import { LocationsClient, type LocRow } from "@/components/locations/LocationsClient";

const parseIds = (s: string) => {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export default async function Locations() {
  const m = await requireMerchant();
  await devProbe("locations");
  const [rows, cards] = await Promise.all([
    db.location.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" } }),
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const plan = effectivePlan(m);
  const data: LocRow[] = rows.map((r) => ({ id: r.id, name: r.name, address: r.address, lat: r.lat, lng: r.lng, radius: r.radius, active: r.active, cardIds: parseIds(r.cardIds), message: r.message }));
  return <LocationsClient rows={data} cards={cards} limit={plan.limits.locations} limitMsg={limitMessage("locations", plan)} planName={plan.name} brand={m.companyName} />;
}
