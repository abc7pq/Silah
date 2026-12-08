import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { categoryForBusiness } from "@/config/templates";
import { jsonBody } from "@/lib/http";
import { cleanBusinessType } from "@/config/cardTypes";

/** Where the owner goes after the onboarding modal: an owner with no cards yet goes to the templates of their business. */
async function nextUrl(merchantId: string, businessType: string) {
  if (await db.card.count({ where: { merchantId } })) return null;
  const cat = categoryForBusiness(businessType);
  return cat === "all" ? "/dashboard/cards/templates?first=1" : `/dashboard/cards/templates?cat=${cat}&first=1`;
}

const coord = (v: unknown, max: number) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= max ? +n.toFixed(6) : null;
};

export async function POST(req: Request) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await jsonBody(req);
  // "إخفاء" on the dashboard start-here checklist
  if (b.hideStartHere) {
    let cur: Record<string, unknown> = {};
    try {
      cur = JSON.parse(m.settings || "{}");
    } catch {}
    await db.merchant.update({ where: { id: m.id }, data: { settings: JSON.stringify({ ...cur, startHereHidden: true }) } });
    return NextResponse.json({ ok: true });
  }
  if (b.skip) {
    await db.merchant.update({ where: { id: m.id }, data: { onboarded: true } });
    return NextResponse.json({ ok: true, next: await nextUrl(m.id, m.businessType) });
  }
  const companyName = String(b.companyName ?? "").trim().slice(0, 120);
  const businessType = String(b.businessType ?? "").trim() ? cleanBusinessType(b.businessType, "أخرى") : "";
  if (!companyName || !businessType) return NextResponse.json({ error: "missing" }, { status: 400 });
  const address = String(b.address ?? "").trim().slice(0, 300);
  const lat = coord(b.lat, 90);
  const lng = coord(b.lng, 180);
  const hasPos = lat !== null && lng !== null;

  await db.merchant.update({
    where: { id: m.id },
    data: { onboarded: true, companyName, businessType, ...(address ? { address } : {}), ...(hasPos ? { lat, lng } : {}) },
  });

  // first location from the onboarding pin, only if the merchant has none yet
  if (hasPos && (await db.location.count({ where: { merchantId: m.id } })) === 0) {
    await db.location.create({
      data: { merchantId: m.id, name: "الفرع الرئيسي", address, lat, lng, radius: 100, message: `أنت قريب من ${companyName}! يسعدنا أن تمرّ علينا.` },
    });
  }
  return NextResponse.json({ ok: true, next: await nextUrl(m.id, businessType) });
}
