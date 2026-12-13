import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Brand";
import { CURRENCY, PLAN, TRIAL_DAYS, fmtPrice } from "@/config/plans";
import { HeroWallet } from "@/components/landing/HeroWallet";
import { AccountLinks } from "@/components/landing/AccountLinks";
import hero from "@/components/landing/hero.module.css";
import { Showcase } from "@/components/landing/Showcase";
import { ContactBlock } from "@/components/landing/Contact";
import { ExpandCard, Faq, LandingFx, LandingModals, LeadBar, MobileMenu, OpenButton, Pricing } from "@/components/landing/LandingClient";
import {
  CrmIllo,
  GiftIllo,
  LaptopIllo,
  MapIllo,
  NotifIllo,
  PosterIllo,
  ReferralIllo,
  ReviewsIllo,
  ScannerIllo,
  SignupIllo,
  TrustCards,
  TRUST_BENEFITS,
} from "@/components/landing/Illustrations";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** Body background sequence, one colour per block (see LANDING-SPEC v2); brand v2 palette since 2026-12-06
 *  (was cool white / blue / green / cyan / slate / red). Text colours follow automatically (LandingFx textOn). */
const BG = {
  hero: "#F7F3EA", // sand
  phone: "#E4EFEC", // pale mint-grey
  types: "#1F7A74", // sea: white headings 5.1:1
  trust: "#F7F3EA", // sand around the deep-teal trust panel (was slate #2B3A52)
  tools1: "#F5E6C8",
  tools2: "#D9A441",
  tools3: "#E0A82E",
  pricing: "#8FD3C8", // mint
  steps1: "#D6ECE7", // pale mint
  steps2: "#1F7A74", // sea
  faq: "#F7F3EA", // sand, before the teal CTA
  cta: "#0E3B43",
};

const A = ({ children }: { children: React.ReactNode }) => <em className="lp-acc">{children}</em>;

const TOOLS = [
  {
    title: <>أرسل <A>إشعارات مجانية</A> تصل إلى شاشة القفل</>,
    details: "عروضك وأخبارك تظهر مباشرة على شاشة قفل جوال العميل، بلا تكلفة رسائل نصية وبلا تطبيق. اختر الشريحة والتوقيت، ونحن نوصلها.",
    bullets: ["مجانية وبلا حدود", "جدولة مسبقة أو إرسال فوري", "لكل العملاء أو لشريحة منهم"],
    illo: <NotifIllo />,
    bg: BG.tools1,
  },
  {
    title: <>اجمع <A>تقييمات أكثر</A> وحافظ على سمعتك</>,
    details: "بعد الزيارة يظهر لعميلك مربع تقييم داخل بطاقته، ومعه رابط صفحتك على خرائط Google ليكتب تقييمه العام. وتصلك كل التقييمات والملاحظات في لوحة التحكم لتعالجها بهدوء.",
    bullets: ["مربع تقييم داخل البطاقة بعد الزيارة", "طلب تقييم تلقائي بإشعار", "رابط صفحتك على خرائط Google بضغطة"],
    illo: <ReviewsIllo />,
    bleed: true,
    down: true, // this demo comes down into place instead of rising
    bg: BG.tools1,
  },
  {
    title: <><A>تهنئة عيد الميلاد</A> والمناسبات تصل في موعدها</>,
    details: "تهنئة تلقائية على شاشة قفل العميل قبل يوم الميلاد بأيام، تذكر فيها هديتك التي يستلمها عند زيارته، لتكون أول من يتذكّر عميلك ويدعوه للزيارة. وعروض المناسبات جاهزة في موعدها: رمضان والعيدان بتاريخها الهجري (تقويم أم القرى)، واليوم الوطني ويوم التأسيس بتاريخهما الميلادي.",
    bullets: ["تُرسل تلقائيًا كل عام", "نص التهنئة والهدية تحددهما أنت", "تاريخ الميلاد من نموذج التسجيل", "عروض المناسبات السعودية في موعدها"],
    illo: <GiftIllo />,
    bg: BG.tools2,
  },
  {
    title: <>عملاؤك <A>يجلبون عملاء جدد</A></>,
    details: "لكل عميل رابط ورمز QR شخصي يشاركه مع أصدقائه، ويحصل الطرفان على مكافأة بعد أول زيارة للصديق.",
    bullets: ["رابط ورمز QR لكل عميل", "مكافأة للطرفين تحددها أنت", "تتبّع من دعا من"],
    illo: <ReferralIllo />,
    bleed: true,
    bg: BG.tools2,
  },
  {
    title: <><A>إشعار ذكي</A> حين يمرّ عميلك بقربك</>,
    details: "عندما يقترب العميل من فرعك تظهر بطاقتك على شاشة القفل مع رسالة مناسبة للحظة، دون إزعاج أو تكرار.",
    bullets: ["حتى 10 فروع على البطاقة الواحدة", "رسالة مخصصة لكل فرع على iPhone", "يعمل بلا تطبيق إضافي"],
    illo: <MapIllo />,
    bg: BG.tools3,
  },
];

