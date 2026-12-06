import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { slugify } from "@/lib/ids";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const c = await db.card.findFirst({ where: { id: (await ctx.params).id, merchantId: m.id } });
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  const name = `${c.name} (نسخة)`;
  const copy = await db.card.create({
    data: { merchantId: m.id, name, slug: slugify(name), type: c.type, status: "inactive", design: c.design, settings: c.settings, info: c.info, formFields: c.formFields },
  });
  return NextResponse.json({ id: copy.id });
}
