import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth/AuthForm";
import { sessionMerchant } from "@/lib/auth";

export const metadata: Metadata = { title: "تسجيل الدخول", robots: { index: false, follow: true } };

export default async function Login() {
  if (await sessionMerchant()) redirect("/dashboard"); // a locked account goes on to /billing
  return (
    <AuthShell title="مرحبًا بعودتك" sub="سجّل الدخول إلى لوحة تحكم صِلة.">
      <AuthForm mode="login" />
    </AuthShell>
  );
}
