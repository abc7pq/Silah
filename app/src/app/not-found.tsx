import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Brand";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "الصفحة غير موجودة", robots: { index: false } };

/**
 * Site-wide 404 (served with HTTP 404): Arabic, RTL (from the root layout), Silah logo. Neutral wording, because the
 * visitor may be a customer who mistyped a card link as easily as a merchant (L24): the home page is the main way
 * out, and the dashboard only appears as a small «للتجّار» link.
 */
export default function NotFound() {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#F8FAFC] px-4 py-12 text-[#13252A]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-[420px] w-[420px] rounded-full bg-amber/15 blur-3xl" />
      <div className="relative w-full max-w-lg text-center">
        <Link href="/" aria-label="صِلة — الصفحة الرئيسية" className="mx-auto mb-10 inline-flex">
          <Logo size={40} />
        </Link>
        <p className="en text-[88px] font-bold leading-none tracking-tight text-navy sm:text-[112px]" aria-hidden="true">
          4<span className="text-amber">0</span>4
        </p>
        <h1 className="mt-5 text-2xl font-bold text-navy sm:text-[28px]">لم نجد هذه الصفحة</h1>
        <p className="mx-auto mt-3 max-w-md leading-8 text-slate-600">
          ربما تغيّر الرابط أو كُتب بشكل مختلف. تأكد من الرابط، أو ابدأ من الصفحة الرئيسية.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className="btn px-6">
            <Icon name="home" size={16} /> الصفحة الرئيسية
          </Link>
        </div>
        <p className="mt-6 text-[13px] leading-6 text-slate-600">
          وصلت إلى هنا من رابط بطاقة ولاء؟ اطلب الرابط الصحيح من المحل الذي أصدرها.
        </p>
        <p className="mt-8 border-t border-line pt-5 text-[13px] text-slate-600">
          للتجّار:{" "}
          <Link href="/dashboard" className="font-semibold text-navy underline underline-offset-4 hover:text-amber-700">
            لوحة التحكم
          </Link>
        </p>
      </div>
    </main>
  );
}
