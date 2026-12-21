import { NextResponse } from "next/server";
import { currentScanner } from "@/lib/auth";
import { db } from "@/lib/db";
import { configFromRow } from "@/lib/cardModel";
import { jsonBody } from "@/lib/http";
import { cleanDeviceId, firstName, opLabel, parseExtra, scannerPerms, UNDO_GRACE_MS, UNDO_MARK, UNDO_WINDOW_MS, type UndoInfo } from "@/lib/scanner";

/**
 * «آخر العمليات»: the last 10 operations made from THIS device (requestId prefix = the device id kept in localStorage),
 * within the signed-in merchant. Each says whether it can still be undone (2 minutes, same staff member, nothing done
 * on that card since) and until when.
 */
export async function POST(req: Request) {
  const s = await currentScanner();
  if (!s) return NextResponse.json({ ok: false, error: "سجّل الدخول أولا", items: [] }, { status: 401 });
  const b = await jsonBody(req);
  const deviceId = cleanDeviceId(b.deviceId);
  // the scanner UI also learns the signed-in user's permissions here (hides «صرف», counters… it may not use)
  const perms = scannerPerms(s);
  // a kiosk has no history or undo, and earlier walk-up customers' names never reach the customer-facing tablet
  // (review 2026-12-21C, AUTHZ-4)
  if (!deviceId || s.kiosk) return NextResponse.json({ ok: true, items: [], perms, now: new Date().toISOString() });
  const now = Date.now();
  const txs = await db.transaction.findMany({
    where: { merchantId: s.merchant.id, requestId: { startsWith: `${deviceId}_` } },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { customerCard: { select: { id: true, extra: true, customer: { select: { name: true } }, card: true } } },
  });
  const me = s.manager?.id ?? null;
  const seeNames = perms.includes("customers");
  const items = await Promise.all(
    txs.map(async (t) => {
      const cfg = configFromRow(t.customerCard.card);
      const undone = t.device.includes(UNDO_MARK);
      const until = t.createdAt.getTime() + UNDO_WINDOW_MS;
      const need = t.kind === "redeem" || t.kind === "adjust" ? "redeem" : "earn";
      let canUndo = perms.includes(need) && !undone && now < until + UNDO_GRACE_MS && t.managerId === me && (parseExtra(t.customerCard.extra)._undo as UndoInfo | undefined)?.tx === t.id;
      if (canUndo) {
        const last = await db.transaction.findFirst({ where: { customerCardId: t.customerCardId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
        canUndo = last?.id === t.id;
      }
      return {
        id: t.id,
        // without «رؤية بيانات العملاء»: first name only
        customer: seeNames ? t.customerCard.customer.name : firstName(t.customerCard.customer.name),
        cardName: t.customerCard.card.name,
        type: cfg.type,
        kind: t.kind,
        label: opLabel(cfg.type, t.kind, t.amount),
        at: t.createdAt.toISOString(),
        test: t.test,
        undone,
        undoUntil: canUndo ? new Date(until).toISOString() : null,
      };
    }),
  );
  return NextResponse.json({ ok: true, items, perms, now: new Date(now).toISOString() });
}
