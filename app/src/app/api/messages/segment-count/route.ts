import { currentMerchant } from "@/lib/auth";
import { countSegment } from "@/lib/segments";
import { db } from "@/lib/db";
import { cleanRules, withChannelRules, type AudienceChannel } from "@/components/messages/audience";

/** POST { cardId?, rules: Rule[], channel?: "push"|"sms"|"email" } → { count, noConsent } — live "N customers will
 *  receive", and how many matching customers are left out because they did not agree to marketing messages. */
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
  const rules = cleanRules(body.rules);
  const [count, noConsent] = await Promise.all([
    countSegment(m.id, withChannelRules(rules, channel), cardId || undefined),
    countSegment(m.id, [{ field: "cardStatus", op: "neq", value: "removed" }, { field: "marketing", op: "eq", value: "false" }, ...rules], cardId || undefined),
  ]);
  return Response.json({ count, noConsent });
}
