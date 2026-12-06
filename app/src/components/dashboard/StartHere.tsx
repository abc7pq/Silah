import "server-only";
import Link from "next/link";
import { db } from "@/lib/db";
import { origin } from "@/lib/origin";
import { Icon } from "@/components/Icon";
import { QrSvg } from "@/components/builder/barcodeCore";
import { categoryForBusiness } from "@/config/templates";
import { StartHereHide } from "./StartHereHide";

export const START_HERE_KEY = "startHereHidden";

type Merchant = { id: string; businessType: string; settings: string };

/** Progress of the 3 first-run steps (null when the checklist is finished or hidden). */
export async function startHereState(m: Merchant) {
  let hidden = false;
  try {
    hidden = JSON.parse(m.settings || "{}")[START_HERE_KEY] === true;
  } catch {}
  if (hidden) return null;
  const [card, issued, scanned] = await Promise.all([
    db.card.findFirst({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" }, select: { id: true, slug: true, name: true, status: true } }),
    db.customerCard.count({ where: { card: { merchantId: m.id } } }),
    db.transaction.count({ where: { merchantId: m.id, kind: { not: "issue" } } }),
  ]);
  const done = [!!card, issued > 0, scanned > 0];
  if (done.every(Boolean)) return null;
  return { card, done };
}

/** "ابدأ هنا" checklist: ① create a card → ② issue a test card to your phone → ③ add a stamp from the scanner. */
export async function StartHere({ m, state }: { m: Merchant; state: NonNullable<Awaited<ReturnType<typeof startHereState>>> }) {
  const { card, done } = state;
  const current = done.findIndex((d) => !d);
  const cat = categoryForBusiness(m.businessType);
  const joinUrl = card ? `${await origin()}/join/${card.slug}` : "";
  const steps = [
    {
      title: "أنشئ بطاقتك الأولى",
      text: "اختر قالبًا جاهزًا لنشاطك وعدّله في أربع خطوات، أو صمّم بطاقتك من الصفر.",
      action: (
        <div className="flex flex-wrap gap-2">
          <Link href={cat === "all" ? "/dashboard/cards/templates" : `/dashboard/cards/templates?cat=${cat}`} className="btn btn-am min-h-11 md:min-h-9" data-testid="start-templates">
            <Icon name="card" size={15} /> اختر قالبًا
          </Link>
          <Link href="/dashboard/cards/new" className="btn btn-gh min-h-11 md:min-h-9">من الصفر</Link>
        </div>
      ),
    },
    {
      title: "أصدر بطاقة تجريبية على جوالك",
      text: card
        ? `افتح صفحة إصدار «${card.name}» من جوالك وسجّل برقمك. ${card.status === "active" ? "" : "البطاقة في الوضع التجريبي: يمكنك إصدار حتى 10 بطاقات تجريبية قبل التفعيل."}`
        : "بعد إنشاء البطاقة، أصدر نسخة على جوالك لترى ما يراه عميلك.",
      action: card ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden rounded-lg border border-line bg-white p-1.5 md:block" title="امسح الرمز بكاميرا جوالك">
            <QrSvg text={joinUrl} size={96} />
          </div>
          <div className="grid gap-2">
            <p className="kl hidden md:block">امسح الرمز بكاميرا جوالك، أو افتح الرابط:</p>
            <a href={`/join/${card.slug}`} target="_blank" rel="noopener" className="btn btn-am min-h-11 md:min-h-9" data-testid="start-join">
              <Icon name="phone" size={15} /> افتح صفحة الإصدار
            </a>
          </div>
        </div>
      ) : null,
    },
    {
      title: "أضف ختمًا من الماسح",
      text: "افتح الماسح وامسح رمز البطاقة التي أصدرتها على جوالك، ثم أضف ختمًا لترى الإشعار يصل.",
      action: (
        <Link href="/scanner" className="btn btn-am min-h-11 md:min-h-9" data-testid="start-scanner">
          <Icon name="qr" size={15} /> افتح الماسح
        </Link>
      ),
    },
  ];
  const doneCount = done.filter(Boolean).length;
  return (
    <section className="box mb-4 border-amber/50 bg-white" aria-labelledby="start-here-title" data-testid="start-here">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="start-here-title" className="h2 flex items-center gap-2 text-lg">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-amber text-navy"><Icon name="bolt" size={15} /></span>
            ابدأ هنا
          </h2>
          <p className="sub mt-0.5">ثلاث خطوات لتجرّب صِلة كما يجربها عميلك. أنجزت {doneCount} من 3.</p>
        </div>
        <StartHereHide />
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={doneCount} aria-label="التقدم في خطوات البدء">
        <i className="block h-full rounded-full bg-amber transition-all" style={{ width: `${(doneCount / 3) * 100}%` }} />
      </div>
      <ol className="mt-4 grid gap-3 lg:grid-cols-3">
        {steps.map((s, i) => {
          const st = done[i] ? "done" : i === current ? "current" : "next";
          return (
            <li
              key={s.title}
              className={`flex gap-3 rounded-xl border p-3.5 ${st === "current" ? "border-amber bg-amber-soft/40" : "border-line bg-canvas/60"}`}
              aria-current={st === "current" ? "step" : undefined}
              data-step={st}
            >
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${st === "done" ? "bg-ok text-white" : st === "current" ? "bg-navy text-white" : "border border-line bg-white text-mut"}`}
                aria-hidden="true"
              >
                {st === "done" ? <Icon name="check" size={16} strokeWidth={2.4} /> : <span className="en">{i + 1}</span>}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className={st === "next" ? "text-mut" : "text-navy"}>{s.title}</b>
                  <span className={`bd ${st === "done" ? "bd-ok" : st === "current" ? "bd-am" : "bd-gr"}`}>{st === "done" ? "✓ تم" : st === "current" ? "الخطوة الحالية" : "التالية"}</span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-mut">{s.text}</p>
                {st === "current" && s.action && <div className="mt-2.5">{s.action}</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
