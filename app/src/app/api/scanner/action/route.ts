import { syncWallets } from "@/lib/wallet/sync";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { currentScanner } from "@/lib/auth";
import { KIOSK_CARD_TYPES } from "@/config/cardTypes";
import { clampQueuedAt } from "@/lib/kiosk";
import { applyScan, configFromRow, fmtNum, isVisitStep, SPEND_AMOUNT_TEXT, type CardConfig, type CardState, type ScanInput } from "@/lib/cardModel";
import {
  balanceOf,
  blockFor,
  CARD_BUSY,
  CardBusyError,
  CONFLICT,
  dailyBlock,
  describe,
  findById,
  isTestMode,
  isUniqueViolation,
  maskCard,
  NOT_UNDONE,
  parseExtra,
  payReferralOnFirstVisit,
  REFERRAL_NOTES,
  requirements,
  riyadhDayStart,
  sameRiyadhDay,
  scannerPerms,
  staffNameOf,
  stampsToday,
  undoSnapshot,
  viewFor,
  withCardRetry,
  writeCardGuarded,
  type Row,
  type ScanCard,
} from "@/lib/scanner";
import { deniedMessage } from "@/lib/permissions";
import { jsonBody } from "@/lib/http";
import { loadStampLife } from "@/components/customer/server";
import { arCount } from "@/components/dashboard/plural";

// Business-rule rejections answer 200 + { ok:false, error } so the PWA can show them inline (no failed-request noise).
// a refused operation (rule, limit, balance) is 422 with the Arabic reason, so monitoring can tell it from success
// (QA 2026-12-08); the scanner shows data.error for any status below 500, and its offline queue retries only 409 busy
const fail = (error: string, field?: string) => NextResponse.json({ ok: false, error, field }, { status: 422 });
const KIOSK_UNSUPPORTED = "هذه البطاقة لا تُسجَّل من الكشك. اطلب من الموظف.";
/** The kiosk never redeems (a walk-up customer must not spend someone else's reward). */
const KIOSK_NO_REDEEM = "الصرف غير متاح في الكشك. اطلب من الموظف إتمام الصرف.";

const earnedRewardsMsg = (before: number, after: number) => after > before;

/** «تمت إضافة زيارتين (4 أختام)» / «تمت إضافة 12 زيارة (24 ختمًا)». */
const addedVisits = (times: number, stamps: number) =>
  `تمت إضافة ${arCount(times, ["زيارة واحدة", "زيارتين", "زيارات", "زيارة"])} (${arCount(stamps, ["ختم واحد", "ختمان", "أختام", "ختمًا"])})`;

/** Client idempotency key: one per tapped action, reused on retry (double-tap / lost response protection). */
const cleanRequestId = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z0-9_-]{8,64}$/.test(s) ? s : null;
};

const UNIT: Record<string, string> = { cashback: "ر.س", gift: "ر.س", discount: "ر.س" };
// counted units for the change chip: «+ختم واحد»، «+ختمان»، «+3 أختام»، «+12 ختمًا»
const COUNTED: Record<string, [string, string, string, string]> = {
  stamp: ["ختم واحد", "ختمان", "أختام", "ختمًا"],
  reward: ["نقطة واحدة", "نقطتان", "نقاط", "نقطة"],
  multipass: ["زيارة واحدة", "زيارتان", "زيارات", "زيارة"],
  membership: ["زيارة واحدة", "زيارتان", "زيارات", "زيارة"],
};

function changeText(cfg: CardConfig, kind: string, amount: number, message: string) {
  const unit = UNIT[cfg.type] ?? "";
  const sign = kind === "redeem" || (cfg.type === "multipass" && kind === "visit") ? "−" : "+";
  return kind === "redeem" && cfg.type === "stamp"
    ? `−${arCount(amount, ["مكافأة واحدة", "مكافأتان", "مكافآت", "مكافأة"])}`
    : kind === "adjust"
      ? message
      : kind === "spend"
        ? `خصم ${amount}%`
        : COUNTED[cfg.type]
          ? `${sign}${arCount(amount, COUNTED[cfg.type])}`
          : `${sign}${fmtNum(amount)}${unit ? ` ${unit}` : ""}`;
}

