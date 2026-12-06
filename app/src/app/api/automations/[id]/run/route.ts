import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { origin } from "@/lib/origin";
import { runAutomation } from "@/lib/automations";
import { jsonBody } from "@/lib/http";
import { requireFeature } from "@/lib/limits";

/** Test run: { customerId?, realWaits? } → waits fast-forwarded by default; realWaits = really wait (resumed by the scheduler). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const locked = requireFeature(m, "custom_push");
  if (locked) return NextResponse.json({ error: locked, locked: ["custom_push"] }, { status: 403 });
  const a = await db.automation.findFirst({ where: { id: (await ctx.params).id, merchantId: m.id } });
  if (!a) return NextResponse.json({ error: "الأتمتة غير موجودة" }, { status: 404 });
  const b = await jsonBody(req);
  try {
    const r = await runAutomation(a.id, b.customerId ? String(b.customerId) : null, { test: true, realWaits: b.realWaits === true, origin: await origin(), merchantId: m.id, source: "تشغيل تجريبي" });
    return NextResponse.json({ id: r.run.id, status: r.status, resumeAt: r.run.resumeAt, sent: r.sent, steps: r.steps, customerId: r.run.customerId, createdAt: r.run.createdAt });
  } catch (e) {
    // the engine's own refusals are Arabic sentences for the merchant; anything else (Prisma, a thrown TypeError) stays in the log
    const msg = e instanceof Error ? e.message : "";
    if (!/[؀-ۿ]/.test(msg)) console.error("[automations] test run failed", a.id, e);
    return NextResponse.json({ error: /[؀-ۿ]/.test(msg) ? msg : "تعذّر التشغيل، حاول مرة أخرى" }, { status: 400 });
  }
}
