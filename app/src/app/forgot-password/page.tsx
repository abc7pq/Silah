import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthForm";
import { ForgotForm } from "@/components/auth/ResetForms";

export const metadata: Metadata = { title: "استعادة كلمة المرور", robots: { index: false } };

export default function ForgotPassword() {
  return (
    <AuthShell title="نسيت كلمة المرور؟" sub="أدخل بريد حسابك وسنرسل لك رابطًا لتعيين كلمة مرور جديدة، صالحًا لمدة 30 دقيقة.">
      <ForgotForm />
    </AuthShell>
  );
}
