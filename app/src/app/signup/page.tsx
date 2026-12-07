import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth/AuthForm";
import { sessionMerchant } from "@/lib/auth";
import { PLANS, TRIAL_DAYS, TRIAL_PLAN } from "@/config/plans";

export const metadata: Metadata = { title: "إنشاء حساب" };

export default async function Signup({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  if (await sessionMerchant()) redirect("/dashboard"); // a locked account goes on to /billing
  const raw = (await searchParams).plan;
  const picked = PLANS.find((p) => p.id === (Array.isArray(raw) ? raw[0] : raw));
  const trialName = PLANS.find((p) => p.id === TRIAL_PLAN)?.name ?? "";
  // L17: someone who picked a smaller plan on the pricing table is told what happens after the trial.
  const sub =
    picked && picked.id !== TRIAL_PLAN
      ? `جرّب كل المزايا ${TRIAL_DAYS} يومًا مجانًا، ثم اختر باقة «${picked.name}» من الإعدادات. بدون بطاقة ائتمان.`
      : `تجربة مجانية ${TRIAL_DAYS} يومًا على باقة «${trialName}». بدون بطاقة ائتمان.`;
  return (
    <AuthShell title="أنشئ حسابك" sub={sub}>
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
