import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sessionMerchant } from "@/lib/auth";
import { AuthShell } from "@/components/auth/AuthForm";
import { ForgotForm } from "@/components/auth/ResetForms";
import { emailConfigured } from "@/lib/email";

export const metadata: Metadata = { title: "استعادة كلمة المرور", robots: { index: false } };

export default async function ForgotPassword() {
  if (await sessionMerchant()) redirect("/dashboard"); // signed in: change the password in the settings instead
  return (
    <AuthShell
      title="نسيت كلمة المرور؟"
      sub={emailConfigured() ? "أدخل بريد حسابك، وسنرسل إليه رابطًا لتعيين كلمة مرور جديدة." : "أدخل بريد حسابك، وسنتواصل معك على جوالك أو بريدك المسجّل لنرسل لك رابطًا لتعيين كلمة مرور جديدة."}
    >
      <ForgotForm />
    </AuthShell>
  );
}
