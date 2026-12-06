import { notFound, redirect } from "next/navigation";
import { configFromRow, fmtNum } from "@/lib/cardModel";
import { BrandMark } from "@/components/customer/Pass";
import { PushChoice } from "@/components/customer/AppClient";
import { loadPass } from "@/components/customer/server";

type SP = Record<string, string | string[] | undefined>;

/** Step after issuing: ask for push notifications (real Web Push: service worker + VAPID subscription), then open the card. */
export default async function PushOptInPage({ params, searchParams }: { params: Promise<{ serial: string }>; searchParams: Promise<SP> }) {
  const cc = await loadPass((await params).serial);
  if (!cc) notFound();
  const sp = await searchParams;
  const via = sp.via === "apple" || sp.via === "google" ? `&via=${sp.via}` : "";
  const next = `/app/${cc.code}?new=1${via}`;
  if (cc.pushOptIn || cc.status === "removed") redirect(next);

  const cfg = configFromRow(cc.card);
  const brand = cfg.info.companyName || cc.card.merchant.companyName || cc.card.name;
  const total = Math.max(1, cfg.design.stampCount);
  const left = Math.max(1, total - (cc.stamps % total) - 1);
  const sample =
    cfg.type === "stamp"
      ? cfg.info.msgStamp.replace(/\{(n|#)\}/g, fmtNum(left, cfg)).replace(/\{\w+\}/g, "").trim() || `تم إضافة ختم! باقي ${fmtNum(left, cfg)} على مكافأتك.`
      : `تم تحديث رصيد بطاقتك في ${brand}.`;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-[max(32px,calc(env(safe-area-inset-bottom)+16px))] pt-[max(48px,calc(env(safe-area-inset-top)+20px))]">
      <div className="flex-1">
        <h1 className="text-center text-[24px] font-bold">تفعيل الإشعارات؟</h1>
        <p className="mx-auto mt-2 max-w-[300px] text-center text-[14px] leading-7 text-white/70">
          نرسل لك إشعارًا عند إضافة ختم أو جاهزية مكافأتك، وأحيانًا عروضًا خاصة من <bdi>{brand}</bdi>.
        </p>

        <div className="relative mx-auto mt-10 max-w-[340px]">
          <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-b from-amber/20 to-transparent blur-2xl" aria-hidden />
          <div className="relative rounded-[22px] bg-white/[.13] p-3.5 shadow-2xl ring-1 ring-white/15 backdrop-blur-xl" data-sample-notification>
            <div className="flex items-center justify-between text-[11.5px] text-white/65">
              <span className="flex min-w-0 items-center gap-2">
                <BrandMark cfg={cfg} brand={brand} size={22} />
                <span className="truncate font-semibold text-white/85"><bdi>{brand}</bdi></span>
              </span>
              <span className="shrink-0">الآن</span>
            </div>
            <p className="mt-2 text-[14px] leading-6 text-white">{sample}</p>
          </div>
        </div>
        <p className="mt-8 text-center text-[12px] text-white/65">يمكنك إيقاف الإشعارات في أي وقت من إعدادات جوالك.</p>
      </div>
      <PushChoice serial={cc.code} next={next} />
    </main>
  );
}
