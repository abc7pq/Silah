import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { getPlan, PLANS } from "@/config/plans";
import { accessOf, fmtDateRiyadh, monthsText, priceFor } from "@/lib/access";
import { dt, merchantStatus, num, one, paging } from "@/components/admin/fmt";
import { AdminPager, Notice } from "@/components/admin/Pager";
import { CodeMaker } from "@/components/admin/CodeMaker";
import { ownerAlertsConfigured } from "@/lib/notifyOwner";
import { activateMerchant, revokeCode, setRequestStatus } from "../actions";

export const metadata: Metadata = { title: "الاشتراكات" };

/** module-level so the render stays pure (react-hooks/purity) */
const clock = () => Date.now();

const STATUS: Record<string, [string, string]> = { new: ["جديد", "bd-am"], contacted: ["تم التواصل", "bd-ok"], paid: ["مدفوع ومفعّل", "bd-ok"], declined: ["مرفوض / لم يكمل", "bd-gr"] };

/**
 * Manual subscriptions: «اطلب الاشتراك» requests from merchants (call back, take payment privately, then activate here
 * or send a code), and the activation codes made so far. Accounts that ended and are about to stop, too.
 */
export default async function Subscriptions({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = one(sp.f) || "open";
  const { page, size, skip } = paging(sp, 20);
  const where: Prisma.SubscriptionRequestWhereInput = f === "open" ? { status: { in: ["new", "contacted"] } } : f === "closed" ? { status: { in: ["paid", "declined"] } } : {};
  const now = clock();
  const soon = new Date(now + 7 * 864e5);
  const [total, rows, open, codes, ending] = await Promise.all([
    db.subscriptionRequest.count({ where }),
    db.subscriptionRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: size,
      include: { merchant: { select: { id: true, name: true, companyName: true, email: true, plan: true, trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true } } },
    }),
    db.subscriptionRequest.count({ where: { status: { in: ["new", "contacted"] } } }),
    db.activationCode.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    // trials and subscriptions that end within 7 days or ended in the last 10 (grace + a week of «stopped»)
    db.merchant.findMany({
      where: {
        suspendedAt: null,
        OR: [
          { trial: true, trialEndsAt: { lte: soon, gte: new Date(now - 10 * 864e5) } },
          { trial: false, paidUntil: { lte: soon, gte: new Date(now - 10 * 864e5) } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, name: true, companyName: true, email: true, phone: true, trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true },
    }),
  ]);
  const codeMerchants = new Map(
    (await db.merchant.findMany({ where: { id: { in: [...new Set(codes.flatMap((c) => [c.merchantId, c.usedBy]).filter((x): x is string => !!x))] } }, select: { id: true, companyName: true, name: true } })).map((m) => [m.id, m.companyName || m.name]),
  );
  const qs = new URLSearchParams({ f }).toString();

  return (
    <>
      <h1 className="h1">الاشتراكات</h1>
      <p className="sub">
        طلبات «اطلب الاشتراك» من لوحات التجار. اتصل بالتاجر، أكمل الدفع معه بالطريقة التي تناسبكما، ثم فعّل حسابه من هنا أو أرسل له رمز تفعيل. لا يرى التاجر أي بيانات دفع داخل صِلة.
      </p>
      {!ownerAlertsConfigured() && (
        <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-[13px] text-navy">
          تنبيهات تيليجرام غير مفعّلة: لن يصلك إشعار بالطلبات الجديدة إلا هنا. الإعداد في app/docs/DEPLOY.md («Owner alerts»).
        </p>
      )}
      <div className="mt-4"><Notice done={one(sp.done)} /></div>

      <div className="mb-3 flex gap-2">
        {[["open", `مفتوحة (${open})`], ["closed", "مغلقة"], ["all", "الكل"]].map(([v, l]) => (
          <a key={v} href={`/admin/subscriptions?f=${v}`} className={`chip ${f === v ? "chip-on" : ""}`}>{l}</a>
        ))}
      </div>
      <div className="grid gap-3">
        {rows.map((r) => {
          const [label, tone] = STATUS[r.status] ?? [r.status, "bd-gr"];
          const plan = getPlan(r.plan);
          const st = merchantStatus(r.merchant);
          const closed = r.status === "paid" || r.status === "declined";
          return (
            <article key={r.id} className={`box ${closed ? "opacity-75" : ""}`} data-testid="sub-request">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-navy">
                    <Link href={`/admin/merchants/${r.merchant.id}`} className="underline">{r.merchant.companyName || r.merchant.name}</Link>
                    <span className={`bd ${tone} ms-1.5`}>{label}</span>
                    <span className={`bd ${st.tone} ms-1`}>{st.label}</span>
                  </div>
                  <div className="mt-1 text-[13px] text-ink">
                    باقة {plan.name} · {monthsText(r.months)} · تقديري <bdi className="en">{num(priceFor(plan, r.months))}</bdi> ر.س · وقت الاتصال: {r.contactTime || "—"}
                  </div>
                  {r.note && <div className="mt-1 text-[13px] text-mut">«{r.note}»</div>}
                  <div className="en mt-1 text-[11.5px] text-mut">{r.merchant.email} · {dt(r.createdAt)}{r.updatedAt.getTime() - r.createdAt.getTime() > 60e3 ? ` · updated ${dt(r.updatedAt)}` : ""}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:${r.phone}`} className="btn btn-white en">{r.phone}</a>
                  <a href={`https://wa.me/${r.phone.replace(/^\+/, "")}`} target="_blank" rel="noreferrer" className="btn btn-white">واتساب</a>
                </div>
              </div>
              <form action={setRequestStatus} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <div>
                  <label className="lb" htmlFor={`rs-${r.id}`}>الحالة</label>
                  <select id={`rs-${r.id}`} name="status" defaultValue={r.status} className="inp">
                    {Object.entries(STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div className="min-w-48 flex-1">
                  <label className="lb" htmlFor={`rn-${r.id}`}>ملاحظة (لك فقط)</label>
                  <input id={`rn-${r.id}`} name="adminNote" defaultValue={r.adminNote} maxLength={1000} className="inp text-[13px]" placeholder="مثلًا: اتصلت، سيحوّل يوم الأحد" />
                </div>
                <button className="btn btn-gh">حفظ</button>
              </form>
              {!closed && (
                <div className="mt-3 grid gap-4 border-t border-line pt-3 lg:grid-cols-2">
                  <form action={activateMerchant} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={r.merchant.id} />
                    <input type="hidden" name="from" value="subs" />
                    <div>
                      <label className="lb" htmlFor={`ap-${r.id}`}>الباقة</label>
                      <select id={`ap-${r.id}`} name="plan" defaultValue={r.plan} className="inp">
                        {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="lb" htmlFor={`am-${r.id}`}>المدة (أشهر)</label>
                      <input id={`am-${r.id}`} name="months" type="number" min={1} max={36} defaultValue={r.months} className="inp en w-24" />
                    </div>
                    <button className="btn btn-am">دفع — فعّل الآن</button>
                  </form>
                  <CodeMaker merchantId={r.merchant.id} requestId={r.id} plan={r.plan} months={r.months} compact />
                </div>
              )}
            </article>
          );
        })}
        {!rows.length && <p className="box py-8 text-center text-mut">لا توجد طلبات هنا</p>}
      </div>
      <AdminPager base="/admin/subscriptions" qs={qs} page={page} size={size} total={total} />

      <section className="mt-8">
        <h2 className="h2">تنتهي قريبًا أو انتهت</h2>
        <p className="sub mb-2">تجارب واشتراكات تنتهي خلال 7 أيام أو انتهت في آخر 10 أيام. فرصة للتواصل قبل أن يتوقف الحساب.</p>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>التاجر</th><th>الحالة</th><th>ينتهي / انتهى</th><th>الجوال</th></tr></thead>
            <tbody>
              {ending.map((m) => {
                const s = merchantStatus(m);
                const a = accessOf(m);
                const end = a.state === "trial" || a.state === "paid" ? a.endsAt : a.endedAt;
                return (
                  <tr key={m.id}>
                    <td><Link href={`/admin/merchants/${m.id}`} className="font-semibold underline">{m.companyName || m.name}</Link><div className="en text-[11.5px] text-mut">{m.email}</div></td>
                    <td><span className={`bd ${s.tone}`}>{s.label}</span></td>
                    <td className="en text-xs">{fmtDateRiyadh(end)}</td>
                    <td>{m.phone ? <a className="en text-xs text-sea underline" href={`https://wa.me/${m.phone.replace(/\D/g, "").replace(/^0/, "966")}`} target="_blank" rel="noreferrer">{m.phone}</a> : "—"}</td>
                  </tr>
                );
              })}
              {!ending.length && <tr><td colSpan={4} className="text-center text-mut">لا شيء</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="h2">رموز التفعيل</h2>
        <p className="sub mb-3">رمز عام يعمل على أي حساب (لمن دفع دون أن يرسل طلبًا). الرموز المرتبطة بتاجر تُنشأ من طلبه أو من صفحته. يُستخدم الرمز مرة واحدة وينتهي بعد 30 يومًا.</p>
        <div className="box"><CodeMaker /></div>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>الرمز</th><th>الباقة</th><th>لـ</th><th>الحالة</th><th>أُنشئ</th><th></th></tr></thead>
            <tbody>
              {codes.map((c) => {
                const state = c.usedAt ? ["استُخدم", "bd-ok"] : c.revokedAt ? ["ملغى", "bd-gr"] : c.expiresAt.getTime() < now ? ["منتهٍ", "bd-gr"] : ["صالح", "bd-am"];
                return (
                  <tr key={c.id}>
                    <td className="en text-xs" dir="ltr">SLH-…{c.tail}</td>
                    <td className="text-xs">{getPlan(c.plan).name} · {monthsText(c.months)}</td>
                    <td className="text-xs">{c.merchantId ? codeMerchants.get(c.merchantId) ?? "تاجر محذوف" : "أي حساب"}{c.note ? <div className="text-mut">{c.note}</div> : null}</td>
                    <td><span className={`bd ${state[1]}`}>{state[0]}</span>{c.usedAt && <div className="en text-[11px] text-mut">{dt(c.usedAt)}{c.usedBy ? ` · ${codeMerchants.get(c.usedBy) ?? ""}` : ""}</div>}</td>
                    <td className="en text-xs text-mut">{dt(c.createdAt)}</td>
                    <td>
                      {!c.usedAt && !c.revokedAt && c.expiresAt.getTime() >= now && (
                        <form action={revokeCode}>
                          <input type="hidden" name="id" value={c.id} />
                          <button className="btn btn-white !py-1.5 text-xs">إلغاء</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!codes.length && <tr><td colSpan={6} className="text-center text-mut">لا رموز بعد</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
