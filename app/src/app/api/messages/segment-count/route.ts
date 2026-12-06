import { currentMerchant } from "@/lib/auth";
import { countSegment } from "@/lib/segments";
import { db } from "@/lib/db";
import { cleanRules, withChannelRules, type AudienceChannel } from "@/components/messages/audience";

/** POST { cardId?, rules: Rule[], channel?: "push"|"sms"|"email" } → { count } — live "N customers will receive". */
export async function POST(req: Request) {
  const m = await currentMerchant();
  if (!m) return Response.json({ error: "unauthorized" }, { status: 401 });
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const channel: AudienceChannel = body.channel === "sms" || body.channel === "email" ? body.channel : "push";
  let cardId = typeof body.cardId === "string" ? body.cardId : "";
  if (cardId && !(await db.card.findFirst({ where: { id: cardId, merchantId: m.id }, select: { id: true } }))) cardId = "";
  const count = await countSegment(m.id, withChannelRules(cleanRules(body.rules), channel), cardId || undefined);
  return Response.json({ count });
}
