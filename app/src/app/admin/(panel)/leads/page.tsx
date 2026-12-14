import type { Metadata } from "next";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { CARD_TYPES } from "@/config/cardTypes";
import { dt, one, paging } from "@/components/admin/fmt";
import { AdminPager, Notice } from "@/components/admin/Pager";
import { markLead, saveLeadNote } from "../actions";

export const metadata: Metadata = { title: "طلبات الاتصال" };

const typeName = (id: string) => CARD_TYPES.find((t) => t.id === id)?.name ?? id;

export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = one(sp.f) || "open";
  const { page, size, skip } = paging(sp);
  const where: Prisma.LeadWhereInput = f === "open" ? { handledAt: null } : f === "done" ? { handledAt: { not: null } } : {};
  const [total, rows, open] = await Promise.all([
    db.lead.count({ where }),
    db.lead.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: size }),
    db.lead.count({ where: { handledAt: null } }),
  ]);
  const qs = new URLSearchParams({ f }).toString();
  const keep = new URLSearchParams({ f, ...(page > 1 ? { page: String(page) } : {}) }).toString();

  return (
    <>
      <h1 className="h1">طلبات الاتصال</h1>
      <p className="sub">من نموذج «اتصلوا بي» في الصفحة الرئيسية. اتصل أو راسل على واتساب، ثم علّم الطلب كمُعالج.</p>
      <div className="mt-4"><Notice done={one(sp.done)} /></div>
      <div className="mb-3 flex gap-2">
        {[["open", `مفتوحة (${open})`], ["done", "مُعالجة"], ["all", "الكل"]].map(([v, l]) => (
          <a key={v} href={`/admin/leads?f=${v}`} className={`chip ${f === v ? "chip-on" : ""}`}>{l}</a>
        ))}
      </div>
      <div className="grid gap-3">
        {rows.map((l) => {
          const wa = l.phone.replace(/^\+/, "");
          return (
            <article key={l.id} className={`box ${l.handledAt ? "opacity-75" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-navy">
                    {l.name} {l.handledAt ? <span className="bd bd-ok ms-1">مُعالج</span> : <span className="bd bd-am ms-1">جديد</span>}
                  </div>
                  <div className="mt-1 text-[12.5px] text-mut">
                    {[l.business, l.city, l.cardType && `بطاقة: ${typeName(l.cardType)}`].filter(Boolean).join(" · ") || "بدون تفاصيل"}
                  </div>
                  <div className="en mt-1 text-[11.5px] text-mut">{dt(l.createdAt)}{l.handledAt ? ` · handled ${dt(l.handledAt)}` : ""}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:${l.phone}`} className="btn btn-white en">{l.phone}</a>
                  <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn btn-white">واتساب</a>
                  <form action={markLead}>
                    <input type="hidden" name="id" value={l.id} />
                    <input type="hidden" name="qs" value={keep} />
                    <input type="hidden" name="handled" value={l.handledAt ? "0" : "1"} />
                    <button className={l.handledAt ? "btn btn-white" : "btn"}>{l.handledAt ? "إعادة فتح" : "تمت المعالجة"}</button>
                  </form>
                </div>
              </div>
              <form action={saveLeadNote} className="mt-3 flex gap-2">
                <input type="hidden" name="id" value={l.id} />
                <input type="hidden" name="qs" value={keep} />
                <input name="note" defaultValue={l.note} maxLength={1000} placeholder="ملاحظة (مثلًا: اتصلت، طلب عرضًا يوم الأحد)" aria-label={`ملاحظة على طلب ${l.name}`} className="inp text-[13px]" />
                <button className="btn btn-gh">حفظ</button>
              </form>
            </article>
          );
        })}
        {!rows.length && <p className="box py-8 text-center text-mut">لا توجد طلبات هنا</p>}
      </div>
      <AdminPager base="/admin/leads" qs={qs} page={page} size={size} total={total} />
    </>
  );
}
