import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { CardInputError, serializeConfig } from "@/lib/cardApi";
import { configFromRow, endOfRiyadhDay } from "@/lib/cardModel";
import { arCount } from "@/components/dashboard/plural";
import { jsonBody } from "@/lib/http";
import { gateCardConfig } from "@/lib/limits";
import { syncCardHolders, voidWalletPasses } from "@/lib/wallet/sync";
import { deleteJobsNaming, pendingPromotionJobsOf } from "@/lib/scheduler";

/** «name · 123456-789-012»: the bearer serial at the end of an OutboxLog `to` label (as lib/outbox.ts writes it). */
const TO_WITH_SERIAL = " · \\d{6}-\\d{3}-\\d{3}$";
const SERIAL_LEN = 14;

async function own(id: string) {
  const m = await currentMerchant();
  if (!m) return null;
  const card = await db.card.findFirst({ where: { id, merchantId: m.id } });
  return card ? { m, card } : null;
}

const TYPE_LOCKED = "لا يمكن تغيير نوع البطاقة بعد إصدار أول بطاقة منها. أنشئ بطاقة جديدة بالنوع الآخر.";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b = await jsonBody(req);
  // like POST: an empty / non-object body is a client bug, never a request to reset the card to «بطاقة جديدة» (review
  // 2026-12-19, L3)
  if (!Object.keys(b).length) return NextResponse.json({ error: "أرسل إعدادات البطاقة" }, { status: 400 });
  let cfg: ReturnType<typeof serializeConfig>;
  try {
    cfg = serializeConfig(b);
  } catch (e) {
    if (e instanceof CardInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  // the type is fixed once a card was issued from it (test cards count): the balances and every pass in a wallet were
  // made for this type (review 2026-12-19, M2; owner: test cards count too)
  if (cfg.type !== o.card.type && (await db.customerCard.count({ where: { cardId: o.card.id } })) > 0)
    return NextResponse.json({ error: TYPE_LOCKED, code: "type_locked" }, { status: 409 });
  // fewer stamps on a card that already has holders: a holder with stamps ≥ the new count would be shown «2 من 6» for 8
  // stamps and lose them at the next scan; refused, increases stay allowed (review 2026-12-19B, M6; owner: refuse)
  // serializeConfig returns row-shaped fields (design is a JSON string): read the counts through configFromRow
  const nextCount = cfg.type === "stamp" && o.card.type === "stamp" ? configFromRow({ ...o.card, ...cfg }).design.stampCount : 0;
  if (nextCount > 0 && nextCount < configFromRow(o.card).design.stampCount) {
    const n = await db.customerCard.count({ where: { cardId: o.card.id, stamps: { gte: nextCount } } });
    if (n > 0)
      return NextResponse.json(
        { error: `لا يمكن تقليل عدد الأختام إلى ${nextCount}: ${arCount(n, ["عميل واحد لديه", "عميلان لديهما", "عملاء لديهم", "عميلا لديهم"])} هذا العدد أو أكثر. زد العدد أو أنشئ بطاقة جديدة.`, code: "stamp_count_locked" },
        { status: 409 },
      );
  }
  // fewer visits in a prepaid pack than holders have already used: paid visits would vanish and the scanner would refuse
  // «انتهت زيارات الباقة»; refused like the stamp decrease, increases stay allowed (review 2026-12-21, MDE-4)
  if (cfg.type === "multipass" && o.card.type === "multipass") {
    const nextVisits = configFromRow({ ...o.card, ...cfg }).settings.visitsTotal;
    if (nextVisits > 0 && nextVisits < configFromRow(o.card).settings.visitsTotal) {
      const n = await db.customerCard.count({ where: { cardId: o.card.id, visits: { gte: nextVisits } } });
      if (n > 0)
        return NextResponse.json(
          { error: `لا يمكن تقليل زيارات الباقة إلى ${nextVisits}: ${arCount(n, ["عميل واحد استخدم", "عميلان استخدما", "عملاء استخدموا", "عميلا استخدموا"])} هذا العدد أو أكثر من زيارات الباقة المدفوعة. زد العدد أو أنشئ بطاقة جديدة.`, code: "visits_total_locked" },
          { status: 409 },
        );
    }
  }
  // plan gates: on plans without custom_fields / referral the saved field names / referral settings are kept as they were
  const { data, dropped } = gateCardConfig(o.m, cfg, o.card);
  const card = await db.card.update({ where: { id: o.card.id }, data });
  // a changed fixed expiry date reaches the holders who carry the OLD date: extending a coupon or campaign used to
  // change nothing for existing cards, the scanner kept refusing them on the old date (review 2026-12-21, MDE-3).
  // Switched to «غير محدودة» → those holders lose the date; switched to «مدة» → they keep theirs (issue-based)
  {
    const oldX = configFromRow(o.card).settings.expiry;
    const newX = configFromRow(card).settings.expiry;
    if (oldX.mode === "date" && oldX.date && (newX.mode !== "date" || newX.date !== oldX.date) && newX.mode !== "days") {
      const nextAt = newX.mode === "date" && newX.date ? endOfRiyadhDay(newX.date) : null;
      await db.customerCard.updateMany({ where: { cardId: card.id, expiresAt: endOfRiyadhDay(oldX.date) }, data: { expiresAt: nextAt, version: { increment: 1 } } });
    }
  }
  // passes already in Apple / Google Wallet follow the new design, fields and texts (background, a few at a time)
  const prev = o.card as unknown as Record<string, unknown>;
  const now = card as unknown as Record<string, unknown>;
  if (Object.keys(data).some((k) => String(prev[k] ?? "") !== String(now[k] ?? ""))) syncCardHolders({ cardId: card.id }, { reason: "card edited" });
  return NextResponse.json({ id: card.id, slug: card.slug, status: card.status, ...(dropped.length ? { locked: dropped } : {}) });
}

/**
 * Deleting a card removes it with every customer card (pass) issued from it and their transaction history
 * (cascade). Customers themselves stay in the customer list. Passes in Apple / Google Wallet are voided first
 * (`voidWalletPasses`: Google at once, iPhones pushed to refresh while the rows still exist; bounded to 8 s).
 * - An ACTIVE card that has customers cannot be deleted: pause it first (409, code "active_with_customers").
 * - A card with customers needs `?confirm=<number of customer cards>` so a stale dialog cannot delete more than it showed.
 */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const customers = await db.customerCard.count({ where: { cardId: o.card.id } });
  if (customers > 0 && o.card.status === "active")
    return NextResponse.json(
      { error: `البطاقة نشطة ولديها ${customers === 1 ? "عميل واحد" : customers === 2 ? "عميلان" : `${customers} ${customers % 100 >= 3 && customers % 100 <= 10 ? "عملاء" : "عميلا"}`}. أوقفها أولا، ثم احذفها إن أردت.`, code: "active_with_customers", customers },
      { status: 409 },
    );
  const confirm = Number(new URL(req.url).searchParams.get("confirm"));
  if (customers > 0 && confirm !== customers)
    return NextResponse.json({ error: `لدى البطاقة ${customers === 1 ? "عميل واحد" : customers === 2 ? "عميلان" : `${customers} ${customers % 100 >= 3 && customers % 100 <= 10 ? "عملاء" : "عميلا"}`}. أكّد الحذف بعد مراجعة العدد.`, code: "confirm", customers }, { status: 409 });
  const voidedPasses = customers > 0 ? await voidWalletPasses({ cardId: o.card.id }).catch(() => 0) : 0;
  const mid = o.card.merchantId;
  // rows that point at the card by id without a relation (nothing cascades): its promotions and their pending push jobs,
  // its rules, its scheduled messages and their pending per-recipient jobs are deleted with it (round 34, L12 / L15:
  // a paused promotion of a deleted card used to linger as «—» on the promotions page and could be re-activated).
  // The holders' OutboxLog rows are deleted with the card (LC-4; until round 41 only the name was stripped from `to`).
  const [promoIds, pushIds, holders] = await Promise.all([
    db.promotion.findMany({ where: { merchantId: mid, cardId: o.card.id }, select: { id: true } }).then((l) => l.map((p) => p.id)),
    db.pushMessage.findMany({ where: { merchantId: mid, cardId: o.card.id, status: { in: ["scheduled", "sending"] } }, select: { id: true } }).then((l) => l.map((p) => p.id)),
    db.customerCard.findMany({ where: { cardId: o.card.id }, select: { id: true, code: true } }),
  ]);
  const codes = holders.map((c) => c.code);
  const holderIds = holders.map((c) => c.id);
  const [promos, promoJobs, rules, pushes, pushJobs, holderJobs] = await db.$transaction([
    db.promotion.deleteMany({ where: { merchantId: mid, cardId: o.card.id } }),
    db.scheduledJob.deleteMany({ where: pendingPromotionJobsOf(mid, promoIds) }),
    db.autoPushRule.deleteMany({ where: { merchantId: mid, cardId: o.card.id } }),
    db.pushMessage.deleteMany({ where: { merchantId: mid, cardId: o.card.id, status: { in: ["scheduled", "sending"] } } }),
    db.scheduledJob.deleteMany({ where: { merchantId: mid, kind: "push_send", status: "pending", OR: pushIds.length ? pushIds.map((id) => ({ dedupeKey: { startsWith: `push:${id}:` } })) : [{ id: "" }] } }),
    // finished send jobs of the deleted holders keep «name · serial» in their payload for the panel: gone with the card
    // too, in one set-based statement inside the transaction (review 2026-12-21C, PERF-4: 100 LIKEs per 100 holders)
    deleteJobsNaming(mid, [], holderIds),
    // the holders' log rows go with the card: stripping the name from `to` left it in `body` («سارة، نفتقد زياراتك…»), and
    // a later «حذف بيانات العميل» no longer found those rows (its serial was gone) (review 2026-12-21C, LC-4). Older rows
    // already stripped to the bare serial by a delete before this round go too
    db.$executeRaw`DELETE FROM "OutboxLog" WHERE "merchantId" = ${mid} AND (("to" ~ ${TO_WITH_SERIAL} AND right("to", ${SERIAL_LEN}) IN (SELECT unnest(${codes}::text[]))) OR "to" IN (SELECT unnest(${codes}::text[])))`,
    db.card.delete({ where: { id: o.card.id } }),
  ]);
  for (const loc of await db.location.findMany({ where: { merchantId: o.card.merchantId, cardIds: { contains: o.card.id } }, select: { id: true, cardIds: true } })) {
    let ids: string[] = [];
    try {
      ids = JSON.parse(loc.cardIds) as string[];
    } catch {}
    await db.location.update({ where: { id: loc.id }, data: { cardIds: JSON.stringify(ids.filter((x) => x !== o.card.id)) } });
  }
  return NextResponse.json({ ok: true, deletedCustomerCards: customers, voidedPasses, deletedPromotions: promos.count, removedRules: rules.count, cancelledPushes: pushes.count, removedJobs: promoJobs.count + pushJobs.count + holderJobs });
}
