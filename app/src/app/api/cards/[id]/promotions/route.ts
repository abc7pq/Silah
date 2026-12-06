import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { serializePromotion } from "@/lib/cardApi";
import { jsonBody } from "@/lib/http";

async function own(id: string) {
  const m = await currentMerchant();
  if (!m) return null;
  const card = await db.card.findFirst({ where: { id, merchantId: m.id }, select: { id: true } });
  return card ? { m, card } : null;
}

function view(p: { id: string; name: string; description: string; status: string; startsAt: Date | null; endsAt: Date | null; config: string; usages: number }) {
  let config = {};
  try {
    config = JSON.parse(p.config || "{}");
  } catch {}
  return { id: p.id, name: p.name, description: p.description, status: p.status, startsAt: p.startsAt, endsAt: p.endsAt, usages: p.usages, config };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "not found" }, { status: 404 });
  const rows = await db.promotion.findMany({ where: { merchantId: o.m.id, cardId: o.card.id }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ promotions: rows.map(view) });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "not found" }, { status: 404 });
  const p = serializePromotion(await jsonBody(req));
  const errors: Record<string, string> = {};
  if (!p.name) errors.name = "اسم العرض مطلوب";
  if (!p.config.image) errors.image = "صورة العرض مطلوبة (960×252)";
  if (!p.startsAt) errors.startsAt = "تاريخ البداية مطلوب";
  if (!p.endsAt) errors.endsAt = "تاريخ النهاية مطلوب";
  if (p.startsAt && p.endsAt && p.endsAt < p.startsAt) errors.endsAt = "تاريخ النهاية قبل البداية";
  if (Object.keys(errors).length) return NextResponse.json({ error: "أكمل الحقول المطلوبة", errors }, { status: 400 });
  const row = await db.promotion.create({
    data: { merchantId: o.m.id, cardId: o.card.id, name: p.name, description: p.description, startsAt: p.startsAt, endsAt: p.endsAt, status: "active", config: JSON.stringify(p.config) },
  });
  return NextResponse.json({ promotion: view(row) });
}
