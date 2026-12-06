import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { parseGraph, saveGraph } from "@/lib/automations";
import { jsonBody } from "@/lib/http";
import { requireFeature } from "@/lib/limits";

async function own(id: string) {
  const m = await currentMerchant();
  if (!m) return null;
  const a = await db.automation.findFirst({ where: { id, merchantId: m.id } });
  return a ? { m, a } : null;
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "الأتمتة غير موجودة" }, { status: 404 });
  const { a } = o;
  return NextResponse.json({ id: a.id, name: a.name, status: a.status, enabled: a.enabled, triggers: a.triggers, graph: parseGraph(a.graph), updatedAt: a.updatedAt });
}

/** Save: { name?, graph?, enabled? } — status + triggers count are recomputed server-side. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "الأتمتة غير موجودة" }, { status: 404 });
  const b = await jsonBody(req);
  // plan gate: without custom_push existing automations can be viewed and switched off, not edited or switched on
  const locked = requireFeature(o.m, "custom_push");
  if (locked && (b.graph !== undefined || b.name !== undefined || b.enabled === true)) return NextResponse.json({ error: locked, locked: "custom_push" }, { status: 403 });
  const name = b.name === undefined ? undefined : String(b.name).trim().slice(0, 80) || o.a.name;
  const enabled = typeof b.enabled === "boolean" ? b.enabled : undefined;
  const graph = b.graph === undefined ? parseGraph(o.a.graph) : parseGraph(b.graph);
  const a = await saveGraph(o.a.id, graph, { name, enabled });
  return NextResponse.json({ id: a.id, name: a.name, status: a.status, enabled: a.enabled, triggers: a.triggers, updatedAt: a.updatedAt });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "الأتمتة غير موجودة" }, { status: 404 });
  await db.automationRun.deleteMany({ where: { automationId: o.a.id } });
  await db.automation.delete({ where: { id: o.a.id } });
  return NextResponse.json({ ok: true });
}
