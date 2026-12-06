import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { readContext } from "@/lib/automations";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = (await ctx.params).id;
  const runs = await db.automationRun.findMany({ where: { automationId: id, merchantId: m.id }, orderBy: { createdAt: "desc" }, take: 20 });
  const names = new Map((await db.customer.findMany({ where: { id: { in: runs.map((r) => r.customerId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  return NextResponse.json(
    runs.map((r) => {
      let steps: unknown[] = [];
      try { steps = JSON.parse(r.log || "[]"); } catch {}
      // waiting runs: how many parallel paths are parked
      const paths = r.status === "waiting" ? readContext(r).tokens.filter((t) => t.resumeAt).length || 1 : 0;
      return { id: r.id, status: r.status, paths, createdAt: r.createdAt, updatedAt: r.updatedAt, resumeAt: r.resumeAt, customerId: r.customerId, customerName: (r.customerId && names.get(r.customerId)) || "", steps: Array.isArray(steps) ? steps : [] };
    }),
  );
}
