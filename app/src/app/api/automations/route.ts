import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { parseGraph, validateGraph } from "@/lib/automations";
import { jsonBody } from "@/lib/http";
import { requireFeature } from "@/lib/limits";

export async function GET() {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await db.automation.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" } });
  return NextResponse.json(rows.map((a) => ({ id: a.id, name: a.name, triggers: a.triggers, status: a.status, enabled: a.enabled, createdAt: a.createdAt })));
}

/** Create: { name, graph? } (graph = imported JSON). */
export async function POST(req: Request) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const locked = requireFeature(m, "custom_push"); // plan gate: the custom automation builder is a Business feature
  if (locked) return NextResponse.json({ error: locked, locked: "custom_push" }, { status: 403 });
  const b = await jsonBody(req);
  const name = String(b.name ?? "").trim().slice(0, 80);
  if (!name) return NextResponse.json({ error: "أدخل اسم الأتمتة" }, { status: 400 });
  const graph = parseGraph(b.graph ?? {});
  const v = validateGraph(graph);
  const a = await db.automation.create({ data: { merchantId: m.id, name, graph: JSON.stringify(graph), status: v.status, triggers: v.triggers } });
  return NextResponse.json({ id: a.id });
}
