import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { dOnly, dt, num, one, paging } from "@/components/admin/fmt";
import { AdminPager } from "@/components/admin/Pager";

export const metadata: Metadata = { title: "كل العملاء" };

export default async function Customers({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const mid = one(sp.m).slice(0, 40);
  const { page, size, skip } = paging(sp, 50);
  const digits = q.replace(/\D/g, "").replace(/^0+/, "");
  const where: Prisma.CustomerWhereInput = {
    ...(mid ? { merchantId: mid } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
            { cards: { some: { code: q } } },
          ],
        }
      : {}),
  };
  const [total, rows, merchant] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: size,
      include: {
        merchant: { select: { id: true, companyName: true, name: true } },
        cards: { select: { id: true, code: true, stamps: true, points: true, balance: true, visits: true, status: true, installedVia: true, lastVisitAt: true, card: { select: { name: true, type: true } } } },
      },
    }),
    mid ? db.merchant.findUnique({ where: { id: mid }, select: { companyName: true, name: true } }) : null,
  ]);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(mid ? { m: mid } : {}) }).toString();

  return (
    <>
      <h1 className="h1">كل العملاء</h1>
      <p className="sub">عملاء كل التجار. ابحث بالاسم أو الجوال أو البريد أو رقم البطاقة، وافتح «البطاقات» لرؤية الرصيد والزيارات.</p>
      {merchant && (
        <p className="mt-3 text-sm">
          تاجر واحد: <Link href={`/admin/merchants/${mid}`} className="font-semibold text-navy underline">{merchant.companyName || merchant.name}</Link> ·{" "}
          <Link href="/admin/customers" className="text-sea underline">كل التجار</Link>
        </p>
      )}
      <form className="mb-3 mt-4 flex gap-2" role="search">
        {mid && <input type="hidden" name="m" value={mid} />}
        <input name="q" defaultValue={q} placeholder="الاسم أو 05xxxxxxxx أو البريد أو 123456-789-012" aria-label="بحث" className="inp" />
        <button className="btn">بحث</button>
      </form>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>العميل</th><th>الجوال / البريد</th><th>التاجر</th><th>البطاقات</th><th>التسويق</th><th>الانضمام</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="font-semibold">{c.name}</td>
                <td>
                  <a href={`tel:${c.phone}`} className="en text-[12.5px] text-sea underline">{c.phone}</a>
                  {c.email && <div className="en text-[11.5px] text-mut">{c.email}</div>}
                </td>
                <td><Link href={`/admin/merchants/${c.merchant.id}`} className="text-[12.5px] text-navy hover:underline">{c.merchant.companyName || c.merchant.name}</Link></td>
                <td className="!whitespace-normal text-xs">
                  <details>
                    <summary className="cursor-pointer">{num(c.cards.length)} بطاقة</summary>
                    <ul className="mt-1 grid gap-1">
                      {c.cards.map((cc) => (
                        <li key={cc.id} className="rounded border border-line p-1.5">
                          <div className="font-semibold">{cc.card.name} <span className="en text-mut">({cc.card.type})</span>{cc.status === "removed" && <span className="bd bd-gr ms-1">محذوفة</span>}</div>
                          <div className="en text-mut">{cc.code}</div>
                          <div className="text-mut">
                            أختام <bdi className="en">{cc.stamps}</bdi> · نقاط <bdi className="en">{cc.points}</bdi> · رصيد <bdi className="en">{cc.balance}</bdi> · زيارات <bdi className="en">{cc.visits}</bdi>
                            {cc.installedVia && <> · <bdi className="en">{cc.installedVia}</bdi></>}
                          </div>
                          <div className="text-mut">آخر زيارة <bdi className="en">{dt(cc.lastVisitAt)}</bdi></div>
                        </li>
                      ))}
                    </ul>
                  </details>
                </td>
                <td>{c.marketing ? <span className="bd bd-ok">موافق</span> : <span className="bd bd-gr">لا</span>}</td>
                <td className="en text-xs text-mut">{dOnly(c.createdAt)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="py-8 text-center text-mut">لا نتائج</td></tr>}
          </tbody>
        </table>
      </div>
      <AdminPager base="/admin/customers" qs={qs} page={page} size={size} total={total} />
    </>
  );
}