/** The action with this requestId was already applied: answer with that earlier result instead of applying it again. */
async function replay(merchantId: string, requestId: string, view: (c: ScanCard) => ScanCard) {
  const tx = await db.transaction.findUnique({ where: { requestId } });
  if (!tx || tx.merchantId !== merchantId) return null;
  const cc = await findById(merchantId, tx.customerCardId);
  if (!cc) return null;
  const cfg = configFromRow(cc.card);
  const card = view(describe(cc, await loadStampLife(cc, cfg), await dailyBlock(cc, cfg)));
  const message = tx.note && tx.kind === "adjust" ? tx.note : "تم تنفيذ هذه العملية مسبقًا ولم تُكرَّر";
  return NextResponse.json({
    ok: true,
    duplicate: true,
    txId: tx.id,
    kind: tx.kind,
    amount: tx.amount,
    at: tx.createdAt.toISOString(),
    message,
    change: changeText(cfg, tx.kind, tx.amount, message),
    earnedReward: false,
    test: tx.test,
    card,
  });
}

/** What one attempt produced: a business-rule answer (nothing written) or the committed operation. */
type Attempt =
  | { done: NextResponse }
  | { cc: Row; cfg: CardConfig; kind: string; amount: number; message: string; earnedReward: boolean; firstVisit: boolean; now: Date; txId: string; at: Date | null };

