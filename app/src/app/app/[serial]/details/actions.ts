"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { findPass } from "@/components/customer/server";
import { recordConsents } from "@/lib/consent";

/**
 * The customer turns marketing messages on or off from their card details page (PDPL: consent can be withdrawn as
 * easily as it was given). The card serial is the bearer key, as for every /app/{serial} page. Logged as a consent row.
 */
export async function setMarketingConsent(serial: string, on: boolean) {
  const cc = await findPass(String(serial ?? ""));
  if (!cc || cc.status === "removed") return { error: "البطاقة غير موجودة" };
  const want = !!on;
  if (cc.customer.marketing !== want) {
    await db.customer.update({ where: { id: cc.customerId }, data: { marketing: want } });
    await recordConsents(cc.card.merchantId, cc.customerId, [{ kind: "marketing", granted: want }], "card_details");
  }
  revalidatePath(`/app/${cc.code}/details`);
  return { ok: true, on: want };
}
