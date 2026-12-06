import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthForm";
import { ResetForm } from "@/components/auth/ResetForms";
import { findResetToken } from "@/lib/auth";

export const metadata: Metadata = { title: "تعيين كلمة مرور جديدة", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = String((await searchParams).token ?? "");
  const valid = !!(await findResetToken(token));
  return (
    <AuthShell title="تعيين كلمة مرور جديدة" sub={valid ? "اختر كلمة مرور جديدة لحسابك. ستُغلق كل الجلسات المفتوحة على الأجهزة الأخرى." : "تعذّر استخدام هذا الرابط."}>
      {valid ? (
        <ResetForm token={token} />
      ) : (
        <div className="w-full" data-testid="reset-invalid">
          <p role="alert" className="rounded-lg bg-bad-soft px-3 py-3 text-sm leading-7 text-bad">
            رابط إعادة التعيين غير صالح أو انتهت صلاحيته أو استُخدم من قبل. الرابط صالح لمدة 30 دقيقة ولمرة واحدة.
          </p>
          <Link href="/forgot-password" className="btn btn-am mt-5 w-full justify-center py-3 text-[15px]">اطلب رابطًا جديدًا</Link>
          <p className="mt-4 text-center text-sm text-mut">
            <Link href="/login" className="font-semibold text-navy underline">العودة إلى تسجيل الدخول</Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
