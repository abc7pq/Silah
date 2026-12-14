import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Brand";
import { CURRENCY, PLAN, TRIAL_DAYS, fmtPrice } from "@/config/plans";
import { CONTACT } from "@/config/contact";
import { publicOrigin } from "@/lib/publicUrl";
import { HeroWallet } from "@/components/landing/HeroWallet";
import { AccountLinks } from "@/components/landing/AccountLinks";
import hero from "@/components/landing/hero.module.css";
import { Showcase } from "@/components/landing/Showcase";
import { showcaseItems } from "@/components/landing/showcaseItems";
import { ContactBlock } from "@/components/landing/Contact";
import { Faq, FeatureCard, LandingFx, LandingModals, MobileMenu, OpenButton, Pricing } from "@/components/landing/LandingClient";
import { GiftIllo, MapIllo, NotifIllo, ReferralIllo, ReviewsIllo } from "@/components/landing/Illustrations";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** Body background sequence, one colour per block (see LANDING-SPEC v2); brand v2 palette since 2026-12-06
 *  (was cool white / blue / green / cyan / slate / red). Text colours follow automatically (LandingFx textOn).
 *  Round 21: the trust band and the second steps colour went with their sections. */
const BG = {
  hero: "#F7F3EA", // sand
  phone: "#E4EFEC", // pale mint-grey
  types: "#1F7A74", // sea: white headings 5.1:1
  tools1: "#F5E6C8",
  tools2: "#D9A441",
  tools3: "#E0A82E",
  steps: "#D6ECE7", // pale mint
  pricing: "#8FD3C8", // mint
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
    // round 21: two lines; the Hijri / Gregorian detail lives in the last bullet
    details: "تهنئة تلقائية على شاشة قفل عميلك قبل ميلاده، مع هديتك التي يستلمها عند زيارته. وعروض المناسبات جاهزة في موعدها.",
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

/** Round 21: five numbered lines (was five large cards with demos; the demos are in the «شاهد جولة سريعة» tour). */
const STEPS = [
  { title: <>أنشئ <A>بطاقتك</A> في دقائق</>, details: "اختر النوع والألوان وشعارك وشروط المكافأة، وشاهد المعاينة كما ستظهر في جوال عميلك." },
  { title: <>اطبع <A>رمز QR</A> وضعه عند الكاشير</>, details: "ملف جاهز للطباعة لحامل الطاولة أو الواجهة، يمسحه العميل بكاميرا جواله." },
  { title: <>سجّل العملاء في <A>أقل من 30 ثانية</A></>, details: "نموذج قصير بالاسم والجوال، ثم تُضاف البطاقة إلى محفظته بلمسة." },
  { title: <>امسح <A>بطاقات العملاء</A> من جوال الموظف</>, details: "تطبيق الماسح على أي جوال: امسح البطاقة، اختر عدد الأختام، وأضفها." },
  { title: <>أدر <A>قاعدة عملائك</A> من مكان واحد</>, details: "آخر زيارة والأختام والمكافآت لكل عميل، مع الشرائح والتصدير بنقرة." },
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
  // round 21: the real (manual) way to subscribe, instead of a promise to call every trial
  ["هل أحتاج إلى بطاقة ائتمان للتجربة؟", `لا. تجربة ${TRIAL_DAYS} يومًا على كل المزايا بدون بطاقة ائتمان. وحين تريد الاشتراك: من الإعدادات ← الاشتراك اختر شهري أو سنوي وأرسل الطلب، ونتواصل معك لتفعيله.`],
];

/** Structured data (round 21): who we are, and the FAQ above (one source, so the two never drift apart). */
function jsonLd() {
  const origin = publicOrigin();
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "صِلة",
      url: origin,
      logo: `${origin}/icon-512.png`,
      ...(CONTACT.email ? { email: CONTACT.email } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];
  // "<" escaped so no string can close the script element
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

const TINT = { tools: "#FFF8EB" };

export default function Landing() {
  const year = new Date().getFullYear();
  return (
    <div className="overflow-x-clip">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
      <a href="#main" className="skip-link">انتقل إلى المحتوى</a>
      <LandingFx />
      <LandingModals />

      {/* 1. promo bar: our own offer (the free first card), not a copied "30 members = free month" */}
      <aside id="promo" aria-label="بطاقتك الأولى مجانًا" className="bg-navy px-4 py-2.5 text-center text-[13px] text-white">
        نجهّز لك بطاقتك الأولى مجانًا خلال تجربتك، بألوانك وشعارك.{" "}
        <OpenButton kind="lead" className="font-semibold text-amber underline underline-offset-4 hover:text-white">اطلبها الآن</OpenButton>
      </aside>

      {/* 2. header */}
      <header className="sticky top-0 z-30 h-16 border-b border-navy/10 bg-sand/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex items-center gap-10">
            <Link href="/" title="الصفحة الرئيسية"><Logo /></Link>
            <nav aria-label="القائمة الرئيسية" className="hidden gap-7 text-[15px] text-ink md:flex">
              <a href="#types" className="lp-btn hover:text-amber-700">البطاقات</a>
              <a href="#tools" className="lp-btn hover:text-amber-700">المزايا</a>
              <a href="#pricing" className="lp-btn hover:text-amber-700">الأسعار</a>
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
          <h1 className={`${hero.rise} lp-fg mt-3 text-balance text-[33px] font-bold leading-[1.25] sm:text-[44px] md:text-[68px]`}>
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
              className="lp-btn inline-flex h-[60px] min-w-[150px] items-center justify-center rounded-[18px] bg-gradient-to-l from-amber to-amber-300 px-7 text-[17px] font-bold text-navy shadow-[0_12px_28px_rgba(217,164,65,.35)] hover:brightness-105 sm:min-w-[280px] sm:px-10"
            >
              ابدأ مجانًا
            </Link>
            <OpenButton
              kind="try"
              arg="stamp"
              label="جرّبها على جوالك: افتح بطاقة تجريبية"
              className="lp-btn grid h-[60px] place-items-center whitespace-nowrap rounded-full bg-navy px-5 text-[14px] font-semibold text-white shadow-lg hover:bg-black"
            >
              جرّبها على جوالك
            </OpenButton>
          </div>
          <p className={`${hero.rise} lp-fg-soft mt-3 text-[13px]`}>تجربة مجانية {TRIAL_DAYS} يومًا، بدون بطاقة ائتمان.</p>
        </div>
      </section>

      {/* 4-5. scroll-linked wallet stack + device tabs (phones: shown open, no pinned scroll) */}
      <HeroWallet />

      {/* 6. card types: one swipeable row on phones, four columns on wide screens */}
      <section id="types" data-bg={BG.types} className="lp-sec scroll-mt-20 px-4 py-12 md:px-6 md:py-16">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 text-center md:mb-12">
            <h2 className="reveal lp-fg text-[32px] font-bold leading-tight md:text-[52px]">بطاقة تناسب كل نشاط</h2>
            <p className="reveal lp-fg-soft mx-auto mt-3 max-w-2xl text-[16px] md:text-[19px]">
              ثمانية أنواع من البطاقات الرقمية. اختر ما يناسب عملك، وجرّب أي بطاقة على جوالك الآن.
            </p>
            <p className="reveal lp-fg-soft mt-2 text-[13px] md:hidden">اسحب لترى الأنواع الثمانية ←</p>
          </div>
          <Showcase items={showcaseItems()} />
        </div>
      </section>

      {/* 7. tools */}
      <section id="tools" className="scroll-mt-20">
        <div data-bg={BG.tools1} className="lp-sec px-4 pt-12 md:px-6 md:pt-16">
          <div className="mx-auto mb-8 max-w-6xl text-center md:mb-12">
            <h2 className="reveal lp-fg text-[32px] font-bold leading-tight md:text-[52px]">البطاقة تذكّر عميلك بك</h2>
            <p className="reveal lp-fg-soft mx-auto mt-3 max-w-2xl text-[16px] md:text-[19px]">
              خمس أدوات داخل البطاقة نفسها تعيد العميل إلى محلك: إشعار على شاشة قفله، وتقييم بعد الزيارة، وتهنئة في عيد ميلاده، ودعوة لصديقه، ورسالة حين يمرّ بقربك.
            </p>
          </div>
        </div>
        {[BG.tools1, BG.tools2, BG.tools3].map((bg, gi) => (
          <div key={bg} data-bg={bg} className={`px-4 md:px-6 ${gi === 2 ? "pb-8 md:pb-12" : ""}`}>
            <div className="mx-auto max-w-6xl space-y-4 pb-4 md:space-y-5 md:pb-5">
              {TOOLS.filter((t) => t.bg === bg).map((t, i) => (
                <FeatureCard key={i} title={t.title} details={t.details} bullets={t.bullets} illo={t.illo} bleed={"bleed" in t && !!t.bleed} demoDown={"down" in t && !!t.down} tint={TINT.tools} flip={TOOLS.indexOf(t) % 2 === 1} />
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* 8. how to start: five numbered lines + the tour */}
      <section id="start" data-bg={BG.steps} className="lp-sec scroll-mt-20 px-4 py-12 md:px-6 md:py-16">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 text-center md:mb-10">
            <h2 className="reveal lp-fg text-[32px] font-bold leading-tight md:text-[52px]">من التسجيل إلى أول ختم</h2>
            <p className="reveal lp-fg-soft mx-auto mt-3 max-w-2xl text-[16px] md:text-[19px]">خمس خطوات تفصلك عن بطاقة في جوال عميلك. لا تحتاج مطوّرًا ولا مصممًا.</p>
          </div>
          <ol className="grid gap-3 md:grid-cols-5 md:gap-4" data-testid="steps">
            {STEPS.map((s, i) => (
              <li key={i} className="reveal lp-card flex items-start gap-4 rounded-[22px] bg-mint-50 p-5 md:block" style={{ transitionDelay: `${i * 70}ms` }}>
                <span className="en grid h-9 w-9 shrink-0 place-items-center rounded-full bg-navy text-[15px] font-bold text-white">{i + 1}</span>
                <div>
                  <h3 className="text-[17px] font-bold leading-[1.6] text-navy md:mt-3">{s.title}</h3>
                  <p className="mt-1 text-[14px] leading-7 text-ink/80">{s.details}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="reveal mt-7 text-center">
            <OpenButton kind="video" className="lp-btn inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-navy shadow-md hover:bg-navy hover:text-white">
              <Icon name="play" size={16} strokeWidth={2.2} /> شاهد جولة سريعة
            </OpenButton>
          </div>
        </div>
      </section>

      {/* 9. pricing (+ the three trust lines under the card) */}
      <section id="pricing" data-bg={BG.pricing} className="lp-sec scroll-mt-20 px-4 py-12 md:px-6 md:py-16">
        <div className="mx-auto max-w-6xl">
          <Pricing />
        </div>
      </section>

      {/* 10. FAQ */}
      <section id="faq" data-bg={BG.faq} className="lp-sec scroll-mt-20 px-4 py-12 md:px-6 md:py-16">
        <div className="mx-auto max-w-3xl">
          <h2 className="reveal lp-fg mb-8 text-center text-[32px] font-bold md:text-[52px]">أسئلة شائعة</h2>
          <div className="reveal">
            <Faq items={FAQ} />
          </div>
          <p className="reveal lp-fg-soft mt-8 text-center text-[15px] leading-8">
            ما زال لديك سؤال؟{" "}
            <OpenButton kind="lead" arg="contact" className="lp-fg font-semibold underline underline-offset-4">
              اترك رقمك ونتصل بك
            </OpenButton>
          </p>
        </div>
      </section>

      {/* 11. final CTA */}
      <section data-bg={BG.cta} className="lp-sec lp-fg overflow-hidden px-4 pt-14 text-center md:pt-20">
        <p className="reveal lp-fg-soft text-[18px] md:text-[22px]">برنامج ولاء يليق بمحلك، صغيرًا كان أو كبيرًا</p>
        <div className="reveal mx-auto mt-8 h-[300px] w-full max-w-[340px] rounded-t-[56px] border-[3px] border-b-0 lp-line p-3 pb-0 md:h-[360px] md:max-w-[400px]">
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

      {/* 12. footer */}
      <footer className="relative bg-slate-100 px-4 pb-10 pt-12 text-[13px] text-slate-600 md:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col items-center justify-between gap-6 md:flex-row md:items-start">
            <div className="text-center md:text-start">
              <Logo />
              <p className="mt-3">صِلة — ولاء يقرّبك من عميلك.</p>
              <p className="mt-1">فريق سعودي.</p>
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
    </div>
  );
}