const STEPS = [
  {
    title: <>أنشئ <A>بطاقتك</A> في دقائق</>,
    details: "اختر نوع البطاقة وألوانها وشعارك وشروط المكافأة من لوحة التحكم، وشاهد المعاينة مباشرة كما ستظهر في جوال عميلك.",
    illo: <LaptopIllo />,
    bg: BG.steps1,
  },
  {
    title: <>اطبع <A>رمز QR</A> وضعه عند الكاشير</>,
    details: "ملف جاهز للطباعة بمقاس حامل الطاولة أو ملصق الواجهة. يمسحه العميل بكاميرا جواله مباشرة.",
    illo: <PosterIllo />,
    bg: BG.steps1,
  },
  {
    title: <>سجّل العملاء في <A>أقل من 30 ثانية</A></>,
    details: "نموذج قصير بالاسم والجوال، ثم تُضاف البطاقة إلى محفظة العميل بلمسة واحدة.",
    illo: <SignupIllo />,
    bleed: true,
    bg: BG.steps2,
  },
  {
    title: <>امسح <A>بطاقات العملاء</A> من جوال الموظف</>,
    details: "تطبيق الماسح يعمل على أي جوال: امسح البطاقة، اختر عدد الأختام، ثم أضفها. ويرى العميل التحديث فورًا.",
    illo: <ScannerIllo />,
    bleed: true,
    bg: BG.steps2,
  },
  {
    title: <>أدر <A>قاعدة عملائك</A> من مكان واحد</>,
    details: "قائمة عملاء كاملة مع آخر زيارة وعدد الأختام والمكافآت، وتقسيم للشرائح وتصدير بنقرة.",
    illo: <CrmIllo />,
    bg: BG.steps2,
  },
];

