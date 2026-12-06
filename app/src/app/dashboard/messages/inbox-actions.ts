"use server";

import { revalidatePath } from "next/cache";
import { syncWallets } from "@/lib/wallet/sync";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { configFromRow } from "@/lib/cardModel";
import { loadStampLife } from "@/components/customer/server";
import { CARD_BUSY, CardBusyError, CONFLICT, isUniqueViolation, withCardRetry, writeCardGuarded } from "@/lib/scanner";

/**
 * Inbox details pane quick action: +1 stamp (stamp cards) or +1 visit (other types), recorded as a dashboard adjustment.
 * A card that is not active yet (inactive / paused) is in test mode: the stamp is allowed and recorded as a test
 * transaction (test: true), which is left out of revenue and stats and wiped when the card is activated.
 */
export async function inboxAddStamp(fd: FormData) {
  const m = await requireMerchant();
  const back = String(fd.get("back") ?? "/dashboard/messages");
  const safeBack = back.startsWith("/dashboard/messages") ? back : "/dashboard/messages";
  const cc = await db.customerCard.findFirst({ where: { id: String(fd.get("id") ?? ""), card: { merchantId: m.id } }, include: { card: true } });
  const sep = safeBack.includes("?") ? "&" : "?";
  if (!cc) redirect(`${safeBack}${sep}qa=${encodeURIComponent("البطاقة غير موجودة")}`);
  if (cc.status === "removed") redirect(`${safeBack}${sep}qa=${encodeURIComponent("حذف العميل هذه البطاقة من جواله")}`);
  // optional idempotency key from the form (a double submit must not add twice)
  const rid = String(fd.get("requestId") ?? "").trim();
  const requestId = /^[A-Za-z0-9_-]{8,64}$/.test(rid) ? `inbox_${rid}` : null;
  // read → compute → ONE guarded write with its Transaction row (CustomerCard.version), retried on a concurrent change
  let note = "";
  try {
    note = await withCardRetry(async () => {
      const cur = await db.customerCard.findFirst({ where: { id: cc.id, card: { merchantId: m.id } }, include: { card: true } });
      if (!cur) return "البطاقة غير موجودة";
      const test = cur.card.status !== "active";
      const data: Record<string, number | Date> = {};
      let n = "إضافة ختم من صندوق الوارد";
      let after = 0;
      if (cur.card.type === "stamp") {
        const cfg = configFromRow(cur.card);
        const total = Math.max(1, cfg.design.stampCount);
        const life = await loadStampLife(cur, cfg); // stamp life: expired stamps do not count
        after = (life ? life.active : cur.stamps) + 1;
        if (after >= total) {
          data.rewardsAvailable = cur.rewardsAvailable + 1;
          data.lastRewardAt = new Date();
          after = 0;
          n += " — اكتملت مكافأة";
        }
        data.stamps = after;
      } else {
        after = cur.visits + 1;
        data.visits = after;
        n = "إضافة زيارة من صندوق الوارد";
      }
      if (test) n += " (وضع تجريبي)";
      data.lastVisitAt = new Date();
      try {
        const ok = await writeCardGuarded(cur, data, [{ merchantId: m.id, customerCardId: cur.id, kind: "adjust", amount: 1, balance: after, device: "dashboard", note: n, test, requestId }]);
        return ok ? n : CONFLICT;
      } catch (e) {
        if (requestId && isUniqueViolation(e)) return "تمت هذه الإضافة مسبقًا ولم تُكرَّر";
        throw e;
      }
    }, cc.id);
  } catch (e) {
    if (!(e instanceof CardBusyError)) throw e;
    redirect(`${safeBack}${sep}qa=${encodeURIComponent(CARD_BUSY)}#inbox-details`);
  }
  syncWallets(cc.id, { reason: "inbox:adjust" });
  revalidatePath("/dashboard/messages");
  // #inbox-details: on phones the details pane is below the reader; land on the result message
  redirect(`${safeBack}${sep}qa=${encodeURIComponent(`تم: ${note}`)}&ok=1#inbox-details`);
}
