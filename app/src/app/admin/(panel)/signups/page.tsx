import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { dOnly, dt, merchantStatus, num, one, paging } from "@/components/admin/fmt";
import { AdminPager } from "@/components/admin/Pager";

export const metadata: Metadata = { title: "التسجيلات والتجارب" };

const DAY = 864e5;
const FILTERS = [
  ["", "الكل"],
  ["trial", "في التجربة"],
  ["ending", "تنتهي خلال 3 أيام"],
  ["ended", "انتهت التجربة"],
  ["setup", "لم يكمل الإعداد"],
  ["nocard", "بلا بطاقة مفعّلة"],
] as const;

/** "YYYY-MM-DD" of a date in Riyadh (UTC+3). */
const riyadhDay = (d: Date) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);

export default async function Signups({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = one(sp.f);
  const { page, size, skip } = paging(sp);
  const now = new Date();
  const where: Prisma.MerchantWhereInput =
    f === "trial"
      ? { trial: true, trialEndsAt: { gt: now }, suspendedAt: null }
      : f === "ending"
        ? { trial: true, trialEndsAt: { gt: now, lte: new Date(now.getTime() + 3 * DAY) }, suspendedAt: null }
        : f === "ended"
          ? { trial: true, OR: [{ trialEndsAt: null }, { trialEndsAt: { lte: now } }], suspendedAt: null }
          : f === "setup"
            ? { onboarded: false }
            : f === "nocard"
              ? { cards: { none: { status: "active" } } }
              : {};
  const since = new Date(now.getTime() - 29 * DAY);
  const [total, rows, recent] = await Promise.all([
    db.merchant.count({ where }),
    db.merchant.findMany({
      where,
      orderBy: f === "ending" ? { trialEndsAt: "asc" } : { createdAt: "desc" },
      skip,
      take: size,
      select: {
        id: true,
        name: true,
        companyName: true,
        email: true,
        phone: true,
        trial: true,
        trialEndsAt: true,
        paidUntil: true,
        suspendedAt: true,
        onboarded: true,
        emailVerifiedAt: true,
        createdAt: true,
        _count: { select: { customers: true } },
        cards: { select: { status: true } },
      },
    }),
    db.merchant.findMany({ where: { createdAt: { gte: new Date(riyadhDay(since) + "T00:00:00+03:00") } }, select: { createdAt: true } }),
  ]);
  // sign-ups per Riyadh day, last 30 days
  const days: { day: string; n: number }[] = [];
  for (let i = 29; i >= 0; i--) days.push({ day: riyadhDay(new Date(now.getTime() - i * DAY)), n: 0 });
  for (const r of recent) {
    const d = days.find((x) => x.day === riyadhDay(r.createdAt));
    if (d) d.n++;
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  const qs = new URLSearchParams(f ? { f } : {}).toString();

  return (
    <>
      <h1 className="h1">التسجيلات والتجارب</h1>
      <p className="sub">التجربة المجانية تمنح كل المزايا. «تنتهي خلال 3 أيام» مرتبة بالأقرب انتهاءً: وقت مناسب للاتصال.</p>

      <section className="box mt-4">
        <div className="flex items-baseline justify-between">
          <h2 className="h2">التسجيلات اليومية (آخر 30 يومًا)</h2>
          <span className="en text-sm text-mut">{num(recent.length)}</span>
        </div>
        <div className="mt-3 flex h-24 items-end gap-[3px]" dir="ltr" role="img" aria-label={`تسجيلات آخر 30 يومًا: ${recent.length}`}>
          {days.map((d) => (
            <div key={d.day} className="flex-1 rounded-t bg-sea/80" style={{ height: `${Math.max(d.n ? 8 : 2, (d.n / max) * 100)}%`, opacity: d.n ? 1 : 0.25 }} title={`${d.day}: ${d.n}`} />
          ))}
        </div>
        <div className="en mt-1 flex justify-between text-[11px] text-mut" dir="ltr">
          <span>{days[0].day}</span>
          <span>{days[days.length - 1].day}</span>
        </div>
      </section>

      <div className="mb-3 mt-5 flex flex-wrap gap-2">
        {FILTERS.map(([v, l]) => (
          <Link key={v} href={v ? `/admin/signups?f=${v}` : "/admin/signups"} className={`chip ${f === v ? "chip-on" : ""}`}>{l}</Link>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr><th>النشاط</th><th>التواصل</th><th>الحالة</th><th>نهاية التجربة</th><th>الإعداد</th><th>بطاقات مفعّلة</th><th>العملاء</th><th>التسجيل</th></tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const st = merchantStatus(m);
              const active = m.cards.filter((c) => c.status === "active").length;
              return (
                <tr key={m.id}>
                  <td>
                    <Link href={`/admin/merchants/${m.id}`} className="font-semibold text-navy hover:underline">{m.companyName || m.name || "—"}</Link>
                    <div className="text-[11.5px] text-mut">{m.name}</div>
                  </td>
                  <td>
                    <div className="en text-[12.5px]">{m.email}</div>
                    {m.phone && <a href={`tel:${m.phone}`} className="en text-[11.5px] text-sea underline">{m.phone}</a>}
                  </td>
                  <td><span className={`bd ${st.tone}`}>{st.label}</span></td>
                  <td className="en text-xs">{m.trial ? dt(m.trialEndsAt) : "—"}</td>
                  <td>{m.onboarded ? <span className="bd bd-ok">مكتمل</span> : <span className="bd bd-gr">لا</span>}{m.emailVerifiedAt ? "" : <span className="bd bd-gr ms-1">بريد غير مؤكد</span>}</td>
                  <td className="en">{num(active)} / {num(m.cards.length)}</td>
                  <td className="en">{num(m._count.customers)}</td>
                  <td className="en text-xs text-mut">{dOnly(m.createdAt)}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-mut">لا نتائج</td></tr>}
          </tbody>
        </table>
      </div>
      <AdminPager base="/admin/signups" qs={qs} page={page} size={size} total={total} />
    </>
  );
}
