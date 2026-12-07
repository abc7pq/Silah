import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sessionMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { accessOf, fmtDateRiyadh } from "@/lib/access";
import { Logo } from "@/components/Brand";
import { SubscribeForm } from "@/components/billing/SubscribeForm";
import { CodeForm } from "@/components/billing/CodeForm";
import { impersonatedMerchantId } from "@/lib/admin";
import { leaveMerchant } from "@/app/admin/(panel)/actions";

export const metadata: Metadata = { title: "تجديد الاشتراك", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const num = (n: number) => n.toLocaleString("en-US");

/**
 * What a LOCKED account sees instead of the dashboard (lib/access.ts): the trial or subscription ended and the grace
 * days passed. requireMerchant() sends every dashboard page here; an account that is not locked goes back.
 */
export default async function BillingPage() {
  const m = await sessionMerchant();
  if (!m) redirect("/login");
  const a = accessOf(m);
  if (a.state !== "locked") redirect("/dashboard");
  const [customers, issued, visits, pending] = await Promise.all([
    db.customer.count({ where: { merchantId: m.id } }),
    db.customerCard.count({ where: { card: { merchantId: m.id } } }),
    db.transaction.count({ where: { merchantId: m.id, test: false, kind: { not: "issue" } } }),
    db.subscriptionRequest.findFirst({ where: { merchantId: m.id, status: { in: ["new", "contacted"] } }, orderBy: { createdAt: "desc" }, select: { plan: true, months: true, phone: true, createdAt: true, status: true } }),
  ]);
  const viewedByAdmin = (await impersonatedMerchantId()) === m.id;
  const trial = a.was === "trial";

  return (
    <div className="min-h-screen bg-canvas">
      {viewedByAdmin && (
        <form action={leaveMerchant} className="flex flex-wrap items-center justify-center gap-3 bg-amber px-4 py-2 text-[13px] font-semibold text-navy">
          <input type="hidden" name="id" value={m.id} />
          <span>أنت تتصفح حساب «{m.companyName || m.name}» من إدارة المنصة. الحساب متوقف لانتهاء {trial ? "التجربة" : "الاشتراك"}.</span>
          <button className="btn !py-1">العودة إلى الإدارة</button>
        </form>
      )}
      <header className="flex items-center justify-between bg-navy px-4 py-3">
        <Logo light />
        <form action="/api/auth/logout" method="post">
          <button className="rounded-lg px-3 py-2 text-sm text-white/85 hover:bg-white/10">تسجيل الخروج</button>
        </form>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-8">
        <h1 className="h1 leading-[1.6]">{trial ? "انتهت تجربتك المجانية" : "انتهى اشتراكك"}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink">
          {m.companyName || m.name}: انتهت {trial ? "التجربة" : "مدة الاشتراك"}{a.endedAt ? ` في ${fmtDateRiyadh(a.endedAt)}` : ""}، لذا توقفت لوحة التحكم والماسح والإشعارات مؤقتًا.
        </p>
        <div className="mt-4 rounded-xl border border-line bg-white p-4 text-[14px] leading-relaxed text-ink">
          <b className="text-navy">بياناتك في أمان:</b> بطاقات عملائك ما زالت في محافظهم، ولم يُحذف شيء من بياناتك. جدّد الاشتراك ويعود كل شيء كما كان فورًا.
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-canvas p-2"><div className="kv en">{num(customers)}</div><div className="kl">عميل</div></div>
            <div className="rounded-lg bg-canvas p-2"><div className="kv en">{num(issued)}</div><div className="kl">بطاقة صادرة</div></div>
            <div className="rounded-lg bg-canvas p-2"><div className="kv en">{num(visits)}</div><div className="kl">عملية مسجّلة</div></div>
          </div>
        </div>
        <div className="mt-5 grid gap-4">
          <SubscribeForm plan={pending?.plan ?? m.plan} months={pending?.months ?? 12} phone={m.phone} pending={pending ? { ...pending, createdAt: pending.createdAt.toISOString() } : null} />
          <CodeForm after="dashboard" />
        </div>
      </main>
    </div>
  );
}
