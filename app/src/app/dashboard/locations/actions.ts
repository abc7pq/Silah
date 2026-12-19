"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { checkLimit, withMerchantLock } from "@/lib/limits";
import { syncCardHolders } from "@/lib/wallet/sync";
import { fixTanween } from "@/lib/cardModel";

// a location shows on the lock screen through the wallet pass: passes already in a wallet are refreshed after a change
const syncPasses = (merchantId: string) => syncCardHolders({ merchantId }, { reason: "locations changed" });

export type LocationInput = {
  id?: string;
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  radius: number;
  active: boolean;
  cardIds: string[];
  message: string;
};

export type ActionResult = { ok: true; id: string } | { ok: false; error: string };

const coord = (v: unknown, max: number) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= max ? +n.toFixed(6) : null;
};

export async function saveLocation(input: LocationInput): Promise<ActionResult> {
  const m = await requireMerchant();
  const name = fixTanween(String(input.name ?? "").trim()).slice(0, 80);
  if (!name) return { ok: false, error: "أدخل اسم الموقع." };
  const lat = coord(input.lat, 90);
  const lng = coord(input.lng, 180);
  // a value typed but out of range says so (QA 2026-12-08: latitude 999 said «enter both»)
  const typed = (v: unknown) => v !== null && v !== undefined && v !== "";
  if (typed(input.lat) && lat === null) return { ok: false, error: "خط العرض يجب أن يكون رقمًا بين ‎-90 و90 (مثل 24.7136)." };
  if (typed(input.lng) && lng === null) return { ok: false, error: "خط الطول يجب أن يكون رقمًا بين ‎-180 و180 (مثل 46.6753)." };
  if ((lat === null) !== (lng === null)) return { ok: false, error: "أدخل خط العرض وخط الطول معًا أو حدد الموقع على الخريطة." };
  const radius = Math.round(Number(input.radius));
  if (!Number.isFinite(radius) || radius < 50 || radius > 1000) return { ok: false, error: "نطاق الإشعار يجب أن يكون بين 50 و1000 متر." };
  const own = await db.card.findMany({ where: { merchantId: m.id }, select: { id: true } });
  const allowed = new Set(own.map((c) => c.id));
  const cardIds = [...new Set((input.cardIds ?? []).filter((id) => allowed.has(id)))];
  const data = {
    name,
    address: String(input.address ?? "").trim().slice(0, 300),
    lat,
    lng,
    radius,
    active: !!input.active,
    cardIds: JSON.stringify(cardIds),
    message: fixTanween(String(input.message ?? "").trim()).slice(0, 160),
  };
  let id = input.id;
  if (id) {
    const r = await db.location.updateMany({ where: { id, merchantId: m.id }, data });
    if (!r.count) return { ok: false, error: "الموقع غير موجود." };
  } else {
    // count and insert under the merchant's "locations" lock (round 26): two saves at once cannot both pass the count
    const r = await withMerchantLock(m.id, "locations", async (tx): Promise<{ error: string } | { id: string }> => {
      const over = checkLimit(m, "locations", await tx.location.count({ where: { merchantId: m.id } }));
      if (over) return { error: over };
      return { id: (await tx.location.create({ data: { ...data, merchantId: m.id } })).id };
    });
    if ("error" in r) return { ok: false, error: r.error };
    id = r.id;
  }
  revalidatePath("/dashboard/locations");
  syncPasses(m.id);
  return { ok: true, id };
}

export async function setLocationActive(id: string, active: boolean): Promise<ActionResult> {
  const m = await requireMerchant();
  const r = await db.location.updateMany({ where: { id, merchantId: m.id }, data: { active: !!active } });
  revalidatePath("/dashboard/locations");
  if (r.count) syncPasses(m.id);
  return r.count ? { ok: true, id } : { ok: false, error: "الموقع غير موجود." };
}

export async function deleteLocation(id: string): Promise<ActionResult> {
  const m = await requireMerchant();
  const r = await db.location.deleteMany({ where: { id, merchantId: m.id } });
  revalidatePath("/dashboard/locations");
  revalidatePath("/dashboard/managers");
  if (r.count) syncPasses(m.id);
  return r.count ? { ok: true, id } : { ok: false, error: "الموقع غير موجود." };
}
