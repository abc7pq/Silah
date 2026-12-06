import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { CardInputError, serializeConfig } from "@/lib/cardApi";
import { jsonBody } from "@/lib/http";
import { slugify } from "@/lib/ids";
import { gateCardConfig } from "@/lib/limits";

export async function POST(req: Request) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await jsonBody(req);
  // the builder always sends a config; a literal null / number / empty body is a client bug, not a request for a default card
  if (!Object.keys(b).length) return NextResponse.json({ error: "أرسل إعدادات البطاقة" }, { status: 400 });
  let cfg: ReturnType<typeof serializeConfig>;
  try {
    cfg = serializeConfig(b);
  } catch (e) {
    if (e instanceof CardInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  // plan gates: custom field names / referral settings fall back to the defaults on plans without them
  const data = gateCardConfig(m, cfg).data;
  const card = await db.card.create({ data: { ...data, merchantId: m.id, slug: slugify(data.name), status: "inactive" } });
  return NextResponse.json({ id: card.id, slug: card.slug, status: card.status });
}
