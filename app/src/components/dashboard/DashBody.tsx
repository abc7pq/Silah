import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { dashboardStats, riyadhArDate, riyadhDmy, type Range } from "./stats";
import { Hero } from "./Hero";
import { RoiBanner } from "./RoiBanner";
import { C, Donut, HBars, VBars, AgeGender, NoData, Pill, Stars, Legend, InfoTip, Money, fmtN, fmtSar, CUSTOMER_FORMS, VISIT_FORMS } from "./charts";
import { relTime } from "./time";
import { arCount } from "./plural";
import { db } from "@/lib/db";
import { fixTanween } from "@/lib/cardModel";
import type { StateAction } from "@/components/ui/States";

const KIND_AR: Record<string, string> = {
  issue: "إصدار بطاقة",
  stamp: "ختم",
  points: "نقاط",
  redeem: "صرف المكافأة",
  cashback: "استرداد نقدي",
  spend: "عملية شراء",
  visit: "زيارة",
  topup: "شحن رصيد",
  adjust: "تعديل يدوي",
};

function Section({ title, open = false, children, id }: { title: string; open?: boolean; children: React.ReactNode; id: string }) {
  return (
    <details open={open} className="group mt-5" id={id}>
      <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="chip min-h-9 text-[15px] text-ink">{title}</span>
        <span className="h-px flex-1 bg-line" />
        <span className="grid h-10 w-10 place-items-center rounded-[4px] border-[0.8px] border-line bg-white text-mut transition-colors group-hover:text-navy md:h-8 md:w-8" aria-hidden>
          <span className="grid place-items-center transition-transform group-open:rotate-180"><Icon name="chev" size={16} /></span>
        </span>
        <span className="sr-only">إظهار أو إخفاء القسم</span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function Tile({ v, l, pill, hint, compact, invert }: { v: ReactNode; l: string; pill?: number | null; hint?: string; compact?: boolean; invert?: boolean }) {
  const value = typeof v === "string" || typeof v === "number" ? <bdi className="en">{v}</bdi> : v;
  return (
    <div className="box relative flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div className={`kv min-w-0 ${compact ? "text-[20px] leading-tight sm:text-[22px]" : "break-words text-[26px] sm:text-[30px]"}`}>{value}</div>
        {pill !== undefined && <Pill v={pill} invert={invert} />}
      </div>
      <div className="kl mt-1.5 flex items-center gap-1">{hint ? <InfoTip label={l} text={hint} /> : null}{l}</div>
    </div>
  );
}

type CardRef = { id: string; slug: string; status: string } | null;

/** ONE next action per empty chart (round 5): what would put data into it. Without a card, every one creates the first card. */
/** Round 22: the home for a merchant with fewer than 10 visits in 28 days, instead of the period hero, tiles and ROI banner (all zeros). */
function FreshStart({ visits, share }: { visits: number; share: StateAction | ReactNode }) {
  const action = share && typeof share === "object" && "href" in share ? (share as StateAction) : null;
  return (
    <section className="box mt-1" aria-labelledby="fresh-title" data-testid="fresh-start">
      <h2 id="fresh-title" className="h2">تقاريرك تظهر هنا بعد أول 10 زيارات</h2>
      <p className="sub mt-1.5 text-[13px] leading-6">
        {visits === 0
          ? "لا زيارات بعد. شارك رابط بطاقتك ليبدأ عملاؤك بجمع الأختام."
          : `سجّلت ${arCount(visits, ["زيارة", "زيارتين", "زيارات", "زيارة"])} خلال آخر 4 أسابيع. شارك رابط بطاقتك ليزيد عملاؤك.`}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {action && (
          <Link href={action.href} className="btn" data-testid="fresh-share">
            <Icon name={action.icon ?? "share"} size={15} /> {action.label}
          </Link>
        )}
        <Link href="/dashboard?full=1" className="btn btn-gh" data-testid="fresh-full">اعرض التقارير الآن</Link>
      </div>
    </section>
  );
}

function emptyActions(card: CardRef) {
  const create: StateAction = { href: "/dashboard/cards/new", label: "أنشئ بطاقتك الأولى", icon: "plus" };
  const staff: StateAction = { href: "/dashboard/managers", label: "أضف موظفًا", icon: "mgr" };
  const review: StateAction = { href: "/dashboard/messages/auto-push", label: "فعّل طلب التقييم", icon: "star" };
  const points: StateAction = { href: "/dashboard/cards/new?type=reward", label: "أنشئ بطاقة نقاط", icon: "crown" };
  if (!card) return { share: create, scanner: create, push: create, trial: create as StateAction | ReactNode, staff, form: create, review, points, referral: create };
  return {
    share: { href: `/dashboard/cards/${card.id}/kit`, label: "شارك رابط بطاقتك", icon: "share" } as StateAction,
    scanner: { href: "/scanner", label: "افتح الماسح", icon: "qr" } as StateAction,
    push: { href: "/dashboard/messages/push", label: "أرسل إشعارًا", icon: "bell" } as StateAction,
    // the issue page opens in a new tab, like «ابدأ من هنا»
    trial: (
      <a href={`/join/${card.slug}`} target="_blank" rel="noopener" className="btn" data-testid="empty-trial">
        <Icon name="card" size={15} /> {card.status === "active" ? "أصدر بطاقة على جوالك" : "أصدر بطاقة تجريبية"}
      </a>
    ) as StateAction | ReactNode,
    staff,
    form: { href: `/dashboard/cards/${card.id}/edit?step=settings`, label: "أضف تاريخ الميلاد إلى نموذج التسجيل", icon: "edit" } as StateAction,
    review,
    points,
    referral: { href: `/dashboard/cards/${card.id}/edit?step=info`, label: "فعّل برنامج الإحالة", icon: "share" } as StateAction,
  };
}

const periodTitle = (r: Range) => {
  if (r.period === "today") return `اليوم – ${riyadhArDate(r.end)}`;
  return `${riyadhArDate(r.start)} – ${riyadhArDate(r.end)}`;
};
const dmy = riyadhDmy;

export async function DashBody({
  merchant,
  range,
  cardId,
  cardName,
  fresh = null,
}: {
  merchant: { id: string; plan: string; settings: string; trial?: boolean; trialEndsAt?: Date | null };
  range: Range;
  cardId: string | null;
  cardName: string | null;
  /** round 22: visits in the last 28 days when below the threshold (short home), else null */
  fresh?: number | null;
}) {
  const [s, cards] = await Promise.all([
    dashboardStats(merchant, range, cardId),
    db.card.findMany({ where: { merchantId: merchant.id, ...(cardId ? { id: cardId } : {}) }, select: { id: true, slug: true, status: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const A = emptyActions(cards.find((c) => c.status === "active") ?? cards[0] ?? null);
  const f = s.finance;
  // ROI as separate flex items so the bidi algorithm cannot reorder number / currency / arrow
  // no loyalty revenue yet: «1 ر.س ← 0 ر.س» reads like a loss, so show a dash until the first return or referral
  const roiText = f.loyalty <= 0 ? (
    <span className="text-mut" title="يظهر بعد أول زيارة عائدة أو إحالة">—</span>
  ) : (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5" dir="rtl">
      <Money v={1} />
      <span className="text-[0.7em] text-mut" aria-label="يعود بـ">←</span>
      <Money v={s.kpi.roi[0]} digits={1} />
    </span>
  );
  const roiNum = fmtN(s.kpi.roi[0], 1);
  // «ريال» agrees with whole numbers (3–10 ريالات، 11+ ريالا); decimals keep «ريال»
  const riyal = (() => {
    const v = Math.round(s.kpi.roi[0] * 10) / 10;
    if (!Number.isInteger(v)) return "ريال";
    const k = v % 100;
    return v === 2 ? "ريالين" : k >= 3 && k <= 10 ? "ريالات" : k >= 11 ? "ريالا" : "ريال";
  })();
  const investLabel = f.onTrial ? "الاستثمار المتوقع بعد التجربة" : "الاستثمار (الاشتراك)";
  const investHint = f.onTrial
    ? `أنت في التجربة المجانية${f.trialEndsAt ? ` حتى ${dmy(f.trialEndsAt)}` : ""} ولا تدفع شيئًا الآن. نحسب العائد على سعر الاشتراك الشهري (${fmtSar(f.planPrice)} ر.س) لطول الفترة، لتعرف ما ستجنيه بعد التجربة.`
    : `${fmtSar(f.planPrice)} ر.س شهريًا (الاشتراك الشهري) محسوبة على طول الفترة`;
  const roiHint = `إيرادات الولاء (العملاء العائدون + الإحالات) ÷ ${f.onTrial ? "سعر الاشتراك المتوقع بعد التجربة" : "تكلفة الاشتراك"} للفترة نفسها`;
  const labels = s.chart.map((c) => c.label);
  const tips = s.chart.map((c) => c.full);

  return (
    <>
      {cardName && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-xs text-mut">
          <span className="bd bd-am max-w-full whitespace-normal break-words">البطاقة: {cardName}</span> الإحصاءات مصفّاة حسب البطاقة المختارة من الشريط العلوي.
        </p>
      )}
      {fresh !== null ? (
        <FreshStart visits={fresh} share={A.share} />
      ) : (
      <>
      <Hero title={periodTitle(range)} hero={s.hero} chart={s.chart} emptyAction={A.share} />

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Tile v={<Money v={s.kpi.gross[0]} />} l="إجمالي الإيرادات" pill={s.kpi.gross[1]} hint="كل المشتريات المسجلة عبر البطاقات خلال الفترة = إيرادات الولاء + إيرادات العملاء الجدد" />
        <Tile v={<Money v={s.kpi.loyalty[0]} />} l="إيرادات الولاء" pill={s.kpi.loyalty[1]} hint="إيرادات العملاء العائدين (الزيارة الثانية فأكثر) + إيرادات الإحالات (كل مشتريات من انضم برابط عميل آخر)" />
        <Tile v={<Money v={s.kpi.clv[0]} exact />} l="قيمة العميل على المدى الطويل" pill={s.kpi.clv[1]} hint="إجمالي المشتريات منذ البداية ÷ عدد العملاء حتى نهاية الفترة" />
        <Tile compact v={roiText} l="العائد على الاستثمار" pill={f.loyalty > 0 ? s.kpi.roi[1] : undefined} hint={roiHint} />
      </div>
      {s.visits.total > 0 && s.kpi.gross[0] === 0 && (
        // visits but no amounts: the revenue tiles stay at 0 unless the cashier records the purchase (review 2026-12-12)
        <p className="mt-2 rounded-lg bg-canvas px-3 py-2 text-xs leading-6 text-mut" data-testid="no-revenue-hint">
          تظهر الإيرادات عندما يُسجَّل مبلغ الشراء مع الختم: في الماسح اضغط «مبلغ أو تعليق»، أو فعّل «مبلغ الشراء إلزامي في الماسح» من إعدادات البطاقة.
        </p>
      )}
      <RoiBanner>
        <p>
          {f.loyalty > 0 ? (
            f.onTrial ? (
              <>
                بحسب نتائج هذه الفترة، كل ريال ستدفعه في الاشتراك بعد التجربة يعود عليك بـ <bdi className="en font-semibold">{roiNum}</bdi> {riyal} من العملاء العائدين والإحالات.
                <span className="block text-xs text-ok">أنت الآن في التجربة المجانية{f.trialEndsAt ? ` حتى ${dmy(f.trialEndsAt)}` : ""} ولا تدفع شيئًا؛ نحسب العائد على سعر الاشتراك ({fmtSar(f.planPrice)} ر.س شهريًا).</span>
              </>
            ) : (
              <>كل ريال تستثمره في صِلة يعود عليك بـ <bdi className="en font-semibold">{roiNum}</bdi> {riyal} من العملاء العائدين والإحالات خلال هذه الفترة.</>
            )
          ) : (
            "سيظهر هنا العائد على اشتراكك عندما يعود عملاؤك أو يحيلون أصدقاءهم."
          )}
        </p>
      </RoiBanner>
      </>
      )}

      {/* ---------- Finance ---------- */}
      <Section id="finance" title="المالية" open={fresh === null}>
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <div className="box">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="h2 flex flex-wrap items-center gap-2">إجمالي الإيرادات <span className="bd bd-bl"><Money v={f.gross} cur="text-[1em]" /></span></h3>
              <Pill v={f.grossPct} />
            </div>
            {f.gross > 0 ? (
              <>
                {(
                  [
                    ["إيرادات العملاء العائدين", f.returning, C.amber],
                    ["إيرادات الإحالات", f.referral, C.pink],
                    ["إيرادات العملاء الجدد", f.newOnly, C.green],
                  ] as const
                ).map(([l, v, c]) => (
                  <div key={l} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
                    <span className="flex items-center gap-2"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>
                    <b><Money v={v} cur="text-[0.9em]" /></b>
                  </div>
                ))}
                <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-canvas" role="img" aria-label="توزيع الإيرادات">
                  {([[f.returning, C.amber], [f.referral, C.pink], [f.newOnly, C.green]] as const).map(([v, c], k) => (
                    <i key={k} className="block h-full border-s-2 border-white first:border-s-0" style={{ width: `${(v / f.gross) * 100}%`, background: c }} />
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-mut">إيرادات الولاء = العملاء العائدون + الإحالات.</p>
              </>
            ) : (
              <NoData icon="coin" body="تُحتسب الإيرادات من مبلغ الشراء الذي يسجّله الموظف في الماسح مع كل زيارة." action={A.scanner} />
            )}
          </div>
          <div className="box">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="h2 flex flex-wrap items-center gap-2">إيرادات الولاء <span className="bd bd-bl"><Money v={f.loyalty} cur="text-[1em]" /></span></h3>
              <Pill v={f.loyaltyPct} />
            </div>
            {f.loyalty > 0 ? (
              <Donut
                money
                items={[
                  { label: "العملاء العائدون", value: Math.round(f.returning), color: C.amber },
                  { label: "الإحالات", value: Math.round(f.referral), color: C.pink },
                ]}
                center={fmtN(f.loyalty)}
                sub="ر.س إيرادات الولاء"
              />
            ) : (
              <NoData icon="heart" body="تظهر هنا إيرادات العملاء العائدين والإحالات. ذكّر عملاءك بالعودة بإشعار على بطاقتهم." action={A.push} />
            )}
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 lg:col-span-2">
            <Tile v={<Money v={f.investment} />} l={investLabel} hint={investHint} />
            <Tile compact v={roiText} l="العائد على الاستثمار" pill={s.kpi.roi[1]} hint={roiHint} />
            <Tile v={s.visits.total ? <Money v={f.aov} exact /> : "—"} l="متوسط قيمة الطلب" pill={s.visits.total ? f.aovPct : undefined} hint="إجمالي الإيرادات ÷ عدد الزيارات خلال الفترة" />
          </div>
        </div>
      </Section>

      {/* ---------- Visits ---------- */}
      <Section id="visits" title="الزيارات" open={fresh === null}>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Tile v={fmtN(s.visits.total)} l="كل الزيارات" pill={s.visits.totalPct} />
          <Tile v={fmtN(s.visits.newV)} l="زيارات العملاء الجدد" hint="أول زيارة على البطاقة: عميل يحمل بطاقتين يُعدّ جديدًا على كل واحدة منهما مرة" />
          <Tile v={fmtN(s.visits.repeatV)} l="زيارات العملاء العائدين" hint="الزيارة الثانية فأكثر على البطاقة نفسها" />
          <Tile v={fmtN(s.visits.referralV)} l="زيارات العملاء بالإحالة" hint="كل زيارات من انضم برابط عميل آخر (جديدة أو عائدة)" />
        </div>
        <div className="box mt-3.5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="h2">اتجاه الزيارات</h3>
            <span className="text-xs text-mut">زارك {arCount(s.visits.visitors, CUSTOMER_FORMS)} · <bdi className="en">{fmtN(s.visits.perVisitor, 1)}</bdi> زيارة لكل عميل</span>
          </div>
          {s.visits.total ? <VBars labels={labels} tips={tips} values={s.chart.map((c) => c.newV + c.repeatV)} color={C.blue} forms={VISIT_FORMS} /> : <NoData icon="clock" body="تُسجَّل الزيارة عندما يمسح الموظف بطاقة العميل." action={A.scanner} />}
        </div>
      </Section>

      {/* ---------- Performance ---------- */}
      <Section id="performance" title="الأداء">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Tile v={fmtN(s.performance.issued)} l="بطاقات صادرة" pill={s.performance.issuedPct} />
          <Tile v={fmtN(s.performance.redeemed)} l="مكافآت مصروفة" pill={s.performance.redeemedPct} />
          <Tile v={`${fmtN(s.performance.returning)}%`} l="نسبة العملاء العائدين" hint="بطاقات العملاء التي عليها زيارتان أو أكثر من كل بطاقات العملاء" />
          <Tile v={`${fmtN(s.performance.pushRate)}%`} l="تصلهم الإشعارات" hint="نسبة البطاقات التي تصلها الإشعارات: في Apple Wallet أو Google Wallet، أو سمح أصحابها بإشعارات المتصفح" />
        </div>
        <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <div className="box">
            <h3 className="h2 mb-3">قنوات تثبيت البطاقة <span className="text-xs font-normal text-mut">(<bdi className="en">{fmtN(s.performance.activeCards)}</bdi> بطاقة)</span></h3>
            {s.performance.activeCards ? <HBars rows={s.performance.channels} color={C.teal} /> : <NoData icon="card" body="تظهر هنا البطاقات المثبّتة في Apple Wallet و Google Wallet وتطبيق الويب." action={A.trial} />}
          </div>
          <div className="box">
            <h3 className="h2 mb-3">الزيارات حسب الموظف</h3>
            {s.performance.staff.length ? <HBars rows={s.performance.staff} color={C.blue} forms={VISIT_FORMS} /> : <NoData icon="mgr" body="أضف موظفيك ليظهر هنا عدد الزيارات التي سجّلها كل منهم." action={A.staff} />}
          </div>
        </div>
      </Section>

      {/* ---------- Customers ---------- */}
      <Section id="members" title="العملاء">
        {s.members.total ? (
          <>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Tile v={fmtN(s.members.total)} l="إجمالي العملاء" />
              <Tile v={fmtN(s.members.newMembers)} l="عملاء انضموا خلال الفترة" hint="بطاقات أُصدرت لعملاء جدد خلال الفترة" />
            </div>
            <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
              <div className="box">
                <h3 className="h2 mb-3">الفئات العمرية حسب الجنس</h3>
                {s.members.ageByGender.some((r) => r.m || r.f) ? <AgeGender rows={s.members.ageByGender} /> : <NoData text="لا توجد بيانات أعمار كافية بعد" icon="users" body="تظهر الفئات العمرية عندما يُدخل العملاء تاريخ ميلادهم وجنسهم عند التسجيل." action={A.form} />}
                {s.members.ageUnknown > 0 && <p className="mt-2 text-[11px] text-mut">{arCount(s.members.ageUnknown, CUSTOMER_FORMS)} بلا تاريخ ميلاد أو جنس.</p>}
              </div>
              <div className="box">
                <h3 className="h2 mb-3">الجنس</h3>
                <Donut
                  size={130}
                  items={[
                    { label: "ذكور", value: s.members.gender.m, color: C.blue },
                    { label: "إناث", value: s.members.gender.f, color: C.pink },
                    { label: "غير محدد", value: s.members.gender.u, color: C.gray },
                  ]}
                  center={fmtN(s.members.total)}
                  sub="عميل"
                />
              </div>
              <div className="box">
                <h3 className="h2 mb-2">أفضل 5 عملاء</h3>
                {s.members.top5.length ? (
                  <ol className="text-sm">
                    {s.members.top5.map((c, i) => (
                      <li key={c.id} className="flex items-center gap-2 border-b border-line py-2 last:border-0">
                        <span className="en grid h-6 w-6 shrink-0 place-items-center rounded-full bg-canvas text-xs font-bold text-navy">{i + 1}</span>
                        <Link href={`/dashboard/customers/${c.id}`} dir="auto" className="min-w-0 flex-1 truncate text-start hover:underline max-md:min-h-11 max-md:leading-[44px]">{c.name}</Link>
                        <span className="text-end text-xs text-mut"><b className="block text-sm text-ink"><Money v={c.spend} /></b>{arCount(c.visits, VISIT_FORMS)}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <NoData icon="crown" body="يظهر هنا العملاء الأعلى إنفاقًا بعد تسجيل مبالغ المشتريات." action={A.scanner} />
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="box"><NoData icon="users" text="لا يوجد عملاء بعد" body="شارك رابط بطاقتك أو اطبع ملصق رمز QR ليبدأ عملاؤك بالتسجيل." action={A.share} /></div>
        )}
      </Section>

      {/* ---------- Reputation ---------- */}
      <Section id="reputation" title="إدارة السمعة">
        {s.reputation.count ? (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            <div className="box">
              <div className="mb-3 flex flex-wrap items-end gap-3">
                <span className="kv"><bdi className="en">{fmtN(s.reputation.avg, 1)}</bdi></span>
                <span className="pb-1"><Stars n={Math.round(s.reputation.avg)} /></span>
                <span className="kl pb-1.5">من {arCount(s.reputation.count, ["تقييم واحد", "تقييمين", "تقييمات", "تقييمًا"])} خلال الفترة</span>
              </div>
              <HBars rows={s.reputation.dist.map((d) => ({ label: `${d.stars} ★`, value: d.value }))} color={C.amber} />
            </div>
            <div className="box">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="h2">أحدث التقييمات</h3>
                <Link href="/dashboard/customers/feedback" className="text-xs text-navy underline max-md:inline-flex max-md:min-h-11 max-md:items-center">كل التقييمات</Link>
              </div>
              {s.reputation.recent.map((r) => (
                <div key={r.id} className="border-b border-line py-2 text-sm last:border-0">
                  <div className="flex items-center justify-between gap-2"><b dir="auto">{r.name}</b><Stars n={r.rating} /></div>
                  <p className="text-xs text-mut">{fixTanween(r.comment) || "بدون تعليق"} · {relTime(r.at)}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="box"><NoData text="لا توجد تقييمات في هذه الفترة" body="اطلب من عملائك تقييم زيارتهم بإشعار تلقائي بعد كل ختم." action={A.review} /></div>
        )}
      </Section>

      {/* ---------- RFM ---------- */}
      <Section id="rfm" title="شرائح العملاء">
        <div className="box">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="h2">عدد العملاء في كل شريحة</h3>
            <Link href="/dashboard/settings/rfm" className="text-xs text-navy underline max-md:inline-flex max-md:min-h-11 max-md:items-center">إعدادات الشرائح</Link>
          </div>
          {s.rfm.some((r) => r.value) ? <HBars rows={s.rfm} color={C.blue} forms={CUSTOMER_FORMS} /> : <NoData icon="users" body="تتوزع الشرائح حسب عدد زيارات العملاء وتاريخ آخر زيارة." action={A.share} />}
        </div>
      </Section>

      {/* ---------- Points ---------- */}
      <Section id="points" title="تحليلات النقاط">
        {s.points.pointsEarned || s.points.pointsOutstanding || s.points.cashbackEarned || s.points.balanceOutstanding ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <Tile v={fmtN(s.points.pointsEarned)} l="نقاط مكتسبة خلال الفترة" />
            <Tile v={fmtN(s.points.pointsOutstanding)} l="نقاط قائمة لدى العملاء" />
            <Tile v={fmtN(s.points.pointHolders)} l="عملاء لديهم نقاط" />
            <Tile v={<Money v={s.points.balanceOutstanding} exact />} l="أرصدة الاسترداد النقدي والهدايا القائمة" />
          </div>
        ) : (
          <div className="box"><NoData icon="coin" body="تظهر هنا أرصدة بطاقات النقاط والاسترداد النقدي." action={A.points} /></div>
        )}
      </Section>

      {/* ---------- Referral ---------- */}
      <Section id="referral" title="تحليلات الإحالة">
        {s.referral.total ? (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="grid grid-cols-2 gap-3.5">
              <Tile v={fmtN(s.referral.inRange)} l="إحالات خلال الفترة" pill={s.referral.inRangePct} />
              <Tile v={fmtN(s.referral.total)} l="كل الإحالات" hint="كل العملاء الذين انضموا برابط عميل آخر" />
              <Tile v={fmtN(s.referral.stamps)} l="أختام مكافآت الإحالة" />
              <Tile v={<Money v={s.referral.revenue} />} l="إيرادات الإحالات" />
            </div>
            <div className="box">
              <h3 className="h2 mb-2">أكثر العملاء إحالة</h3>
              {s.referral.top.map((r, i) => (
                <div key={r.id} className="flex items-center gap-2 border-b border-line py-2 text-sm last:border-0">
                  <span className="en grid h-6 w-6 place-items-center rounded-full bg-canvas text-xs font-bold text-navy">{i + 1}</span>
                  {r.customerId ? <Link href={`/dashboard/customers/${r.customerId}`} dir="auto" className="flex-1 truncate text-start hover:underline max-md:min-h-11 max-md:leading-[44px]">{r.name}</Link> : <span dir="auto" className="flex-1 text-start">{r.name}</span>}
                  <span className="text-xs text-mut">{arCount(r.n, ["إحالة واحدة", "إحالتان", "إحالات", "إحالة"])} · {arCount(r.stamps, ["ختم واحد", "ختمان", "أختام", "ختمًا"])}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="box"><NoData icon="share" body="يحصل كل عميل على رابط شخصي يشاركه مع أصدقائه، وتُمنح المكافأة للطرفين." action={A.referral} /></div>
        )}
      </Section>

      {/* ---------- Timeline ---------- */}
      <Section id="timeline" title="الخط الزمني المباشر">
        <div className="box p-0">
          {s.timeline.length === 0 && <NoData icon="clock" text="لا توجد عمليات في هذه الفترة بعد" body="تظهر هنا كل عملية لحظة تسجيلها: إصدار بطاقة، ختم، صرف مكافأة." action={A.scanner} />}
          {s.timeline.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm last:border-0">
              <span className="flex min-w-0 items-center gap-2">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${t.kind === "redeem" ? "bg-amber-soft text-amber-700" : t.kind === "issue" ? "bg-ok-soft text-ok" : "bg-canvas text-navy"}`}>
                  <Icon name={t.kind === "redeem" ? "gift" : t.kind === "issue" ? "card" : "stamp"} size={16} />
                </span>
                <span className="min-w-0">
                  <Link href={`/dashboard/customers/${t.customerId}`} dir="auto" className="font-semibold hover:underline max-md:inline-block max-md:min-h-11 max-md:min-w-11 max-md:leading-[44px]">{t.customer}</Link> · {KIND_AR[t.kind] ?? "عملية"}
                  {t.amount ? <span className="en text-mut"> ({fmtN(t.amount, 2)})</span> : null}
                  {t.test && <span className="bd bd-am ms-1.5" title="عملية أثناء الوضع التجريبي، لا تُحتسب في الإحصاءات">تجريبية</span>}
                  <span className="block truncate text-xs text-mut">{t.card}{t.manager ? ` · ${t.manager}` : ""}</span>
                </span>
              </span>
              <span className="shrink-0 text-end text-xs text-mut">{t.purchase ? <b className="block text-ink"><Money v={t.purchase} exact /></b> : null}{relTime(t.at)}</span>
            </div>
          ))}
        </div>
        {s.timeline.length > 0 && <div className="mt-2"><Legend items={[{ label: "إصدار", color: "#16A34A" }, { label: "زيارة / ختم", color: "#0E3B43" }, { label: "صرف المكافأة", color: "#B98322" }]} /></div>}
      </Section>
    </>
  );
}

export function DashSkeleton() {
  const b = "animate-pulse rounded-[4px] bg-white border border-line";
  return (
    <div aria-busy="true" aria-label="جاري التحميل">
      <div className={`${b} h-[330px]`} />
      <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${b} h-[92px]`} />)}
      </div>
      <div className={`${b} mt-3.5 h-12`} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mt-5 flex items-center gap-3">
          <div className="h-7 w-24 animate-pulse rounded-[4px] bg-line" />
          <div className="h-px flex-1 bg-line" />
        </div>
      ))}
      <div className="mt-3 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className={`${b} h-44`} />
        <div className={`${b} h-44`} />
      </div>
    </div>
  );
}
