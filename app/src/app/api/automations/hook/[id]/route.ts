import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { origin } from "@/lib/origin";
import { normalizeSerial } from "@/lib/ids";
import { parseGraph, runAutomation } from "@/lib/automations";
import { verifyHookToken } from "@/lib/auth";
import { jsonBody } from "@/lib/http";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { requireFeature } from "@/lib/limits";

/**
 * Inbound webhook: POST /api/automations/hook/{id}?token={token}
 * The token (shown with the URL in the editor's Webhook trigger panel) is accepted as `?token=` or as the
 * `x-silah-token` header. Body (JSON): { customerId? | serial? | phone? | email? } identifies the customer, then a run starts.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  if (!verifyHookToken(id, req.headers.get("x-silah-token") ?? url.searchParams.get("token"))) {
    const lim = hitIp(req, "hook-auth", 30, 15 * 60e3); // slow down token guessing per address
    if (!lim.ok) return NextResponse.json(tooMany(lim.retryAfterSec).body, tooMany(lim.retryAfterSec).init);
    return NextResponse.json({ error: "رمز Webhook غير صحيح. انسخ الرابط الكامل من محرر الأتمتة" }, { status: 401 });
  }
  const a = await db.automation.findUnique({ where: { id } });
  if (!a) return NextResponse.json({ error: "الأتمتة غير موجودة" }, { status: 404 });
  const g = parseGraph(a.graph);
  if (!g.nodes.some((n) => n.kind === "trigger" && n.type === "webhook" && n.enabled))
    return NextResponse.json({ error: "هذه الأتمتة لا تحتوي على محفز Webhook مفعّل" }, { status: 409 });
  if (!a.enabled) return NextResponse.json({ error: "الأتمتة متوقفة" }, { status: 409 });
  const owner = await db.merchant.findUnique({ where: { id: a.merchantId }, select: { plan: true, trial: true, trialEndsAt: true, paidUntil: true } });
  const locked = owner ? requireFeature(owner, "custom_push") : "الحساب غير موجود";
  if (locked) return NextResponse.json({ error: locked }, { status: 403 });
  const b = await jsonBody(req);
  let customerId: string | null = null;
  if (b.customerId) customerId = (await db.customer.findFirst({ where: { id: String(b.customerId), merchantId: a.merchantId } }))?.id ?? null;
  else if (b.serial) customerId = (await db.customerCard.findFirst({ where: { code: normalizeSerial(String(b.serial)), card: { merchantId: a.merchantId } } }))?.customerId ?? null;
  else if (b.phone) customerId = (await db.customer.findFirst({ where: { merchantId: a.merchantId, phone: String(b.phone) } }))?.id ?? null;
  else if (b.email) customerId = (await db.customer.findFirst({ where: { merchantId: a.merchantId, email: String(b.email).toLowerCase() } }))?.id ?? null;
  if (!customerId) return NextResponse.json({ error: "حدد العميل عبر customerId أو serial أو phone أو email" }, { status: 400 });
  try {
    const r = await runAutomation(a.id, customerId, { test: false, origin: await origin(), triggerType: "webhook", source: "webhook" });
    return NextResponse.json({ ok: true, runId: r.run.id, status: r.status, sent: r.sent });
  } catch (e) {
    console.error("[automations] webhook run failed", a.id, e);
    return NextResponse.json({ error: "تعذّر تشغيل الأتمتة" }, { status: 500 });
  }
}