export async function POST(req: Request) {
  const s = await currentScanner();
  if (!s) return NextResponse.json({ ok: false, error: "سجّل الدخول أولا" }, { status: 401 });
  const b = await jsonBody(req);
  // only the two actions the scanner and kiosk send; anything else used to fall through to «add» (QA 2026-12-08 R8)
  if (b.action !== "add" && b.action !== "redeem") return NextResponse.json({ ok: false, error: "إجراء غير معروف" }, { status: 400 });
  // per-manager permissions: «إضافة» needs earn, «صرف» (incl. renewals) needs redeem; the owner has both
  const perms = scannerPerms(s);
  // the server-side kiosk session (round 17C) is a kiosk whatever the request says
  const device = s.kiosk || b.device === "kiosk" ? "kiosk" : "scanner";
  // the kiosk is a customer-facing tablet: one stamp / visit per scan, never «صرف», and the card always comes back masked
  const kiosk = device === "kiosk";
  const view = (c: ScanCard): ScanCard => (kiosk ? { ...maskCard(c), kiosk: true } : viewFor(perms)(c));
  if (kiosk && b.action === "redeem") return NextResponse.json({ ok: false, denied: "kiosk", error: KIOSK_NO_REDEEM }, { status: 403 });
  const need = b.action === "redeem" ? "redeem" : "earn";
  if (!perms.includes(need)) return NextResponse.json({ ok: false, denied: need, error: deniedMessage(need) }, { status: 403 });
  const requestId = cleanRequestId(b.requestId);
  if (requestId) {
    const again = await replay(s.merchant.id, requestId, view);
    if (again) return again;
  }
  const action = b.action === "redeem" ? "redeem" : "add";
  const comment = String(b.comment ?? "").trim().slice(0, 300);
  // SAR with 2 decimals, capped: "1e400" or a mistyped amount must never put Infinity / a 20-digit number into the stats
  const purchase = Math.round(Math.min(10_000_000, Math.max(0, Number(b.purchase) || 0)) * 100) / 100;
  const qty = kiosk ? 1 : Math.max(1, Math.min(99, Math.floor(Number(b.qty) || 1)));
  const staffName = staffNameOf(s);
  // offline queue: the operation's real time (ISO `at`) is kept as Transaction.createdAt when it lies within the last
  // 24 h and not in the future (1 minute of clock skew allowed); otherwise the server time is used. It never goes
  // before today's Riyadh midnight: the daily limits below count today's rows, so a row dated yesterday would be a
  // stamp outside every limit (a queued scan from 23:58 sent at 00:03 counts for today, like the limit check)
  const atMs = typeof b.at === "string" ? Date.parse(b.at) : NaN;
  const queuedAt = Number.isFinite(atMs) && atMs <= Date.now() + 60_000 && atMs >= Date.now() - 864e5 ? new Date(Math.max(Math.min(atMs, Date.now()), +riyadhDayStart())) : null;

  // read → compute → ONE guarded write (card + its Transaction row, CustomerCard.version), retried when another
  // operation changed the card in between: two cashiers (or kiosk + cashier) can never double-redeem or lose a stamp
  let r: Attempt;
  try {
    r = await withCardRetry<Attempt>(async () => {
      const cc = await findById(s.merchant.id, String(b.id ?? ""));
      if (!cc) return { done: NextResponse.json({ ok: false, error: "البطاقة غير موجودة" }, { status: 404 }) };
      const cfg = configFromRow(cc.card);
      // using a coupon is sent as «add» but hands out the reward: it needs «صرف المكافآت», as the permission's hint says
      // (review 2026-12-19, M4). The kiosk has «earn» only, so it cannot use coupons either
      if (cfg.type === "coupon" && !perms.includes("redeem")) return { done: NextResponse.json({ ok: false, denied: "redeem", error: deniedMessage("redeem") }, { status: 403 }) };
      // a card that is not active yet (test mode) accepts every action; its transactions are marked test and kept out of stats
      const test = isTestMode(cc.card.status);
      // a queued operation keeps its own time, but never slips under the card's latest row: dated earlier, neither it
      // nor that row could be undone («تراجع» needs the card's last row) (review 2026-12-19B, L25)
      const at = queuedAt
        ? clampQueuedAt(queuedAt, (await db.transaction.findFirst({ where: { customerCardId: cc.id }, orderBy: [{ createdAt: "desc" }], select: { createdAt: true } }))?.createdAt)
        : null;

      const block = blockFor(cc, cfg);
      if (block && !block.allow.includes(action)) return { done: fail(`${block.title} — ${block.hint}`) };

      const req2 = requirements(cfg);
      // the kiosk records only what its screen offers: one stamp / visit on a stamp, multipass or membership card with
      // nothing to type. The screen hid the rest, the server did not check (review 2026-12-19, L5)
      if (kiosk && (!KIOSK_CARD_TYPES.includes(cfg.type) || req2.purchaseRequired || req2.commentRequired))
        return { done: NextResponse.json({ ok: false, denied: "kiosk", error: KIOSK_UNSUPPORTED }, { status: 403 }) };
      if (action === "add" && req2.commentRequired && !comment) return { done: fail("التعليق مطلوب لهذه البطاقة", "comment") };
      if (action === "add" && req2.purchaseRequired && purchase <= 0) return { done: fail("أدخل مبلغ الشراء (مطلوب لهذه البطاقة)", "purchase") };
      // a spend from a balance (cashback, gift) needs its amount; the card screen asks for it, the server checks it too
      // (review 2026-12-21, MDE-5: a body without it used to deduct 1 SAR)
      if (action === "redeem" && (cfg.type === "cashback" || cfg.type === "gift") && purchase <= 0) return { done: fail(SPEND_AMOUNT_TEXT, "purchase") };
      // "one visit a day" uses the business day in Riyadh (not the server's local midnight) and limits the step that IS
      // the visit: an add, or the spend on a gift card (a top-up is not a visit; review 2026-12-21, SCN-1)
      if (isVisitStep(cfg.type, action) && cfg.settings.oncePerDay && sameRiyadhDay(cc.lastVisitAt, new Date()))
        return {
          done: fail(
            cfg.type === "gift"
              ? "تم تسجيل زيارة لهذه البطاقة اليوم (زيارة واحدة في اليوم) — يمكن الخصم من الرصيد مجددًا بعد منتصف الليل بتوقيت الرياض، والشحن متاح الآن"
              : "تم تسجيل زيارة لهذه البطاقة اليوم (زيارة واحدة في اليوم) — يمكن الإضافة مجددًا بعد منتصف الليل بتوقيت الرياض",
          ),
        };

      // daily limits count from midnight Asia/Riyadh
      // reversed («تراجع») operations and referral payouts (not the cashier's doing) do not use up the daily limit —
      // the same count the card screen shows (stampsToday / dailyBlock), so a tap is never refused on a card that
      // shows no limit reached
      const todayCount =
        cfg.type === "stamp"
          ? await stampsToday(cc.id)
          : await db.transaction.count({
              where: { customerCardId: cc.id, createdAt: { gte: riyadhDayStart() }, note: { notIn: REFERRAL_NOTES }, ...NOT_UNDONE, kind: { in: ["points", "cashback", "spend", "visit", "stamp"] } },
            });

      // Extra fields (comment, todayCount…) are optional inputs the card model may enforce.
      const input: ScanInput & { comment?: string; device?: string } = {
        action,
        qty,
        purchase,
        rewardIndex: Number(b.rewardIndex) || 0,
        // once-per-day was checked above against the Riyadh day; the model only re-checks repeated steps of this operation
        lastVisitAt: null,
        todayCount,
        comment,
        device,
      };

      // Stamp cards: redeem N rewards, or (visit earn mode) add N visits — apply the single-step rule N times.
      const visitMode = cfg.type === "stamp" && cfg.settings.earnMode === "visit";
      const times = cfg.type === "stamp" && (action === "redeem" || visitMode) ? qty : 1;
      let st: CardState & Record<string, unknown> = { ...cc };
      let update: Record<string, unknown> = {};
      let kind = "";
      let amount = 0;
      let message = "";
      let countsAsVisit = false;
      // stamp life: start from the still-valid stamps (first step only; later steps continue from the result)
      const life0 = await loadStampLife(cc, cfg);
      if (life0) input.activeStamps = life0.active;
      for (let i = 0; i < times; i++) {
        const step = applyScan(cfg, st, input);
        delete input.activeStamps;
        if (!step.ok) return { done: fail(i ? `${step.error} — لم يُنفَّذ أي جزء من العملية، قلّل العدد إلى ${i}` : step.error) };
        update = { ...update, ...step.update };
        st = { ...st, ...step.update };
        kind = step.kind;
        amount += step.amount;
        message = step.message;
        countsAsVisit ||= step.countsAsVisit;
        if (step.kind === "stamp") input.todayCount = (input.todayCount ?? 0) + step.amount;
        if (step.countsAsVisit) input.lastVisitAt = new Date();
      }
      // the purchase belongs to the whole operation, not to each repeated step
      if (times > 1 && action === "add" && "totalSpend" in update) update.totalSpend = Math.round((cc.totalSpend + purchase) * 100) / 100;
      if (times > 1 && action === "redeem") message = `تم استبدال ${arCount(times, ["مكافأة واحدة", "مكافأتين", "مكافآت", "مكافأة"])}: ${cfg.settings.rewardName}`;
      else if (times > 1 && earnedRewardsMsg(cc.rewardsAvailable, st.rewardsAvailable as number)) message = `${addedVisits(times, amount)} — ${cfg.info.msgReward}`;
      else if (times > 1) message = addedVisits(times, amount);
      // never a negative or non-finite balance, whatever the card model computed
      for (const k of ["stamps", "points", "balance", "visits", "rewardsAvailable", "rewardsRedeemed", "totalSpend"])
        if (k in update && !(Number.isFinite(update[k]) && (update[k] as number) >= 0)) return { done: fail("لا يكفي الرصيد لهذه العملية") };

      const now = new Date();
      const earnedReward =
        (typeof update.rewardsAvailable === "number" && update.rewardsAvailable > cc.rewardsAvailable && action === "add") ||
        (cfg.info.autoRedeem && typeof update.rewardsRedeemed === "number" && update.rewardsRedeemed > cc.rewardsRedeemed && action === "add");
      if (earnedReward) update.lastRewardAt = now;
      if (kind === "redeem") update.lastRedeemAt = now;

      const noRevenue = ["topup", "adjust"].includes(kind) || (kind === "redeem" && cfg.type === "cashback");
      // visits 0 → 1 happens once: the guarded write lets only one operation commit against visits === 0
      // a renewed multipass resets `visits` to 0, so a card that was ever visited (lastVisitAt set) is not new again: it
      // inflated new-customer stats and re-ran the first-visit referral check (review 2026-12-12)
      const firstVisit = countsAsVisit && cc.visits === 0 && !cc.lastVisitAt;
      const after = { ...cc, ...update } as typeof cc;
      // undo snapshot: «تراجع» restores exactly these previous values (CustomerCard.extra._undo, replaced by the next operation)
      const txId = `tx${randomUUID().replace(/-/g, "").slice(0, 23)}`;
      const extra = JSON.stringify({ ...parseExtra(cc.extra), _undo: { tx: txId, prev: undoSnapshot(cc as unknown as Record<string, unknown>, update) } });
      const ok = await writeCardGuarded(cc, { ...(update as Prisma.CustomerCardUpdateManyMutationInput), extra }, [
        {
          id: txId,
          merchantId: s.merchant.id,
          customerCardId: cc.id,
          managerId: s.manager?.id ?? null,
          staffName,
          kind,
          amount,
          purchase: noRevenue ? 0 : kind === "redeem" && cfg.type === "gift" ? amount : purchase,
          isNew: firstVisit,
          note: comment,
          device,
          balance: balanceOf(cfg.type, after),
          test,
          requestId,
          ...(at ? { createdAt: at } : {}),
        },
      ], undefined, { card: { status: cc.card.status } });
      if (!ok) return CONFLICT;
      return { cc, cfg, kind, amount, message, earnedReward: !!earnedReward, firstVisit, now, txId, at };
    }, String(b.id ?? ""));
  } catch (e) {
    // the same requestId raced in twice (double tap): the whole write rolled back, answer with the first result
    if (requestId && isUniqueViolation(e)) {
      const again = await replay(s.merchant.id, requestId, view);
      if (again) return again;
      // the key belongs to another business's operation: nothing was written here, a new tap gets a new key
      return NextResponse.json({ ok: false, error: "تعذّر تسجيل العملية. أعد المحاولة." }, { status: 409 });
    }
    if (e instanceof CardBusyError) return NextResponse.json({ ok: false, busy: true, error: CARD_BUSY }, { status: 409 });
    throw e;
  }
  if ("done" in r) return r.done;
  const { cc, cfg, kind, amount, earnedReward, now, txId, at } = r;
  let { message } = r;

  // referral bonus on the referred customer's first visit (trigger "first_visit"), after the visit committed
  let referralPaid = 0;
  let final = (await findById(s.merchant.id, cc.id)) ?? cc;
  if (r.firstVisit && final.referredById) {
    referralPaid = await payReferralOnFirstVisit({ merchantId: s.merchant.id, managerId: s.manager?.id ?? null, staffName, device, cc: final });
    if (referralPaid) final = (await findById(s.merchant.id, cc.id)) ?? final;
  }
  if (referralPaid) message += ` · مكافأة إحالة: ${arCount(referralPaid, cfg.type === "reward" ? ["نقطة واحدة", "نقطتان", "نقاط", "نقطة"] : ["ختم واحد", "ختمان", "أختام", "ختمًا"])}`;
  const card = view(describe(final, await loadStampLife(final, cfg), await dailyBlock(final, cfg)));
  const change = changeText(cfg, kind, amount, message);
  // one wallet sync per scan (incl. a referral bonus on the same card), after the commit
  syncWallets(cc.id, { reason: `scan:${kind}` });
  return NextResponse.json({ ok: true, message, change, earnedReward, test: isTestMode(cc.card.status), card, txId, kind, amount, at: (at ?? now).toISOString() });
}
