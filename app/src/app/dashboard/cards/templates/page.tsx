import Link from "next/link";
import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { PhoneFrame, WalletPass } from "@/components/WalletPass";
import { EMPTY_STATE } from "@/lib/cardModel";
import { INDUSTRY_TEMPLATES, TEMPLATE_CATEGORIES, categoryForBusiness, templatesForBusiness } from "@/config/templates";
import { cardTypeInfo, GROUP_BADGE } from "@/config/cardTypes";

export const metadata = { title: "قوالب البطاقات — صِلة" };

const PAGE = 12;
const SAMPLE_QR = "/dashboard/cards/templates/sample-qr";

export default async function Templates({ searchParams }: { searchParams: Promise<{ cat?: string; first?: string; n?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const cat = TEMPLATE_CATEGORIES.some(([k]) => k === sp.cat) ? sp.cat! : "all";
  // the merchant's own business templates first (e.g. «مقهى» → cafe, specialty coffee …)
  const picks = templatesForBusiness(m.businessType);
  const rank = (k: string) => (picks.includes(k) ? picks.indexOf(k) : picks.length);
  const list = INDUSTRY_TEMPLATES.filter((t) => cat === "all" || t.category === cat).sort((a, b) => rank(a.key) - rank(b.key));
  const shownN = Math.min(list.length, Math.max(PAGE, Math.ceil((Number(sp.n) || PAGE) / PAGE) * PAGE));
  const shown = list.slice(0, shownN);
  const moreHref = (() => {
    const q = new URLSearchParams();
    if (cat !== "all") q.set("cat", cat);
    if (sp.first) q.set("first", "1");
    q.set("n", String(shownN + PAGE));
    return `/dashboard/cards/templates?${q.toString()}`;
  })();
  const myCat = categoryForBusiness(m.businessType);
  const catLabel = (k: string) => TEMPLATE_CATEGORIES.find(([x]) => x === k)?.[1] ?? "";
  // previews and copy use the merchant's own name ({brandName}); fallback: the template's generic business word
  const brand = m.companyName.trim();
  return (
    <Main>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">قوالب البطاقات</h1>
          <p className="sub">{INDUSTRY_TEMPLATES.length} قالبًا جاهزًا لأنشطة مختلفة. افتح أي قالب وعدّل كل شيء قبل الإصدار.</p>
        </div>
        <Link href="/dashboard/cards" className="btn btn-gh min-h-11 md:min-h-9">بطاقاتي</Link>
      </div>
      {sp.first && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber/50 bg-amber-soft/50 px-4 py-3 text-sm text-ink" role="status" data-testid="first-run-banner">
          <Icon name="bolt" size={16} className="text-amber-700" />
          <span className="min-w-0 flex-1">
            {myCat !== "all" && cat === myCat ? (
              <>اخترنا لك قوالب «{catLabel(myCat)}» لأن نشاطك «{m.businessType}». افتح أي قالب وعدّله، ثم أصدر بطاقة تجريبية على جوالك.</>
            ) : (
              <>اختر قالبًا قريبًا من نشاطك وافتحه للتعديل، ثم أصدر بطاقة تجريبية على جوالك.</>
            )}
          </span>
          {cat !== "all" && <Link href="/dashboard/cards/templates?first=1" className="inline-flex min-h-11 items-center font-semibold text-navy underline md:min-h-0">عرض كل القوالب</Link>}
        </div>
      )}
      <div className="no-scrollbar sticky top-0 z-10 -mx-1 mb-4 flex gap-2 overflow-x-auto bg-canvas px-1 py-2" id="gallery">
        {TEMPLATE_CATEGORIES.map(([k, l]) => {
          const n = k === "all" ? INDUSTRY_TEMPLATES.length : INDUSTRY_TEMPLATES.filter((t) => t.category === k).length;
          return (
            <Link key={k} href={k === "all" ? "/dashboard/cards/templates" : `/dashboard/cards/templates?cat=${k}`} scroll={false} className={`chip min-h-11 md:min-h-8 ${cat === k ? "chip-on" : ""}`} aria-current={cat === k ? "page" : undefined}>
              {l} <span className="en opacity-70">{n}</span>
            </Link>
          );
        })}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
        <div className="order-last flex flex-col md:order-none">
          <div className="grid h-[370px] place-items-center rounded-[28px] border-2 border-dashed border-slate-300 bg-white text-center text-mut">
            <div className="px-4">
              <span className="mx-auto grid place-items-center"><Icon name="plus" size={34} /></span>
              <div className="my-2.5 font-semibold text-navy">إنشاء بطاقة</div>
              <div className="grid gap-2">
                <a href="#gallery" className="btn min-h-11 md:min-h-9">من قالب</a>
                <Link href="/dashboard/cards/new" className="btn btn-gh min-h-11 md:min-h-9">من الصفر</Link>
              </div>
              <p className="sub mx-auto mt-2.5 max-w-[150px]">اختر قالبًا جاهزًا من القائمة أو صمّم بطاقتك من الصفر</p>
            </div>
          </div>
        </div>
        {shown.map((t) => {
          const cfg = t.build(brand);
          const type = cardTypeInfo(t.type);
          return (
            <div key={t.key} className="group flex flex-col" data-template={t.key} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 440px" }}>
              <div className="mx-auto h-[370px] w-[180px] overflow-hidden">
                <div className="pointer-events-none w-[280px] origin-top-right scale-[0.643]">
                  <div>
                    <PhoneFrame width={280}>
                      <WalletPass cfg={cfg} brand={brand || t.business} qr={SAMPLE_QR} state={{ ...EMPTY_STATE, stamps: 3, points: 240, balance: 35, totalSpend: 900, visits: 3 }} />
                    </PhoneFrame>
                  </div>
                </div>
              </div>
              <div className="mt-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {/* the business name wraps instead of truncating («محمصة قهوة مختصة» was cut to «محمصة قهوة…»); the badge gets its own line */}
                  <b className="block text-[13.5px] leading-snug text-navy">{t.business}</b>
                  {picks.includes(t.key) && <span className="bd bd-am mt-0.5 inline-block">يناسب نشاطك</span>}
                  <span className="kl line-clamp-2 block leading-snug">{t.title}</span>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${GROUP_BADGE[type.group].cls}`}>{type.name}</span>
                </div>
                <Link href={`/dashboard/cards/new?template=${t.key}`} className="btn min-h-11 min-w-11 shrink-0 px-3 py-1.5 text-xs md:min-h-8 md:min-w-0" data-open={t.key} aria-label={`فتح قالب ${t.business}: ${t.title}`}>فتح</Link>
              </div>
            </div>
          );
        })}
      </div>
      {list.length === 0 && <p className="py-10 text-center text-sm text-mut">لا توجد قوالب في هذا التصنيف.</p>}
      {list.length > 0 && (
        <div className="mt-6 flex flex-col items-center gap-2 text-sm text-mut" data-testid="templates-more">
          <span>عرض <bdi className="en">{shown.length}</bdi> من <bdi className="en">{list.length}</bdi> قالبًا</span>
          {shownN < list.length && (
            <Link href={moreHref} scroll={false} className="btn btn-white min-h-11 md:min-h-9" data-testid="templates-more-link">
              عرض المزيد
            </Link>
          )}
        </div>
      )}
    </Main>
  );
}
