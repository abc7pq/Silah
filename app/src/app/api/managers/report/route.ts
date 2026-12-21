import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { NOT_UNDONE, REFERRAL_NOTES, UNDO_MARK } from "@/lib/scanner";

/**
 * Staff report (Managers › «تنزيل التقرير»): one CSV row per person who works the scanner.
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD (both optional, inclusive, Riyadh calendar days).
 *
 * What counts as an operation: a real scanner / kiosk operation, i.e. not test mode, not undone («تراجع»: the original
 * row and its reverse row), not a card issue, not a manual adjustment, not a referral bonus, not a customer / API event.
 * Rows: the owner («المالك», managerId null and no staff name), every current manager (also with 0 operations), and
 * deleted managers that still have operations in the range (kept by the Transaction.staffName snapshot).
 */
const RIYADH_OFFSET_MS = 3 * 3600_000;
/** the undone ORIGINAL row gets "<device>:undone" (api/scanner/reverse); its reverse row is "<device>:undo" + kind adjust */
const UNDONE_SUFFIX = `${UNDO_MARK}ne`;

/** "2026-12-06" → the instant that day starts in Riyadh (+ `plusDays`); null when not a real date. */
function riyadhDay(v: string, plusDays = 0): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return new Date(Date.UTC(y, mo - 1, d + plusDays) - RIYADH_OFFSET_MS);
}

const bad = (text: string) => new Response(text, { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(req: Request) {
  const m = await currentMerchant();
  if (!m) return new Response("unauthorized", { status: 401 });
  const sp = new URL(req.url).searchParams;
  const fromS = (sp.get("from") ?? "").trim();
  const toS = (sp.get("to") ?? "").trim();
  const from = fromS ? riyadhDay(fromS) : null;
  const to = toS ? riyadhDay(toS, 1) : null; // exclusive: the start of the day after «to»
  if ((fromS && !from) || (toS && !to)) return bad("تاريخ غير صحيح. استخدم الصيغة YYYY-MM-DD.");
  if (from && to && from >= to) return bad("تاريخ البداية بعد تاريخ النهاية.");

  const createdAt = from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } : undefined;
  const where: Prisma.TransactionWhereInput = {
    merchantId: m.id,
    test: false,
    // membership / multipass renewals are «adjust» rows from a scanner device: staff did them (review 2026-12-19B, L24);
    // dashboard adjustments (device "dashboard") and referral payouts are not staff operations
    kind: { not: "issue" },
    device: { notIn: ["customer", "api", "dashboard"] },
    ...(createdAt ? { createdAt } : {}),
    AND: [NOT_UNDONE, { note: { notIn: REFERRAL_NOTES } }],
  };
  // undone operations are reported in their own column (oversight), never in «العمليات»
  const undoneWhere: Prisma.TransactionWhereInput = {
    merchantId: m.id,
    test: false,
    kind: { not: "issue" },
    device: { endsWith: UNDONE_SUFFIX },
    ...(createdAt ? { createdAt } : {}),
  };
  const by = ["managerId", "staffName"] as const;
  const [managers, ops, redeems, undone] = await Promise.all([
    db.manager.findMany({ where: { merchantId: m.id }, include: { location: true }, orderBy: { createdAt: "asc" } }),
    db.transaction.groupBy({ by: [...by], where, _count: { _all: true }, _sum: { purchase: true } }),
    db.transaction.groupBy({ by: [...by], where: { ...where, kind: "redeem" }, _count: { _all: true } }),
    db.transaction.groupBy({ by: [...by], where: undoneWhere, _count: { _all: true } }),
  ]);

  // one bucket per person: a current manager by id (whatever name the rows carry), the owner, a deleted manager by name
  type Agg = { ops: number; redeems: number; sales: number; undone: number };
  const buckets = new Map<string, Agg>();
  const keyOf = (g: { managerId: string | null; staffName: string }) => (g.managerId ? `m:${g.managerId}` : g.staffName ? `d:${g.staffName}` : "owner");
  const bucket = (k: string) => {
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = { ops: 0, redeems: 0, sales: 0, undone: 0 }));
    return b;
  };
  for (const g of ops) {
    const b = bucket(keyOf(g));
    b.ops += g._count._all;
    b.sales += g._sum.purchase ?? 0;
  }
  for (const g of redeems) bucket(keyOf(g)).redeems += g._count._all;
  for (const g of undone) bucket(keyOf(g)).undone += g._count._all;
  const empty: Agg = { ops: 0, redeems: 0, sales: 0, undone: 0 };

  // spreadsheet formula guard (same rule as the customers export): a cell starting with = @ or a non-numeric + / - gets a leading apostrophe
  const safe = (v: string) => (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^[+-]?\d+(\.\d+)?$/.test(v)) ? `'${v}` : v);
  // phones as spreadsheet text (`="+966…"`), like the customers export (review 2026-12-21, MDE-7)
  const phoneCell = (p: string | null | undefined) => (p ? `="${p}"` : "");
  const PHONE_FORMULA = /^="\+?\d[\d ]*"$/;
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return `"${(PHONE_FORMULA.test(s) ? s : safe(s)).replace(/"/g, '""')}"`;
  };
  const d = (x: Date) => {
    const r = new Date(x.getTime() + RIYADH_OFFSET_MS);
    return `${String(r.getUTCDate()).padStart(2, "0")}/${String(r.getUTCMonth() + 1).padStart(2, "0")}/${r.getUTCFullYear()}`;
  };
  const money = (n: number) => Math.round(n * 100) / 100;
  const head = ["الموظف", "البريد", "الجوال", "الموقع", "الحالة", "تاريخ الإنشاء", "العمليات", "المكافآت المصروفة", "المبيعات المسجلة (ر.س)", "عمليات تم التراجع عنها"];
  const row = (cells: unknown[], a: Agg) => [...cells, a.ops, a.redeems, money(a.sales), a.undone].map(esc).join(",");

  const lines: string[] = [];
  lines.push(row([`${m.name || "صاحب الحساب"} (المالك)`, m.email, phoneCell(m.phone), "", "المالك", d(m.createdAt)], buckets.get("owner") ?? empty));
  for (const r of managers)
    lines.push(row([r.name, r.email, phoneCell(r.phone), r.location?.name ?? "", r.active ? "نشط" : "موقوف", d(r.createdAt)], buckets.get(`m:${r.id}`) ?? empty));
  // rows whose manager is gone: managerId was set to null by the delete, the name snapshot remains
  const known = new Set(managers.map((r) => `m:${r.id}`));
  for (const [k, a] of buckets) {
    if (k.startsWith("d:")) lines.push(row([k.slice(2), "", "", "", "محذوف", ""], a));
    // a manager id that no longer exists (deleted between the queries): keep its numbers under «محذوف»
    else if (k.startsWith("m:") && !known.has(k)) lines.push(row(["موظف محذوف", "", "", "", "محذوف", ""], a));
  }

  const file = `silah-staff-report${fromS ? `-${fromS}` : ""}${toS ? `-to-${toS}` : ""}.csv`;
  return new Response("﻿" + [head.map(esc).join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}"`, "cache-control": "no-store" },
  });
}
