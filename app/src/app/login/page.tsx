import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth/AuthForm";
import { sessionMerchant } from "@/lib/auth";
import { DEFAULT_OG_IMAGE } from "@/lib/ogImage";

export const metadata: Metadata = {
  title: "تسجيل الدخول",
  robots: { index: false, follow: true },
  openGraph: { type: "website", locale: "ar_SA", siteName: "صِلة", title: "تسجيل الدخول إلى صِلة", description: "ادخل إلى لوحة تحكم بطاقات الولاء.", images: [DEFAULT_OG_IMAGE] },
};

export default async function Login({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await sessionMerchant()) redirect("/dashboard"); // a locked account goes on to /billing
  const reset = (await searchParams).reset === "1";
  return (
    <AuthShell title="مرحبًا بعودتك" sub={reset ? "تم تعيين كلمة المرور الجديدة. سجّل الدخول بها، ثم أدخل رمز التحقق." : "سجّل الدخول إلى لوحة تحكم صِلة."}>
      <AuthForm mode="login" />
    </AuthShell>
  );
}
