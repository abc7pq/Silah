import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthForm";
import { VerifyEmail } from "@/components/auth/VerifyEmail";

export const metadata: Metadata = { title: "تأكيد البريد الإلكتروني", robots: { index: false }, referrer: "no-referrer" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = String((await searchParams).token ?? "").slice(0, 200);
  return (
    <AuthShell title="تأكيد البريد الإلكتروني" sub="خطوة أخيرة قبل تفعيل بطاقاتك.">
      <VerifyEmail token={token} />
    </AuthShell>
  );
}
