import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { dt, one, paging } from "@/components/admin/fmt";
import { AdminPager } from "@/components/admin/Pager";

export const metadata: Metadata = { title: "سجل الإرسال" };

const CHANNELS = [
  ["msg", "بريد + SMS"],
  ["email", "البريد"],
  ["sms", "SMS"],
  ["push", "الإشعارات"],
  ["http", "Webhook"],
  ["meta", "Meta"],
  ["all", "الكل"],
] as const;
const STATUS: Record<string, [string, string]> = {
  logged: ["مسجَّل فقط", "bd-gr"],
  sent: ["أُرسل", "bd-ok"],
  failed: ["فشل", "bd-red"],
  no_subscription: ["بلا اشتراك", "bd-am"],
  scheduled: ["مجدول", "bd-am"],
};

export default async function Sends({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const ch = one(sp.ch) || "msg";
  const q = one(sp.q).slice(0, 100);
  const mid = one(sp.m).slice(0, 40);
  const { page, size, skip } = paging(sp, 50);
  const where: Prisma.OutboxLogWhereInput = {
    ...(ch === "msg" ? { channel: { in: ["email", "sms"] } } : ch !== "all" ? { channel: ch } : {}),
    ...(mid ? { merchantId: mid } : {}),
    ...(q ? { OR: [{ to: { contains: q, mode: "insensitive" } }, { subject: { contains: q, mode: "insensitive" } }, { source: { contains: q } }] } : {}),
  };
  const [total, rows, merchant] = await Promise.all([
    db.outboxLog.count({ where }),
    db.outboxLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: size, include: { merchant: { select: { id: true, companyName: true, name: true } } } }),
    mid ? db.merchant.findUnique({ where: { id: mid }, select: { companyName: true, name: true } }) : null,
  ]);
  const qs = new URLSearchParams({ ch, ...(q ? { q } : {}), ...(mid ? { m: mid } : {}) }).toString();

  return (
    <>
      <h1 className="h1">سجل الإرسال</h1>
      <p className="sub">كل ما حاولت المنصة إرساله لكل التجار. البريد وSMS وMeta وWebhook تُسجَّل هنا فقط ولا تصل لأحد حتى يُربط مزوّد إرسال؛ الإشعارات (Web Push) تُرسل فعلًا.</p>
      {merchant && (
        <p className="mt-3 text-sm">
          تاجر واحد: <Link href={`/admin/merchants/${mid}`} className="font-semibold text-navy underline">{merchant.companyName || merchant.name}</Link> ·{" "}
          <Link href={`/admin/sends?ch=${ch}`} className="text-sea underline">كل التجار</Link>
        </p>
      )}
      <div className="mb-3 mt-4 flex flex-wrap gap-2">
        {CHANNELS.map(([v, l]) => (
          <Link key={v} href={`/admin/sends?${new URLSearchParams({ ch: v, ...(mid ? { m: mid } : {}) })}`} className={`chip ${ch === v ? "chip-on" : ""}`}>{l}</Link>
        ))}
      </div>
      <form className="mb-3 flex gap-2" role="search">
        <input type="hidden" name="ch" value={ch} />
        {mid && <input type="hidden" name="m" value={mid} />}
        <input name="q" defaultValue={q} placeholder="بحث في المستلم أو العنوان أو المصدر" aria-label="بحث" className="inp" />
        <button className="btn">بحث</button>
      </form>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>الوقت</th><th>التاجر</th><th>القناة</th><th>إلى</th><th>المحتوى</th><th>الحالة</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const [sl, st] = STATUS[r.status] ?? [r.status, "bd-gr"];
              return (
                <tr key={r.id} className="align-top">
                  <td className="en text-xs text-mut">{dt(r.createdAt)}</td>
                  <td><Link href={`/admin/merchants/${r.merchant.id}`} className="text-[12.5px] text-navy hover:underline">{r.merchant.companyName || r.merchant.name}</Link></td>
                  <td className="en text-xs">{r.channel}</td>
                  <td className="en max-w-44 truncate text-xs" title={r.to}>{r.to || "—"}</td>
                  <td className="max-w-96 !whitespace-normal text-xs">
                    <details>
                      <summary className="cursor-pointer">{r.subject || r.body.slice(0, 70) || "—"}</summary>
                      <p className="mt-1 whitespace-pre-wrap text-mut">{r.body}</p>
                      {r.source && <p className="en mt-1 text-[11px] text-mut">source: {r.source}</p>}
                    </details>
                  </td>
                  <td><span className={`bd ${st}`}>{sl}</span></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="py-8 text-center text-mut">لا شيء</td></tr>}
          </tbody>
        </table>
      </div>
      <AdminPager base="/admin/sends" qs={qs} page={page} size={size} total={total} />
    </>
  );
}
