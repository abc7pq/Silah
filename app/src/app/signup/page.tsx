import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth/AuthForm";
import { sessionMerchant } from "@/lib/auth";
import { TRIAL_DAYS } from "@/config/plans";

export const metadata: Metadata = { title: "إنشاء حساب" };

/** One plan since round 20: an old «?plan=» link from the pricing table is simply ignored. */
export default async function Signup() {
  if (await sessionMerchant()) redirect("/dashboard"); // a locked account goes on to /billing
  return (
    <AuthShell title="أنشئ حسابك" sub={`تجربة مجانية ${TRIAL_DAYS} يومًا بكل المزايا، بدون بطاقة ائتمان.`}>
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
