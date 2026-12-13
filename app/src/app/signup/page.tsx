import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth/AuthForm";
import { sessionMerchant } from "@/lib/auth";
import { TRIAL_DAYS } from "@/config/plans";
import { DEFAULT_OG_IMAGE } from "@/lib/ogImage";

const SIGNUP_DESC = "أنشئ حسابك في صِلة: بطاقات ولاء رقمية في محفظة جوال عميلك، تجربة مجانية 14 يومًا بكل المزايا.";
export const metadata: Metadata = {
  title: "إنشاء حساب",
  description: SIGNUP_DESC,
  // the link preview (WhatsApp, X…) names this page, not the site's generic title (round 22)
  openGraph: { type: "website", locale: "ar_SA", siteName: "صِلة", title: "أنشئ حسابك في صِلة", description: SIGNUP_DESC, images: [DEFAULT_OG_IMAGE] },
};

/** One plan since round 20: an old «?plan=» link from the pricing table is simply ignored. */
export default async function Signup() {
  if (await sessionMerchant()) redirect("/dashboard"); // a locked account goes on to /billing
  return (
    <AuthShell title="أنشئ حسابك" sub={`تجربة مجانية ${TRIAL_DAYS} يومًا بكل المزايا، بدون بطاقة ائتمان.`} perks="8 أنواع من البطاقات · بلا تطبيق لعملائك · ماسح لموظفيك على أي جوال">
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
