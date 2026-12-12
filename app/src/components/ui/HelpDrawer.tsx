"use client";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { useDialog } from "./useDialog";

export type HelpTopic = { title: string; body: string; href?: [string, string] };
export type HelpContent = { title: string; intro: string; topics: HelpTopic[] };

/** Arabic help for each dashboard section that shows a (?) button in its sub-bar. */
export const SECTION_HELP: Record<string, HelpContent> = {
  customers: {
    title: "مساعدة: العملاء",
    intro: "هنا تجد كل من أصدر بطاقة من بطاقاتك أو أضفته يدويًا، مع أدوات للبحث والتصفية والتواصل.",
    topics: [
      {
        title: "قاعدة العملاء",
        body: "يعرض الجدول اسم العميل وتاريخ إضافته وجواله وتقييمه وجهازه وبطاقاته وشريحته. اختر الأعمدة الظاهرة من زر الترس بجانب البحث، وابحث بالاسم أو الجوال أو البريد أو الرقم التسلسلي للبطاقة.",
      },
      {
        title: "الفلاتر السريعة",
        body: "أزرار «الصحة» و«الولاء» و«RFM» و«التواصل» تفتح مجموعات جاهزة (مثل: عملاء معرّضون للفقد، عملاء أوفياء، لم يثبّتوا البطاقة). اضغط أي مجموعة لتصفية الجدول، واضغطها مرة أخرى لإلغائها.",
      },
      {
        title: "الفلاتر المتقدمة والشرائح",
        body: "زر (+) يفتح لوحة الشروط: فعّل الشروط التي تريدها (تاريخ الإضافة، عدد الزيارات، الرصيد، الميلاد…) وسترى عدد العملاء المطابقين قبل التطبيق. احفظ الشروط «كفلتر» لاستخدامها لاحقًا، أو «كشريحة» لترسل لها إشعارًا من صفحة الرسائل.",
        href: ["إرسال إشعار لشريحة", "/dashboard/messages/push"],
      },
      {
        title: "شرائح RFM",
        body: "تُقسّم صِلة العملاء تلقائيًا حسب حداثة آخر زيارة وعدد الزيارات. عدّل حدود كل شريحة من إعدادات RFM.",
        href: ["شرائح العملاء", "/dashboard/settings/rfm"],
      },
      {
        title: "ملف العميل",
        body: "افتح أي عميل لترى بطاقاته وسجل عملياته وتقييماته. من الملف يمكنك إضافة أختام أو نقاط أو خصمها مع ذكر السبب، وإصدار بطاقة جديدة له، وتعديل بياناته.",
      },
      {
        title: "إجراءات جماعية",
        body: "حدّد العملاء من مربعات الاختيار ثم افتح «إجراءات» لإصدار بطاقة لهم دفعة واحدة أو حذفهم. يمكنك تحديد كل نتائج الفلتر وليس الصفحة الحالية فقط.",
      },
      {
        title: "التصدير والاستيراد",
        body: "«تصدير» ينزّل ملف CSV بالعملاء المطابقين للفلاتر الحالية. «استيراد» يضيف عملاء من ملف CSV (الاسم والجوال على الأقل)، و«إضافة عميل» يضيف عميلا واحدًا يدويًا.",
      },
    ],
  },
};

/** The (?) button at the end of a section sub-bar; opens an Arabic help drawer (accessible dialog). */
export function HelpButton({ section }: { section: string }) {
  const help = SECTION_HELP[section];
  const [open, setOpen] = useState(false);
  if (!help) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ms-auto grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/90 transition hover:bg-white/10 hover:text-white md:h-10 md:w-10"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="مساعدة هذه الصفحة"
        title="مساعدة"
        data-testid="section-help"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full border-[1.5px] border-current text-sm font-bold leading-none" aria-hidden="true">؟</span>
      </button>
      {open && <HelpDrawer help={help} onClose={() => setOpen(false)} />}
    </>
  );
}

export function HelpDrawer({ help, onClose }: { help: HelpContent; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useDialog(true, onClose, panel);
  return (
    <div className="hc-fade fixed inset-0 z-[70] flex bg-navy/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        className="hc-drawer ms-auto flex h-full w-full max-w-[440px] flex-col bg-white text-ink shadow-2xl outline-none"
        data-testid="help-drawer"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 id={`${id}-t`} className="h2">{help.title}</h2>
          <button type="button" onClick={onClose} className="-me-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-mut hover:bg-canvas hover:text-ink" aria-label="إغلاق المساعدة">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          <p id={`${id}-d`} className="sub mt-0 text-[13px] leading-6">{help.intro}</p>
          <ol className="mt-4 space-y-4">
            {help.topics.map((t, i) => (
              <li key={t.title} className="flex gap-3">
                <span className="en grid h-7 w-7 shrink-0 place-items-center rounded-full bg-navy text-xs font-bold text-amber" aria-hidden="true">{i + 1}</span>
                <span className="min-w-0">
                  <b className="block text-navy">{t.title}</b>
                  <span className="mt-1 block text-[13px] leading-6 text-mut">{t.body}</span>
                  {t.href && (
                    <Link href={t.href[1]} onClick={onClose} className="mt-1 inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-info underline-offset-2 hover:underline md:min-h-0">
                      {t.href[0]} <Icon name="next" size={14} />
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 rounded-[4px] bg-canvas px-3 py-2.5 text-xs leading-5 text-mut">
            تحتاج مساعدة أخرى؟ اضغط زر المحادثة في أسفل الشاشة أو ابدأ الجولة التعريفية من زر «جولة».
          </p>
        </div>
      </div>
    </div>
  );
}
