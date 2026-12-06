import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { requireFeature } from "@/lib/limits";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const locked = requireFeature(m, "custom_push"); // plan gate
  if (locked) return NextResponse.json({ error: locked, locked: "custom_push" }, { status: 403 });
  const a = await db.automation.findFirst({ where: { id: (await ctx.params).id, merchantId: m.id } });
  if (!a) return NextResponse.json({ error: "الأتمتة غير موجودة" }, { status: 404 });
  const copy = await db.automation.create({
    data: { merchantId: m.id, name: `${a.name} (نسخة)`.slice(0, 80), triggers: a.triggers, status: a.status, graph: a.graph, enabled: false },
  });
  return NextResponse.json({ id: copy.id });
}
