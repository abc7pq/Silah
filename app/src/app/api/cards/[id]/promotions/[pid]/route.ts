import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string; pid: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id, pid } = await ctx.params;
  const r = await db.promotion.deleteMany({ where: { id: pid, cardId: id, merchantId: m.id } });
  if (!r.count) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
