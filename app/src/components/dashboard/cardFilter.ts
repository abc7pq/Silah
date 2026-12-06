import "server-only";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { CARD_COOKIE } from "./time";

/**
 * The "current card" chosen in the top bar switcher (cookie `silah_card`).
 * Returns the card id when it belongs to the merchant, otherwise null (= all cards).
 */
export async function currentCardId(merchantId: string): Promise<string | null> {
  const raw = (await cookies()).get(CARD_COOKIE)?.value;
  if (!raw || raw === "all") return null;
  const id = decodeURIComponent(raw);
  const card = await db.card.findFirst({ where: { id, merchantId }, select: { id: true } });
  return card?.id ?? null;
}
