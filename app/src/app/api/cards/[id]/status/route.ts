import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentOwner } from "@/lib/auth";
import { canActivateCard, withMerchantLock } from "@/lib/limits";
import { configFromRow, validateConfig } from "@/lib/cardModel";
import { jsonBody } from "@/lib/http";
import { syncWallets } from "@/lib/wallet/sync";
import { CONFIRM_EMAIL_FIRST, lastVerifySendFailed, mustConfirmEmail } from "@/lib/email";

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

const MOVE_REFUSED = "لا يمكن نقل البطاقة إلى هذه الحالة. البطاقة التجريبية تُفعَّل أولًا، والإيقاف المؤقت للبطاقة المفعّلة فقط.";
/** Allowed status moves (same status = no change, allowed). */
function canMove(from: string, to: string) {
  if (from === to) return true;
  if (to === "active") return from === "inactive" || from === "paused";
  if (to === "paused") return from === "active";
  return false; // never back to test mode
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
  // the only moves: test → active (first activation: confirmed e-mail, optional test wipe), active ⇄ paused. A direct
  // request used to go test → paused → active and skip both first-activation checks (review 2026-12-19, L2)
  if (!canMove(card.status, status)) return NextResponse.json({ error: MOVE_REFUSED, status: card.status }, { status: 400 });
  if (status === "active") {
    const cfg = configFromRow(card);
    // the pass falls back to the merchant's company name, so an empty card-level name is not a blocker
    const errs = Object.values(validateConfig({ ...cfg, info: { ...cfg.info, companyName: cfg.info.companyName || m.companyName } }));
    if (errs.length)
      return NextResponse.json({ error: `أكمل إعداد البطاقة قبل التفعيل: ${errs.slice(0, 3).join("، ")}${errs.length > 3 ? ` (+${errs.length - 3})` : ""}.`, incomplete: true }, { status: 422 });
    if (card.status === "inactive" && mustConfirmEmail(m))
      return NextResponse.json({ error: CONFIRM_EMAIL_FIRST(m.email, await lastVerifySendFailed(m.id)), confirmEmail: true }, { status: 403 });
  }
  // the test wipe is only for the first activation (inactive → active). Resuming a paused card used to offer it too, and
  // zeroed customers who had joined in test mode and collected real stamps since (review 2026-12-12)
  const wipe = status === "active" && b.wipeTest === true && card.status === "inactive";
  const testIds = wipe
    ? (await db.customerCard.findMany({ where: { cardId: card.id }, select: { id: true, extra: true } }))
        .filter((c) => {
          try {
            return JSON.parse(c.extra || "{}")?.test === true;
          } catch {
            return false;
          }
        })
        .map((c) => c.id)
    : [];
  // round 26: the fair-use count and the status change commit together under the merchant's "cards" lock, so two
  // activations at the same moment cannot both pass the count
  const r = await withMerchantLock(m.id, "cards", async (tx) => {
    // read again under the lock: another request may have moved the card since it was read above
    const now = await tx.card.findUnique({ where: { id: card.id }, select: { status: true } });
    if (!now || now.status !== card.status) return { err: "تغيّرت حالة البطاقة للتو. حدّث الصفحة وأعد المحاولة.", code: 409 };
    if (status === "active") {
      const err = await canActivateCard(m, card.id, tx);
      if (err) return { err, code: 403 };
    }
    let wiped: { transactions: number; cards: number } | undefined;
    if (wipe) {
      const t = await tx.transaction.deleteMany({ where: { test: true, customerCard: { cardId: card.id } } });
      const reset = await tx.customerCard.updateMany({
        where: { id: { in: testIds } },
        data: { stamps: 0, points: 0, balance: 0, totalSpend: 0, visits: 0, rewardsAvailable: 0, rewardsRedeemed: 0, used: false, referralStamps: 0, lastVisitAt: null, lastRewardAt: null, lastRedeemAt: null,
          // a scan read before the wipe must not write its stale balance onto the zeroed card (version guard)
          version: { increment: 1 } },
      });
      wiped = { transactions: t.count, cards: reset.count };
    }
    await tx.card.update({ where: { id: card.id }, data: { status } });
    return { wiped };
  });
  if ("err" in r) return NextResponse.json({ error: r.err }, { status: r.code });
  // the zeroed balances must reach passes already in Apple/Google Wallet
  if (r.wiped) for (const id of testIds) syncWallets(id, { reason: "activation reset" });
  return NextResponse.json({ ok: true, status, ...(r.wiped ? { wiped: r.wiped } : {}) });
}
