import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { getPlan } from "@/config/plans";
import { dOnly, merchantStatus, num, one, paging } from "@/components/admin/fmt";
import { AdminPager, Notice } from "@/components/admin/Pager";

export const metadata: Metadata = { title: "التجار" };

const STATUSES = [
  ["", "الكل"],
  ["trial", "في التجربة"],
  ["ended", "انتهت التجربة أو الاشتراك"],
  ["paying", "مشتركون"],
  ["suspended", "موقوفون"],
] as const;

export default async function Merchants({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const status = one(sp.status);
  const { page, size, skip } = paging(sp);
  const now = new Date();
  const and: Prisma.MerchantWhereInput[] = [];
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { email: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
        { companyName: { contains: q, mode: "insensitive" } },
        { id: q },
        ...(digits.length >= 4 ? [{ phone: { contains: digits.replace(/^0+/, "") } }] : []),
      ],
    });
  }
  if (status === "trial") and.push({ trial: true, trialEndsAt: { gt: now }, suspendedAt: null });
  // ended = trial or subscription over (in its grace days or stopped); paying = subscription still running
  if (status === "ended") and.push({ suspendedAt: null, OR: [{ trial: true, OR: [{ trialEndsAt: null }, { trialEndsAt: { lte: now } }] }, { trial: false, paidUntil: { lte: now } }] });
  if (status === "paying") and.push({ trial: false, suspendedAt: null, OR: [{ paidUntil: null }, { paidUntil: { gt: now } }] });
  if (status === "suspended") and.push({ suspendedAt: { not: null } });
  const where: Prisma.MerchantWhereInput = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([
    db.merchant.count({ where }),
    db.merchant.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: size,
      select: {
        id: true,
        name: true,
        companyName: true,
        email: true,
        phone: true,
        plan: true,
        trial: true,
        trialEndsAt: true,
        paidUntil: true,
        suspendedAt: true,
        createdAt: true,
        _count: { select: { cards: true, customers: true } },
      },
    }),
  ]);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) }).toString();

  return (
    <>
      <h1 className="h1">التجار</h1>
      <p className="sub">ابحث بالبريد أو الاسم أو اسم النشاط أو الجوال، ثم افتح التاجر لتغيير الباقة أو التجربة أو إيقاف الحساب.</p>
      <div className="mt-4"><Notice done={one(sp.done)} /></div>
      <form className="mb-3 flex flex-wrap items-end gap-2" role="search">
        <div className="min-w-60 flex-1">
          <label htmlFor="mq" className="lb">بحث</label>
          <input id="mq" name="q" defaultValue={q} className="inp" placeholder="name@example.com أو اسم النشاط" />
        </div>
        <div>
          <label htmlFor="ms" className="lb">الحالة</label>
          <select id="ms" name="status" defaultValue={status} className="inp">
            {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <button className="btn">بحث</button>
      </form>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr><th>النشاط</th><th>البريد / الجوال</th><th>الباقة</th><th>الحالة</th><th>البطاقات</th><th>العملاء</th><th>التسجيل</th></tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const st = merchantStatus(m);
              return (
                <tr key={m.id}>
                  <td>
                    <Link href={`/admin/merchants/${m.id}`} className="font-semibold text-navy hover:underline">{m.companyName || "—"}</Link>
                    <div className="text-[11.5px] text-mut">{m.name}</div>
                  </td>
                  <td>
                    <div className="en text-[12.5px]">{m.email}</div>
                    {m.phone && <div className="en text-[11.5px] text-mut">{m.phone}</div>}
                  </td>
                  <td>{getPlan(m.plan).name}</td>
                  <td><span className={`bd ${st.tone}`}>{st.label}</span></td>
                  <td className="en">{num(m._count.cards)}</td>
                  <td className="en">{num(m._count.customers)}</td>
                  <td className="en text-xs text-mut">{dOnly(m.createdAt)}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="py-8 text-center text-mut">لا نتائج</td></tr>}
          </tbody>
        </table>
      </div>
      <AdminPager base="/admin/merchants" qs={qs} page={page} size={size} total={total} />
    </>
  );
}
