import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { PhoneFrame, WalletPass } from "@/components/WalletPass";
import { configFromRow, EMPTY_STATE, initialState, validateConfig } from "@/lib/cardModel";
import { CardActions } from "@/components/dash/CardActions";
import { RefreshOnReturn } from "@/components/dash/RefreshOnReturn";
import { arCount } from "@/components/dashboard/plural";
import { EmptyState } from "@/components/ui/States";
import { devProbe } from "@/lib/devProbe";

/** Card status → chip. A non-active card is in test mode (up to TEST_LIMIT customer cards). */
const STATUS: Record<string, [string, string]> = {
  active: ["نشطة", "bd-ok"],
  inactive: ["تجريبية", "bd-am"],
  paused: ["موقوفة", "bd-gr"],
};
const TEST_LIMIT = 10; // same limit as the issue page / API

export default async function Cards({ searchParams }: { searchParams: Promise<{ templates?: string; activate?: string }> }) {
  const m = await requireMerchant();
  await devProbe("cards");
  const sp = await searchParams;
  if (sp.templates) redirect("/dashboard/cards/templates");
  const cards = await db.card.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" }, include: { _count: { select: { customerCards: true } } } });
  const testTx = await Promise.all(cards.map((c) => db.transaction.count({ where: { test: true, customerCard: { cardId: c.id } } })));
  const active = cards.filter((c) => c.status === "active").length;

  return (
    <Main>
      <RefreshOnReturn />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="h1">البطاقات</h1>
          <p className="sub">بطاقات نشطة: {active}. أنشئ ما تحتاج من البطاقات، بلا حدود.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/cards/templates" className="btn btn-gh min-h-11 md:min-h-9">القوالب</Link>
          <Link href="/dashboard/cards/new" className="btn min-h-11 md:min-h-9">إنشاء بطاقة</Link>
        </div>
      </div>
      {cards.length === 0 ? (
        <EmptyState
          icon="card"
          testId="cards-empty"
          title="لا توجد بطاقات بعد"
          body="بطاقة الولاء هي ما يضيفه عملاؤك إلى محفظة الجوال ويجمعون عليه الأختام والمكافآت. ابدأ من قالب جاهز يناسب نشاطك وعدّله في دقائق."
          action={{ href: "/dashboard/cards/templates", label: "اختر قالبًا لبطاقتك الأولى", icon: "plus" }}
        />
      ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">
        {cards.map((c, k) => {
          const cfg = configFromRow(c);
          const [label, tone] = STATUS[c.status] ?? STATUS.inactive;
          const issued = c._count.customerCards;
          const issues = Object.values(validateConfig({ ...cfg, info: { ...cfg.info, companyName: cfg.info.companyName || m.companyName } }));
          const noReward =
            (cfg.type === "stamp" && !cfg.settings.rewardTiers.some((t) => t.name.trim())) || (cfg.type === "reward" && !cfg.settings.rewards.some((r) => r.name.trim()));
          return (
            <article key={c.id} className="box flex min-w-0 flex-col" data-card={c.id} aria-labelledby={`card-${c.id}`}>
              <div className="flex items-start justify-between gap-2">
                <h2 id={`card-${c.id}`} className="h2 line-clamp-2 min-w-0 break-words text-[15px] leading-snug" title={c.name}>{c.name}</h2>
                <span className={`bd ${tone} shrink-0`} data-testid="card-status">● {label}</span>
              </div>
              <p className="kl mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{issued ? <>بطاقات العملاء: <b className="en text-ink">{issued}</b></> : "لم تصدر لأي عميل بعد"}</span>
                {c.status === "paused" && <span className="bd bd-am" data-testid="paused-note">موقوفة مؤقتًا: لا تُصدر بطاقات جديدة</span>}
                {c.status === "inactive" && (
                  <span className={`bd ${issued >= TEST_LIMIT ? "bd-red" : "bd-gr"}`} data-testid="test-count">
                    <span className="en">{Math.min(issued, TEST_LIMIT)}</span> من <span className="en">{TEST_LIMIT}</span> تجريبية
                  </span>
                )}
                {testTx[k] > 0 && <span>· {arCount(testTx[k], ["عملية تجريبية واحدة", "عمليتان تجريبيتان", "عمليات تجريبية", "عملية تجريبية"])}</span>}
              </p>
              {noReward && (
                <p className="mt-2 rounded-lg bg-amber-soft px-3 py-2 text-xs text-amber-800">
                  لم تُضف أي مكافأة لهذه البطاقة بعد، لذلك لا يمكن تفعيلها. <Link href={`/dashboard/cards/${c.id}/edit?step=settings`} className="font-semibold underline">أضف مكافأة</Link>
                </p>
              )}
              <div className="relative mx-auto mt-3 h-[404px] w-[196px] overflow-hidden" aria-hidden="true">
                <div className="pointer-events-none w-[280px] origin-top-right scale-[0.7]">
                  <PhoneFrame width={280}>
                    <WalletPass cfg={cfg} brand={cfg.info.companyName || m.companyName} state={{ ...EMPTY_STATE, ...initialState(cfg) }} />
                  </PhoneFrame>
                </div>
              </div>
              <p className="kl mt-1 text-center">معاينة: كما تظهر لعميل جديد</p>
              <div className="mt-auto">
                <CardActions id={c.id} slug={c.slug} name={c.name} status={c.status} customers={issued} testTx={testTx[k]} incomplete={issues} autoActivate={sp.activate === c.id} />
              </div>
            </article>
          );
        })}
        <div className="grid min-h-[300px] place-items-center rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center text-mut">
          <div>
            <span className="mx-auto grid place-items-center"><Icon name="plus" size={34} /></span>
            <div className="my-2.5 font-semibold text-navy">{cards.length ? "إنشاء بطاقة أخرى" : "أنشئ بطاقتك الأولى"}</div>
            <div className="grid gap-2">
              <Link href="/dashboard/cards/templates" className="btn min-h-11 md:min-h-9">من قالب</Link>
              <Link href="/dashboard/cards/new" className="btn btn-gh min-h-11 md:min-h-9">من الصفر</Link>
            </div>
            <p className="sub mx-auto mt-2.5 max-w-[200px]">اختر قالبًا جاهزًا حسب نشاطك أو صمّم بطاقتك من الصفر</p>
          </div>
        </div>
      </div>
      )}
    </Main>
  );
}
