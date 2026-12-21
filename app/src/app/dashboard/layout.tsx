import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { effectivePlan, trialDaysLeft } from "@/lib/limits";
import { accessOf, daysText, fmtDateRiyadh, WARN_DAYS } from "@/lib/access";
import Link from "next/link";
import type { Metadata } from "next";
import { Rail, SubBar, TopBar, Fab, BottomNav, type TopEvent } from "@/components/dash/Shell";
import { OnboardingModal } from "@/components/dash/Onboarding";
import { currentCardId } from "@/components/dashboard/cardFilter";
import { impersonatedMerchantId } from "@/lib/admin";
import { leaveMerchant } from "@/app/admin/(panel)/actions";
import { lastVerifySendFailed, mustConfirmEmail } from "@/lib/email";
import { ConfirmEmailStrip } from "@/components/dash/ConfirmEmailStrip";
import { QrSyncProvider } from "@/components/builder/QrSyncProvider";

// Dashboard home title; each section folder has its own layout.tsx with its own title (root template adds " — صِلة").
export const metadata: Metadata = { title: { default: "لوحة التحكم", template: "%s — صِلة" } };

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const m = await requireMerchant();
  const trialDays = trialDaysLeft(m);
  // on every screen size (the trial chip in the top bar is desktop-only): the last days before the account stops
  const a = accessOf(m);
  const strip =
    a.state === "grace"
      ? { bad: true, text: `انتهت ${a.was === "trial" ? "التجربة المجانية" : "مدة اشتراكك"}. يتوقف الحساب بعد ${daysText(a.daysLeft)} (الماسح والإشعارات ولوحة التحكم). اطلب الاشتراك الآن ليستمر كل شيء.` }
      : a.state === "paid" && a.daysLeft !== null && a.daysLeft <= WARN_DAYS
        ? { bad: false, text: `ينتهي اشتراكك في ${fmtDateRiyadh(a.endsAt)} (بعد ${daysText(a.daysLeft)}). جدّده ليستمر كل شيء دون توقف.` }
        : a.state === "trial" && a.daysLeft <= 3
          ? { bad: false, text: `تنتهي تجربتك المجانية بعد ${daysText(a.daysLeft)}. اطلب الاشتراك ليستمر حسابك.` }
          : null;
  const confirmEmail = mustConfirmEmail(m);
  const [cards, cardId, newCards, redeems, feedbacks, verifyFailed] = await Promise.all([
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true }, orderBy: { createdAt: "asc" } }),
    currentCardId(m.id),
    db.customerCard.findMany({ where: { card: { merchantId: m.id } }, orderBy: { createdAt: "desc" }, take: 6, include: { customer: true, card: { select: { name: true } } } }),
    db.transaction.findMany({ where: { merchantId: m.id, kind: "redeem" }, orderBy: { createdAt: "desc" }, take: 6, include: { customerCard: { include: { customer: true, card: { select: { name: true } } } } } }),
    db.feedback.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" }, take: 6, include: { customer: true } }),
    confirmEmail ? lastVerifySendFailed(m.id) : Promise.resolve(false),
  ]);
  const events: TopEvent[] = [
    ...newCards.map((c): TopEvent => ({ id: "c" + c.id, kind: "customer", text: `انضم ${c.customer.name} إلى البرنامج`, sub: c.card.name, at: c.createdAt.toISOString(), href: `/dashboard/customers/${c.customerId}` })),
    ...redeems.map((t): TopEvent => ({ id: "r" + t.id, kind: "redeem", text: `صرف ${t.customerCard.customer.name} مكافأة`, sub: t.customerCard.card.name, at: t.createdAt.toISOString(), href: `/dashboard/customers/${t.customerCard.customerId}` })),
    ...feedbacks.map((f): TopEvent => ({ id: "f" + f.id, kind: "feedback", text: `تقييم ${"★".repeat(Math.max(1, Math.min(5, f.rating)))} من ${f.customer.name}`, sub: f.comment || f.cardName || "بدون تعليق", at: f.createdAt.toISOString(), href: "/dashboard/customers/feedback" })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 12);
  const plan = effectivePlan(m);
  // opened from /admin by the platform owner: say so, with a way back (the session itself is a normal owner session)
  const viewedByAdmin = (await impersonatedMerchantId()) === m.id;
  // QrSyncProvider: WalletPass previews draw their QR at once here (round 23; the landing loads it on demand)
  return (
    <QrSyncProvider>
    <div className="hc min-h-svh bg-canvas">
      {viewedByAdmin && (
        <form action={leaveMerchant} className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 bg-amber px-4 py-2 text-[13px] font-semibold text-navy">
          <input type="hidden" name="id" value={m.id} />
          <span>أنت تتصفح لوحة «{m.companyName || m.name}» من إدارة المنصة. كل ما تفعله هنا يُنفَّذ على حسابه فعلًا.</span>
          <button className="btn !py-1">العودة إلى الإدارة</button>
        </form>
      )}
      <a href="#dash-content" className="skip-link">الانتقال إلى المحتوى</a>
      <TopBar
        company={m.companyName}
        name={m.name}
        email={m.email}
        planName={plan.name}
        trialDays={trialDays}
        cards={cards}
        currentCard={cardId ?? "all"}
        events={events}
      />
      {strip && (
        <Link href="/dashboard/settings" className={`block px-4 py-2 text-center text-[13px] font-semibold leading-relaxed ${strip.bad ? "bg-bad text-white" : "bg-amber text-navy"}`} data-testid="access-strip">
          {strip.text} <span className="underline">الاشتراك</span>
        </Link>
      )}
      {confirmEmail && <ConfirmEmailStrip email={m.email} failed={verifyFailed} />}
      <SubBar />
      <div className="flex">
        <Rail />
        <div id="dash-content" tabIndex={-1} className="min-w-0 flex-1 pb-16 outline-none md:pb-14">{children}</div>
      </div>
      <BottomNav />
      <Fab />
      {!m.onboarded && <OnboardingModal defaultCompany={m.companyName} defaultType={m.businessType} />}
    </div>
    </QrSyncProvider>
  );
}
