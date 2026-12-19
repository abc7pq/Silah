import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { pendingPromotionJobsOf } from "@/lib/scheduler";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string; pid: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id, pid } = await ctx.params;
  // the promotion's pending push jobs go with it: a job for a vanished promotion used to fail three times (round 34, L12)
  const [r] = await db.$transaction([
    db.promotion.deleteMany({ where: { id: pid, cardId: id, merchantId: m.id } }),
    db.scheduledJob.deleteMany({ where: pendingPromotionJobsOf(m.id, [pid]) }),
  ]);
  if (!r.count) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
