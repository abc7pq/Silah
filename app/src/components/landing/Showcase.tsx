"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { PhoneFrame, WalletPass } from "@/components/WalletPass";
import { CARD_TYPES, GROUP_BADGE } from "@/config/cardTypes";
import { TEMPLATES } from "@/config/templates";
import { SAMPLE_BRAND, SAMPLE_LOGO, SAMPLE_STATE } from "@/config/samples";
import { EMPTY_STATE, type CardState } from "@/lib/cardModel";
import { openLanding } from "./events";

export const TYPE_BULLETS: Record<string, [string, string, string]> = {
  stamp: ["ختم مع كل زيارة أو مبلغ شراء تحدده", "مكافأة تلقائية عند اكتمال الأختام", "تذكير لطيف حين يقترب العميل من مكافأته"],
  reward: ["نقاط مقابل كل ريال ينفقه العميل", "قائمة مكافآت بتكلفة نقاط مختلفة", "نقاط مضاعفة في أوقات الهدوء"],
  membership: ["عضوية بمدة محددة تجدّدها من الماسح", "تاريخ الانتهاء ظاهر على البطاقة", "حالة العضوية واضحة للعميل والموظف"],
  discount: ["خصم يرتفع مع مجموع المشتريات", "مستويات خصم تحددها بنفسك", "العميل يرى نسبته الحالية دائمًا"],
  cashback: ["نسبة من كل شراء تعود رصيدًا", "الرصيد يُستخدم في الزيارة القادمة", "سبب واضح ليعود العميل إليك"],
  coupon: ["عرض لمرة واحدة لجذب عملاء جدد", "يُوزّع برمز QR أو رابط إعلان", "يُستخدم مرة واحدة ثم يُغلق تلقائيًا"],
  multipass: ["باقة زيارات مدفوعة مسبقًا", "تُخصم زيارة مع كل مسح", "الزيارات المتبقية ظاهرة على البطاقة"],
  gift: ["رصيد مدفوع مسبقًا يُهدى لمن تحب", "تصل إلى الجوال في ثوانٍ مع رسالة إهداء", "يُخصم من الرصيد مع كل شراء"],
};

// One example business per type (config/samples.ts): the same brand, logo and numbers the seed's showcase cards use.
const ITEMS = CARD_TYPES.map((t) => {
  const tpl = TEMPLATES.find((x) => x.type === t.id);
  const cfg = tpl ? tpl.build(SAMPLE_BRAND[t.id]) : null;
  if (cfg) {
    cfg.info.companyName = SAMPLE_BRAND[t.id];
    cfg.design.logo = SAMPLE_LOGO[t.id];
    // the shorter PDF417 code real Wallet store cards use (QR stays the default for merchants)
    cfg.settings.barcode = "pdf417";
  }
  return { t, cfg, st: { ...EMPTY_STATE, ...SAMPLE_STATE[t.id] } as CardState };
});

export function CircleCheck({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M7.8 12.3l2.8 2.8 5.6-5.8" />
    </svg>
  );
}

/**
 * The eight card types. Phones (round 21): one row the visitor swipes (CSS scroll-snap, no library; RTL scrolls from
 * the start side natively), one card and the edge of the next on screen. md: two columns; lg: four (two rows).
 * The details face stays in the HTML (hidden until «+»): its bullets describe each type to search engines, and the
 * referral/gift e2e checks the gift wording there. Its name is a <p>, so each card has one heading.
 */
export function Showcase() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:none] md:mx-0 md:grid md:snap-none md:grid-cols-2 md:gap-6 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-4 lg:gap-5" data-testid="types-row">
      {ITEMS.map(({ t, cfg, st }) => {
        const isOpen = open === t.id;
        return (
          <div key={t.id} className="reveal w-[82%] max-w-[340px] shrink-0 snap-center md:w-auto md:max-w-none">
            {/* content-visibility: the browser skips styling/painting (and the strip-image fetch) of cards far
                below the fold; the fixed height keeps the layout identical, so nothing shifts. */}
            <article className="lp-card relative grid h-[590px] overflow-hidden rounded-[28px] bg-[#FBF8F2] [content-visibility:auto] sm:h-[610px]">
              {/* front face */}
              <div className={`lp-face [grid-area:1/1] flex flex-col ${isOpen ? "invisible opacity-0" : "visible opacity-100"}`} aria-hidden={isOpen}>
                {/* the whole phone, scaled down: complete card down to the barcode and the home bar (no fade, no crop) */}
                <div className="flex justify-center pt-6">
                  <div className="h-[420px] w-[205px] sm:h-[450px] sm:w-[220px]">
                    <div className="lp-pass origin-top-right scale-[.82] sm:scale-[.88]" style={{ width: 250 }}>
                      {cfg && (
                        <PhoneFrame width={250}>
                          <WalletPass cfg={cfg} state={st} />
                        </PhoneFrame>
                      )}
                    </div>
                  </div>
                </div>
                {/* title and badge, then «جرّبها» on the row of the + button (which sits at the bottom end); stacked so a
                    narrow four-column card never truncates a long name such as «الاسترداد النقدي» */}
                <div className="mt-auto mb-[26px] px-5">
                  <h3 className="truncate text-[21px] font-bold leading-[1.6] text-navy">{t.name}</h3>
                  <span className={`bd ${GROUP_BADGE[t.group].bd}`}>{GROUP_BADGE[t.group].label}</span>
                  <div className="mt-3 flex h-11 items-center">
                    <button
                      tabIndex={isOpen ? -1 : 0}
                      aria-label={`جرّبها: ${t.name}`}
                      onClick={() => openLanding("try", t.id)}
                      className="lp-btn h-11 shrink-0 rounded-full bg-black px-6 text-sm font-semibold text-white hover:bg-navy2"
                    >
                      جرّبها
                    </button>
                  </div>
                </div>
              </div>

              {/* details face */}
              <div
                className={`lp-face [grid-area:1/1] flex flex-col justify-center px-7 pb-20 pt-8 ${isOpen ? "visible opacity-100" : "invisible opacity-0"}`}
                aria-hidden={!isOpen}
              >
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-navy shadow-sm">
                  <Icon name={t.icon} size={24} />
                </span>
                {/* not a heading: the front face already carries the card's h3 */}
                <p className="mt-4 text-[26px] font-bold leading-[1.6] text-navy">{t.name}</p>
                <p className="mt-2 text-[15px] leading-7 text-mut">{t.description}</p>
                <ul className="mt-5 space-y-3">
                  {TYPE_BULLETS[t.id].map((b) => (
                    <li key={b} className="flex items-center gap-3 text-[15px] text-ink">
                      <span className="text-navy"><CircleCheck size={22} /></span>
                      {b}
                    </li>
                  ))}
                </ul>
                <div className="mt-7 flex justify-center">
                  <button
                    tabIndex={isOpen ? 0 : -1}
                    aria-label={`جرّبها: ${t.name}`}
                    onClick={() => openLanding("try", t.id)}
                    className="lp-btn rounded-full bg-navy px-10 py-3 text-[15px] font-semibold text-white hover:bg-black"
                  >
                    جرّبها
                  </button>
                </div>
              </div>

              <button
                aria-label={isOpen ? `إغلاق تفاصيل ${t.name}` : `عرض تفاصيل ${t.name}`}
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : t.id)}
                className="lp-btn lp-plus absolute bottom-[26px] end-5 z-10 grid h-11 w-11 place-items-center rounded-full bg-black text-white hover:bg-navy2"
              >
                <Icon name="plus" size={20} strokeWidth={2.2} />
              </button>
            </article>
          </div>
        );
      })}
    </div>
  );
}
