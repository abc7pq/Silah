import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentOwner } from "@/lib/auth";
import { canActivateCard } from "@/lib/limits";
import { configFromRow, validateConfig } from "@/lib/cardModel";
import { jsonBody } from "@/lib/http";
import { syncWallets } from "@/lib/wallet/sync";
import { CONFIRM_EMAIL_FIRST, mustConfirmEmail } from "@/lib/email";

async function own(id: string) {
  const m = await currentOwner(); // dashboard session, or the owner signed in to the scanner (one-tap activation there)
  if (!m) return null;
  const card = await db.card.findFirst({ where: { id, merchantId: m.id } });
  return card ? { m, card } : null;
}

/** Test-mode numbers for the activation dialog: test transactions and customer cards issued while not active. */
async function testCounts(cardId: string) {
  const [testTx, issued] = await Promise.all([
    db.transaction.count({ where: { test: true, customerCard: { cardId } } }),
    db.customerCard.count({ where: { cardId } }),
  ]);
  return { testTx, issued };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ status: o.card.status, ...(await testCounts(o.card.id)) });
}

/**
 * body { status: "active" | "inactive" | "paused", wipeTest?: boolean }.
 * Activating with wipeTest deletes the card's test transactions and zeroes the balances of the customer cards that were
 * issued in test mode (the cards themselves are kept, so the merchant's own phone keeps its pass).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const o = await own((await ctx.params).id);
  if (!o) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const { m, card } = o;
  const b = await jsonBody(req);
  const status = b.status;
  if (!["active", "inactive", "paused"].includes(status)) return NextResponse.json({ error: "حالة غير صحيحة" }, { status: 400 });
  if (status === "active") {
    const cfg = configFromRow(card);
    // the pass falls back to the merchant's company name, so an empty card-level name is not a blocker
    const errs = Object.values(validateConfig({ ...cfg, info: { ...cfg.info, companyName: cfg.info.companyName || m.companyName } }));
    if (errs.length)
      return NextResponse.json({ error: `أكمل إعداد البطاقة قبل التفعيل: ${errs.slice(0, 3).join("، ")}${errs.length > 3 ? ` (+${errs.length - 3})` : ""}.`, incomplete: true }, { status: 422 });
    if (card.status === "inactive" && mustConfirmEmail(m)) return NextResponse.json({ error: CONFIRM_EMAIL_FIRST(m.email), confirmEmail: true }, { status: 403 });
    const err = await canActivateCard(m, card.id);
    if (err) return NextResponse.json({ error: err }, { status: 403 });
  }
  let wiped: { transactions: number; cards: number } | undefined;
  // the test wipe is only for the first activation (inactive → active). Resuming a paused card used to offer it too, and
  // zeroed customers who had joined in test mode and collected real stamps since (review 2026-12-12)
  if (status === "active" && b.wipeTest === true && card.status === "inactive") {
    const ccs = await db.customerCard.findMany({ where: { cardId: card.id }, select: { id: true, extra: true } });
    const testIds = ccs.filter((c) => {
      try {
        return JSON.parse(c.extra || "{}")?.test === true;
      } catch {
        return false;
      }
    }).map((c) => c.id);
    const [tx, reset] = await db.$transaction([
      db.transaction.deleteMany({ where: { test: true, customerCard: { cardId: card.id } } }),
      db.customerCard.updateMany({
        where: { id: { in: testIds } },
        data: { stamps: 0, points: 0, balance: 0, totalSpend: 0, visits: 0, rewardsAvailable: 0, rewardsRedeemed: 0, used: false, referralStamps: 0, lastVisitAt: null, lastRewardAt: null, lastRedeemAt: null,
          // a scan read before the wipe must not write its stale balance onto the zeroed card (version guard)
          version: { increment: 1 } },
      }),
      db.card.update({ where: { id: card.id }, data: { status } }),
    ]);
    wiped = { transactions: tx.count, cards: reset.count };
    // the zeroed balances must reach passes already in Apple/Google Wallet
    for (const id of testIds) syncWallets(id, { reason: "activation reset" });
  } else {
    await db.card.update({ where: { id: card.id }, data: { status } });
  }
  return NextResponse.json({ ok: true, status, ...(wiped ? { wiped } : {}) });
}
