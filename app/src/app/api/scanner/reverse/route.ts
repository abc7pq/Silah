import { NextResponse } from "next/server";
import { syncWallets } from "@/lib/wallet/sync";
import { currentScanner } from "@/lib/auth";
import { db } from "@/lib/db";
import { configFromRow } from "@/lib/cardModel";
import { jsonBody } from "@/lib/http";
import { loadStampLife } from "@/components/customer/server";
import {
  balanceOf,
  CARD_BUSY,
  CardBusyError,
  cleanDeviceId,
  CONFLICT,
  dailyBlock,
  describe,
  findById,
  isUniqueViolation,
  opLabel,
  parseExtra,
  scannerPerms,
  staffNameOf,
  UNDO_GRACE_MS,
  UNDO_MARK,
  UNDO_WINDOW_MS,
  undoData,
  viewFor,
  withCardRetry,
  writeCardGuarded,
} from "@/lib/scanner";
import { deniedMessage } from "@/lib/permissions";

const fail = (error: string, status = 422) => NextResponse.json({ ok: false, error }, { status });
const REFERRAL_PAID = "دُفعت على هذه الزيارة مكافأة إحالة، لذلك لا يمكن التراجع عنها. عدّل الرصيد يدويًا من ملف العميل في لوحة التحكم إن لزم.";
const LATER = "لا يمكن التراجع: تمت عملية أخرى على هذه البطاقة بعدها. عدّل الرصيد من ملف العميل في لوحة التحكم إن لزم.";

/**
 * «تراجع» from «آخر العمليات»: reverses one scanner operation of THIS device within 2 minutes. History is never deleted:
 * the original row stays (its device gets the ":undone" mark) and a reverse row is written (kind "adjust",
 * requestId "rv_<id>" so a double tap reverses once). The card gets back exactly the values it had before
 * (CustomerCard.extra._undo snapshot). Stats and counters skip both rows (NOT_UNDONE), so the net effect is zero.
 * body { txId, deviceId }
 */
