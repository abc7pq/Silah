import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { dt, merchantStatus, num } from "@/components/admin/fmt";

export const metadata: Metadata = { title: "نظرة عامة" };

const DAY = 864e5;
/** Midnight in Riyadh (UTC+3, no daylight saving) of the current day. */
const riyadhMidnight = (now: number) => new Date(Math.floor((now + 3 * 3600e3) / DAY) * DAY - 3 * 3600e3);

function Kpi({ label, value, sub, href }: { label: string; value: number; sub?: string; href?: string }) {
  const body = (
    <>
      <div className="kv en">{num(value)}</div>
      <div className="kl">{label}</div>
      {sub && <div className="mt-1 text-[11.5px] text-mut">{sub}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="box block transition hover:border-navy">
      {body}
    </Link>
  ) : (
    <div className="box">{body}</div>
  );
}

export default async function AdminHome() {
  await requireAdmin();
  const nowD = new Date();
  const now = nowD.getTime();
  const d7 = new Date(now - 7 * DAY);
  const d30 = new Date(now - 30 * DAY);
  const today = riyadhMidnight(now);
  const scans = { test: false, kind: { not: "issue" } };
  const [
    merchants,
    merchants7,
    onTrial,
    paying,
    suspended,
    cards,
    activeCards,
    customers,
    customers7,
    issued,
    walletApple,
    walletGoogle,
    scansAll,
    scans7,
    scansToday,
    openLeads,
    sends30,
    recentMerchants,
    recentLeads,
  ] = await Promise.all([
    db.merchant.count(),
    db.merchant.count({ where: { createdAt: { gte: d7 } } }),
    db.merchant.count({ where: { trial: true, trialEndsAt: { gt: nowD }, suspendedAt: null } }),
    db.merchant.count({ where: { trial: false, suspendedAt: null, OR: [{ paidUntil: null }, { paidUntil: { gt: nowD } }] } }),
    db.merchant.count({ where: { suspendedAt: { not: null } } }),
    db.card.count(),
    db.card.count({ where: { status: "active" } }),
    db.customer.count(),
    db.customer.count({ where: { createdAt: { gte: d7 } } }),
    db.customerCard.count(),
    db.customerCard.count({ where: { installedVia: "apple" } }),
    db.customerCard.count({ where: { installedVia: "google" } }),
    db.transaction.count({ where: scans }),
    db.transaction.count({ where: { ...scans, createdAt: { gte: d7 } } }),
    db.transaction.count({ where: { ...scans, createdAt: { gte: today } } }),
    db.lead.count({ where: { handledAt: null } }),
    db.outboxLog.groupBy({ by: ["channel"], where: { createdAt: { gte: d30 } }, _count: { _all: true } }),
    db.merchant.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, name: true, companyName: true, email: true, createdAt: true, trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true } }),
    db.lead.findMany({ where: { handledAt: null }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  const ended = merchants - onTrial - paying - suspended;
  const sendCount = (ch: string) => sends30.find((s) => s.channel === ch)?._count._all ?? 0;

  return (
    <>
      <h1 className="h1">نظرة عامة على المنصة</h1>
      <p className="sub">أرقام حية من قاعدة البيانات. «العمليات» لا تشمل إصدار البطاقات ولا عمليات وضع التجربة.</p>

      <h2 className="h2 mt-6 mb-2">التجار</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="كل التجار" value={merchants} sub={`+${num(merchants7)} خلال 7 أيام`} href="/admin/merchants" />
        <Kpi label="في التجربة" value={onTrial} href="/admin/signups?f=trial" />
        <Kpi label="مشتركون" value={paying} href="/admin/merchants?status=paying" />
        <Kpi label="انتهت تجربتهم أو اشتراكهم" value={Math.max(0, ended)} href="/admin/merchants?status=ended" />
        <Kpi label="موقوفون" value={suspended} href="/admin/merchants?status=suspended" />
      </div>

      <h2 className="h2 mt-6 mb-2">البطاقات والعملاء</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="بطاقات الولاء" value={cards} sub={`${num(activeCards)} مفعّلة`} />
        <Kpi label="العملاء" value={customers} sub={`+${num(customers7)} خلال 7 أيام`} />
        <Kpi label="بطاقات صادرة للعملاء" value={issued} />
        <Kpi label="في Apple Wallet" value={walletApple} />
        <Kpi label="في Google Wallet" value={walletGoogle} />
      </div>

      <h2 className="h2 mt-6 mb-2">العمليات (مسح البطاقات)</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="اليوم" value={scansToday} />
        <Kpi label="آخر 7 أيام" value={scans7} />
        <Kpi label="الإجمالي" value={scansAll} />
        <Kpi label="طلبات اتصال مفتوحة" value={openLeads} href="/admin/leads" />
        <Kpi label="رسائل مسجلة (30 يومًا)" value={sendCount("email") + sendCount("sms")} sub={`بريد ${num(sendCount("email"))} · SMS ${num(sendCount("sms"))} · إشعارات ${num(sendCount("push"))}`} href="/admin/sends" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="h2">أحدث التسجيلات</h2>
            <Link href="/admin/signups" className="text-xs text-sea underline">الكل</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr><th>النشاط</th><th>الحالة</th><th>التاريخ</th></tr>
              </thead>
              <tbody>
                {recentMerchants.map((m) => {
                  const st = merchantStatus(m, now);
                  return (
                    <tr key={m.id}>
                      <td>
                        <Link href={`/admin/merchants/${m.id}`} className="font-semibold text-navy underline-offset-2 hover:underline">{m.companyName || m.name || "—"}</Link>
                        <div className="en text-[11.5px] text-mut">{m.email}</div>
                      </td>
                      <td><span className={`bd ${st.tone}`}>{st.label}</span></td>
                      <td className="en text-xs text-mut">{dt(m.createdAt)}</td>
                    </tr>
                  );
                })}
                {!recentMerchants.length && <tr><td colSpan={3} className="text-center text-mut">لا يوجد تجار بعد</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="h2">طلبات اتصال لم تُعالج</h2>
            <Link href="/admin/leads" className="text-xs text-sea underline">الكل</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr><th>الاسم</th><th>الجوال</th><th>التاريخ</th></tr>
              </thead>
              <tbody>
                {recentLeads.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <span className="font-semibold">{l.name}</span>
                      {l.business && <div className="text-[11.5px] text-mut">{l.business}{l.city ? ` · ${l.city}` : ""}</div>}
                    </td>
                    <td><a href={`tel:${l.phone}`} className="en text-sea underline">{l.phone}</a></td>
                    <td className="en text-xs text-mut">{dt(l.createdAt)}</td>
                  </tr>
                ))}
                {!recentLeads.length && <tr><td colSpan={3} className="text-center text-mut">لا توجد طلبات مفتوحة</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
