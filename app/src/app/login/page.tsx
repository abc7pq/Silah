import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth/AuthForm";
import { currentMerchant } from "@/lib/auth";

export const metadata: Metadata = { title: "تسجيل الدخول", robots: { index: false, follow: true } };

export default async function Login() {
  if (await currentMerchant()) redirect("/dashboard");
  return (
    <AuthShell title="مرحبًا بعودتك" sub="سجّل الدخول إلى لوحة تحكم صِلة.">
      <AuthForm mode="login" />
    </AuthShell>
  );
}