// Written for a Saudi shop owner's actual questions (not a translation of anyone's FAQ).
const FAQ: [string, string][] = [
  ["عميلي لا يحب تحميل التطبيقات. هل سيستخدمها؟", "لا يحتاج إلى أي تطبيق. يمسح رمز QR عند الكاشير ويكتب اسمه وجواله، فتُحفظ البطاقة في محفظة جواله أو على شاشته الرئيسية. الأختام والمكافآت تتحدّث أمامه فورًا."],
  ["كيف يضيف الموظف الأختام وقت الزحمة؟", "من تطبيق الماسح على أي جوال: يمسح بطاقة العميل أو يبحث برقم جواله، ثم يختار عدد الأختام ويضغط «إضافة». ثوانٍ قليلة، ولكل موظف حسابه الخاص وصلاحياته."],
  ["هل تناسب صِلة محلي الصغير، أم هي للسلاسل فقط؟", "تناسب الاثنين. تبدأ بفرع واحد وبطاقة واحدة، وتضيف الفروع والموظفين والبطاقات حين تكبر، بنفس السعر وبلا حدود."],
  ["كم السعر؟", `باقة واحدة فيها كل المزايا بلا حدود: ${fmtPrice(PLAN.priceMonthly)} ${CURRENCY} شهريًا، أو ${fmtPrice(PLAN.priceYearly)} ${CURRENCY} سنويًا. السعر نهائي، ولا ميزة مقفلة ولا باقة أعلى.`],
  ["ماذا عن بيانات عملائي؟", "بيانات عملائك ملكك: تُصدّرها متى شئت، ولا نستخدمها لأي غرض آخر. نموذج الانضمام يطلب موافقة صريحة على الخصوصية والتسويق كما يشترط نظام حماية البيانات الشخصية."],
  ["هل أستطيع نقل عملائي من بطاقة ورقية أو برنامج آخر؟", "نعم. استورد قائمة عملائك (الاسم والجوال والبريد وتاريخ الميلاد) من ملف CSV تحفظه من Excel بضغطة، ثم شارك معهم رابط الانضمام أو رمز QR ليثبّتوا بطاقتهم الجديدة. وأرصدتهم السابقة تضيفها من ملف كل عميل."],
  ["كم يستغرق إطلاق البطاقة؟", "التسجيل وتصميم البطاقة وطباعة رمز QR تستغرق نحو ربع ساعة. وإن شئت، نجهّز لك بطاقتك الأولى بألوانك وشعارك مجانًا خلال التجربة."],
  ["هل أحتاج إلى بطاقة ائتمان للتجربة؟", `لا. تجربة ${TRIAL_DAYS} يومًا على كل المزايا بدون بطاقة ائتمان. وقبل نهاية التجربة نتواصل معك لتختار الاشتراك الشهري أو السنوي.`],
];

const TINT = { tools: "#FFF8EB", steps: "#EEF6F3" };