export async function POST(req: Request) {
  const s = await currentScanner();
  if (!s) return fail("سجّل الدخول أولا", 401);
  const b = await jsonBody(req);
  const deviceId = cleanDeviceId(b.deviceId);
  const tx = typeof b.txId === "string" ? await db.transaction.findUnique({ where: { id: b.txId } }) : null;
  if (!tx || !deviceId || tx.merchantId !== s.merchant.id || !tx.requestId?.startsWith(`${deviceId}_`))
    return fail("لم نجد هذه العملية على هذا الجهاز", 404);
  const cc0 = await findById(s.merchant.id, tx.customerCardId);
  if (!cc0) return fail("البطاقة غير موجودة", 404);
  const cfg = configFromRow(cc0.card);
  const perms = scannerPerms(s);
  // the kiosk is a customer-facing tablet: no undo there, as its permissions promise (review 2026-12-19, L6)
  if (s.kiosk) return NextResponse.json({ ok: false, denied: "kiosk", error: "التراجع غير متاح في الكشك. اطلب من الموظف." }, { status: 403 });
  const view = async (c: NonNullable<typeof cc0>) => viewFor(perms)(describe(c, await loadStampLife(c, cfg), await dailyBlock(c, cfg)));
  // undo needs the permission of the original action: a redeem / renewal needs «صرف المكافآت», everything else «إضافة»
  const need = tx.kind === "redeem" || tx.kind === "adjust" ? "redeem" : "earn";
  if (!perms.includes(need)) return NextResponse.json({ ok: false, denied: need, error: deniedMessage(need) }, { status: 403 });

  if (tx.device.includes(UNDO_MARK)) return NextResponse.json({ ok: true, already: true, message: "تم التراجع عن هذه العملية مسبقًا", card: await view(cc0) });
  if ((tx.managerId ?? null) !== (s.manager?.id ?? null)) return fail("لا يمكن التراجع عن عملية سجّلها موظف آخر");
  if (Date.now() > tx.createdAt.getTime() + UNDO_WINDOW_MS + UNDO_GRACE_MS)
    return fail("انتهت مهلة التراجع (دقيقتان). عدّل الرصيد من ملف العميل في لوحة التحكم إن لزم.");

  // a first visit that paid the referral rewards (the newcomer's and the referrer's, requestIds referral:new / referral:by
  // <newcomer card>) is not undone: undoing only the visit left both rewards in place, a free reward for the referrer
  // (review 2026-12-19, L7; owner: refuse, the balance can be adjusted by hand)
  if (await db.transaction.count({ where: { requestId: { in: [`referral:new:${tx.customerCardId}`, `referral:by:${tx.customerCardId}`] }, createdAt: { gte: tx.createdAt } } }))
    return fail(REFERRAL_PAID, 409);

  const label = opLabel(cfg.type, tx.kind, tx.amount);
  // ONE guarded write (CustomerCard.version): the restore, the reverse row and the "undone" mark commit together, and
  // only if nothing else changed the card since it was read; otherwise re-read (then "another operation came after")
  let outcome: { ok: true; after: NonNullable<typeof cc0> } | { ok: false; res: NextResponse };
  try {
    outcome = await withCardRetry(async () => {
      const cc = await findById(s.merchant.id, tx.customerCardId);
      if (!cc) return { ok: false as const, res: fail("البطاقة غير موجودة", 404) };
      const last = await db.transaction.findFirst({ where: { customerCardId: cc.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
      const data = undoData(cc.extra, tx.id);
      if (last?.id !== tx.id || !data) return { ok: false as const, res: fail(LATER) };
      const after = { ...cc, ...data } as typeof cc;
      const extra = parseExtra(cc.extra);
      delete extra._undo;
      const ok = await writeCardGuarded(
        cc,
        { ...data, extra: JSON.stringify(extra) },
        [
          {
            merchantId: s.merchant.id,
            customerCardId: cc.id,
            managerId: s.manager?.id ?? null,
            staffName: staffNameOf(s),
            kind: "adjust",
            // the reverse amount for counters (negative stamps / points / SAR); 0 for redeem / renew (restored via the snapshot)
            amount: ["stamp", "points", "cashback", "topup"].includes(tx.kind) ? -tx.amount : 0,
            purchase: 0,
            note: `تراجع من الماسح عن: ${label}`,
            device: `${tx.device || "scanner"}${UNDO_MARK}`,
            balance: balanceOf(cfg.type, after),
            test: tx.test,
            requestId: `rv_${tx.id}`,
          },
        ],
        (t) => t.transaction.update({ where: { id: tx.id }, data: { device: `${tx.device || "scanner"}${UNDO_MARK}ne` } }),
        // the card status the undo was computed for must still hold at the write (review 2026-12-21, DI-5)
        { card: { status: cc.card.status } },
      );
      return ok ? { ok: true as const, after } : CONFLICT;
    }, cc0.id);
  } catch (e) {
    if (isUniqueViolation(e)) {
      const fresh = await findById(s.merchant.id, cc0.id);
      return NextResponse.json({ ok: true, already: true, message: "تم التراجع عن هذه العملية مسبقًا", card: fresh ? await view(fresh) : null });
    }
    if (e instanceof CardBusyError) return NextResponse.json({ ok: false, busy: true, error: CARD_BUSY }, { status: 409 });
    throw e;
  }
  if (!outcome.ok) return outcome.res;
  const { after } = outcome;
  const cc = cc0;
  syncWallets(cc.id, { reason: "undo" });
  const fresh = (await findById(s.merchant.id, cc.id)) ?? after;
  const card = await view(fresh);
  return NextResponse.json({
    ok: true,
    message: `تم التراجع عن «${label}» — ${card.customer}: ${card.headline.label} ${card.headline.value}`,
    card,
  });
}