export default function Landing() {
  const year = new Date().getFullYear();
  return (
    <div className="overflow-x-clip">
      <a href="#main" className="skip-link">انتقل إلى المحتوى</a>
      <LandingFx />
      <LandingModals />

      {/* 1. promo bar: our own offer (the free first card), not a copied "30 members = free month" */}
      <aside id="promo" aria-label="بطاقتك الأولى مجانًا" className="bg-navy px-4 py-2.5 text-center text-[13px] text-white">
        نجهّز لك بطاقتك الأولى مجانًا خلال تجربتك، بألوانك وشعارك.{" "}
        <OpenButton kind="lead" className="font-semibold text-amber underline underline-offset-4 hover:text-white">اطلبها الآن</OpenButton>
      </aside>

      {/* 2. header */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#0E3B43]/10 bg-[#F7F3EA]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex items-center gap-10">
            <Link href="/" title="الصفحة الرئيسية"><Logo /></Link>
            <nav aria-label="القائمة الرئيسية" className="hidden gap-7 text-[15px] text-ink md:flex">
              <a href="#types" className="lp-btn hover:text-amber-700">المنتج</a>
              <a href="#pricing" className="lp-btn hover:text-amber-700">الأسعار</a>
              <OpenButton kind="try" arg="stamp" className="lp-btn hover:text-amber-700">عرض تجريبي</OpenButton>
              <a href="#faq" className="lp-btn hover:text-amber-700">الأسئلة</a>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-[14px] md:gap-4">
            <AccountLinks
              loginClass="lp-btn font-medium text-ink hover:text-amber-700"
              startClass="lp-btn whitespace-nowrap rounded-full border-[1.5px] border-navy px-4 py-2 font-semibold text-navy hover:bg-navy hover:text-white"
            />
            <MobileMenu />
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">

      {/* 3. hero */}
      <section data-bg={BG.hero} className="px-4 pb-6 pt-12 text-center md:pt-16">
        <div className="mx-auto max-w-4xl">
          <div className={`${hero.rise} lp-fg-soft text-[15px] font-medium`}>برنامج ولاء رقمي</div>
          <h1 className={`${hero.rise} lp-fg mt-3 text-[33px] font-bold leading-[1.25] sm:text-[44px] md:text-[68px]`}>
            حوّل زوّارك إلى عملاء دائمين
            <span className="lp-fg-soft block font-light">ببطاقات ولاء رقمية</span>
          </h1>
          {/* the owner's choice (2026-12-08): the same two results headline as the reference site, "up to" figures */}
          <div className={`${hero.rise} mx-auto mt-8 grid max-w-md grid-cols-2 gap-6`}>
            <div>
              <span className="lp-fg-soft text-[13px]">حتى</span>
              <b className="lp-grad-1 en block text-[48px] font-extrabold leading-tight md:text-[64px]" dir="ltr">2x</b>
              <span className="lp-fg-soft text-[14px]">عملاء يعودون إليك</span>
            </div>
            <div>
              <span className="lp-fg-soft text-[13px]">حتى</span>
              <b className="lp-grad-2 en block text-[48px] font-extrabold leading-tight md:text-[64px]" dir="ltr">30%</b>
              <span className="lp-fg-soft text-[14px]">زيادة في الإيرادات</span>
            </div>
          </div>
          <div className={`${hero.rise} mt-9 flex items-center justify-center gap-3`}>
            <Link
              href="/signup"
              className="lp-btn inline-flex h-[60px] min-w-[180px] items-center justify-center rounded-[18px] bg-gradient-to-l from-amber to-[#E8C27A] px-8 text-[17px] font-bold text-navy shadow-[0_12px_28px_rgba(217,164,65,.35)] hover:brightness-105 sm:min-w-[280px] sm:px-10"
            >
              ابدأ مجانًا
            </Link>
            <OpenButton
              kind="try"
              arg="stamp"
              label="عرض تجريبي: جرّب بطاقة تجريبية على جوالك"
              className="lp-btn grid h-[60px] place-items-center whitespace-nowrap rounded-full bg-navy px-5 text-[14px] font-semibold text-white shadow-lg hover:bg-black"
            >
              عرض تجريبي
            </OpenButton>
          </div>
          <p className={`${hero.rise} lp-fg-soft mt-3 text-[13px]`}>تجربة مجانية {TRIAL_DAYS} يومًا، بدون بطاقة ائتمان.</p>
        </div>
      </section>

      {/* 4-5. scroll-linked wallet stack + device tabs */}
      <HeroWallet />

      {/* 6. card types */}
      <section id="types" data-bg={BG.types} className="lp-sec scroll-mt-20 px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 text-center md:mb-14">
            <h2 className="reveal lp-fg text-[34px] font-bold leading-tight md:text-[52px]">بطاقة تناسب كل نشاط</h2>
            <p className="reveal lp-fg-soft mx-auto mt-3 max-w-2xl text-[16px] md:text-[19px]">
              ثمانية أنواع من البطاقات الرقمية. اختر ما يناسب عملك، وجرّب أي بطاقة على جوالك الآن.
            </p>
          </div>
          <Showcase />
        </div>
      </section>

      {/* 7. trust band (brand v2): deep-teal panel, copy + six product benefits + CTA beside six sample merchant cards */}
      <section id="trust" data-bg={BG.trust} className="lp-sec px-4 py-12 md:px-6 md:py-16">
        <div className="tc-band reveal mx-auto grid max-w-6xl items-center gap-10 rounded-[28px] p-6 md:p-10 xl:grid-cols-2 xl:gap-12">
          <div>
            {/* only what is true before launch (L9): who it is built for, no customer claims */}
            <p className="text-[13px] font-semibold text-[#E8C27A] md:text-[14px]">لكل نشاط تجاري في المملكة</p>
            <h2 className="mt-2 text-[28px] font-bold leading-snug text-white md:text-[40px]">حوّل كل زيارة إلى سبب للعودة.</h2>
            <p className="mt-3 text-[15px] leading-7 text-white/85 md:text-[16px] md:leading-8">
              نظام ولاء رقمي صُمّم للأنشطة التجارية في المملكة، يحوّل الزوار إلى عملاء دائمين، من أول ختم حتى المكافأة.
            </p>
            <p className="mt-2 text-[13px] text-white/65">للمقاهي والمخابز والمطاعم والصالونات والأندية ومتاجر الورد.</p>
            <ul className="tc-benefits mt-5">
              {TRUST_BENEFITS.map((b) => (
                <li key={b.icon}>
                  <Icon name={b.icon} size={18} />
                  <span>{b.label}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:gap-5">
              <Link href="/signup" className="lp-btn rounded-full bg-amber px-7 py-3 text-center text-[15px] font-bold text-navy hover:bg-[#E8C27A]">
                أنشئ برنامج ولاء لمتجرك
              </Link>
              <a href="#types" className="text-center text-[14px] font-semibold text-white/85 underline decoration-white/35 underline-offset-4 hover:text-white">
                شاهد أمثلة البطاقات
              </a>
            </div>
          </div>
          <TrustCards />
        </div>
      </section>

      {/* 8. tools */}
      <section id="tools" className="scroll-mt-20">
        <div data-bg={BG.tools1} className="lp-sec px-4 pt-20 md:px-6 md:pt-28">
          <div className="mx-auto mb-10 max-w-6xl text-center md:mb-14">
            <h2 className="reveal lp-fg text-[34px] font-bold leading-tight md:text-[52px]">البطاقة تذكّر عميلك بك</h2>
            <p className="reveal lp-fg-soft mx-auto mt-3 max-w-2xl text-[16px] md:text-[19px]">
              خمس أدوات داخل البطاقة نفسها تعيد العميل إلى محلك: إشعار على شاشة قفله، وتقييم بعد الزيارة، وتهنئة في عيد ميلاده، ودعوة لصديقه، ورسالة حين يمرّ بقربك.
            </p>
          </div>
        </div>
        {[BG.tools1, BG.tools2, BG.tools3].map((bg, gi) => (
          <div key={bg} data-bg={bg} className={`px-4 md:px-6 ${gi === 2 ? "pb-12 md:pb-16" : ""}`}>
            <div className="mx-auto max-w-6xl space-y-5 pb-5">
              {TOOLS.filter((t) => t.bg === bg).map((t, i) => (
                <ExpandCard key={i} title={t.title} details={t.details} bullets={t.bullets} illo={t.illo} bleed={"bleed" in t && !!t.bleed} demoDown={"down" in t && !!t.down} tint={TINT.tools} flip={TOOLS.indexOf(t) % 2 === 1} />
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* 9. pricing */}
      <section id="pricing" data-bg={BG.pricing} className="lp-sec scroll-mt-20 px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <Pricing />
        </div>
      </section>

      {/* 10. how to start */}
      <section id="start" className="scroll-mt-20">
        <div data-bg={BG.steps1} className="lp-sec px-4 pt-20 md:px-6 md:pt-28">
          <div className="mx-auto mb-10 max-w-6xl text-center md:mb-14">
            <h2 className="reveal lp-fg text-[34px] font-bold leading-tight md:text-[52px]">من التسجيل إلى أول ختم</h2>
            <p className="reveal lp-fg-soft mx-auto mt-3 max-w-2xl text-[16px] md:text-[19px]">خمس خطوات تفصلك عن بطاقة في جوال عميلك. لا تحتاج مطوّرًا ولا مصممًا.</p>
            <div className="reveal mt-6">
              <OpenButton kind="video" className="lp-btn inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-navy shadow-md hover:bg-navy hover:text-white">
                <Icon name="play" size={16} strokeWidth={2.2} /> شاهد جولة سريعة
              </OpenButton>
            </div>
          </div>
        </div>
        {[BG.steps1, BG.steps2].map((bg, gi) => (
          <div key={bg} data-bg={bg} className={`px-4 md:px-6 ${gi === 1 ? "pb-20 md:pb-28" : ""}`}>
            <div className="mx-auto max-w-6xl space-y-5 pb-5">
              {STEPS.filter((s) => s.bg === bg).map((s) => {
                const n = STEPS.indexOf(s);
                return <ExpandCard key={n} eyebrow={`الخطوة ${n + 1}`} title={s.title} details={s.details} illo={s.illo} bleed={"bleed" in s && !!s.bleed} tint={TINT.steps} flip={n % 2 === 1} />;
              })}
            </div>
          </div>
        ))}
      </section>

      {/* 11. FAQ */}
      <section id="faq" data-bg={BG.faq} className="lp-sec scroll-mt-20 px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-3xl">
          <h2 className="reveal lp-fg mb-8 text-center text-[34px] font-bold md:text-[52px]">أسئلة شائعة</h2>
          <div className="reveal">
            <Faq items={FAQ} />
          </div>
          <p className="reveal lp-fg-soft mt-8 text-center text-[15px] leading-8">
            ما زال لديك سؤال؟{" "}
            <a href="#contact" className="lp-fg font-semibold underline underline-offset-4">تواصل معنا</a>
            <br />
            أو{" "}
            <OpenButton kind="lead" className="lp-fg font-semibold underline underline-offset-4">
              اطلب بطاقتك الأولى مجهّزة مجانًا
            </OpenButton>
          </p>
        </div>
      </section>

      {/* 12. final CTA */}
      <section data-bg={BG.cta} className="lp-sec lp-fg overflow-hidden px-4 pt-20 text-center md:pt-28">
        <p className="reveal lp-fg-soft text-[18px] md:text-[22px]">برنامج ولاء يليق بمحلك، صغيرًا كان أو كبيرًا</p>
        <div className="reveal mx-auto mt-10 h-[340px] w-full max-w-[340px] rounded-t-[56px] border-[3px] border-b-0 lp-line p-3 pb-0 md:h-[400px] md:max-w-[400px]">
          <div className="relative h-full rounded-t-[44px] border border-b-0 lp-line">
            <span className="absolute left-1/2 top-4 h-[26px] w-[96px] -translate-x-1/2 rounded-full border lp-line" />
            <div className="flex h-full flex-col items-center justify-center px-4">
              <h2 className="lp-fg text-[46px] font-bold leading-tight md:text-[60px]">ابدأ مجانًا.</h2>
              <p className="lp-fg-soft mt-2 text-[14px]">{TRIAL_DAYS} يومًا على كل المزايا، بدون بطاقة ائتمان.</p>
              <Link href="/signup" className="lp-btn mt-7 rounded-full bg-amber px-10 py-3.5 text-[16px] font-bold text-navy hover:bg-white">
                ابدأ مجانًا
              </Link>
            </div>
          </div>
        </div>
      </section>

      </main>

      {/* 13. footer */}
      <footer className="relative bg-[#F1F5F9] px-4 pb-28 pt-12 md:pb-10 text-[13px] text-slate-600 md:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col items-center justify-between gap-6 md:flex-row md:items-start">
            <div className="text-center md:text-start">
              <Logo />
              <p className="mt-3">صِلة — ولاء يقرّبك من عميلك.</p>
              <p className="mt-1">الرياض، المملكة العربية السعودية</p>
            </div>
            <ContactBlock />
            <nav aria-label="روابط الموقع" className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-[14px] text-ink">
              <Link href="/privacy" className="lp-btn hover:text-amber-700">الخصوصية</Link>
              <Link href="/terms" className="lp-btn hover:text-amber-700">شروط الاستخدام</Link>
              <Link href="/data-protection" className="lp-btn hover:text-amber-700">حماية البيانات</Link>
              <Link href="/login" className="lp-btn hover:text-amber-700">دخول التاجر</Link>
            </nav>
          </div>
          {/* no payment-method badges until billing is live (L9) */}
          <p className="mt-8 text-center">© {year} صِلة. جميع الحقوق محفوظة.</p>
        </div>
      </footer>

      {/* 14. mobile lead bar */}
      <LeadBar />
    </div>
  );
}
