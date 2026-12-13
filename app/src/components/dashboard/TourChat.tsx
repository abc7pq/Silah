"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";

/* ---------------- Guided tour ---------------- */

const STEPS: { target: string; title: string; text: string }[] = [
  { target: "home", title: "لوحة التحكم", text: "هنا تتابع الإيرادات والزيارات والعائد على الاستثمار لأي فترة تختارها." },
  { target: "cards", title: "البطاقات", text: "أنشئ بطاقة ولاء من قالب جاهز أو من الصفر، ثم فعّلها وشارك رابطها أو رمز QR." },
  { target: "customers", title: "العملاء", text: "قاعدة عملائك مع الشرائح والفلاتر وسجل الزيارات لكل عميل." },
  { target: "messages", title: "الرسائل", text: "أرسل إشعارات مجانية لبطاقات عملائك أو فعّل الرسائل التلقائية." },
  { target: "managers", title: "الموظفون", text: "أضف حسابًا لكل موظف ليمسح بطاقات العملاء من تطبيق الماسح." },
];

export const TOUR_EVENT = "silah:tour";

type Rect = { top: number; left: number; width: number; height: number };

/** Viewport width + the target's box as one string, so an unchanged layout is an unchanged snapshot. "" when closed. */
function readLayout(target: string | null): string {
  if (target === null) return "";
  const r = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)?.getBoundingClientRect();
  return `${window.innerWidth}|${r ? [r.top, r.left, r.width, r.height].join(",") : ""}`;
}

function parseLayout(snapshot: string): { vw: number; rect: Rect | null } {
  const [vw, box] = snapshot.split("|");
  if (!box) return { vw: Number(vw) || 1280, rect: null };
  const [top, left, width, height] = box.split(",").map(Number);
  return { vw: Number(vw), rect: { top, left, width, height } };
}

function subscribeLayout(cb: () => void) {
  window.addEventListener("resize", cb);
  window.addEventListener("scroll", cb, true);
  return () => {
    window.removeEventListener("resize", cb);
    window.removeEventListener("scroll", cb, true);
  };
}

export function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  // restart from the first step each time the tour opens (adjusted during render, not in an effect)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setI(0);
  }

  // live position of the highlighted element, re-read after every render and on resize / scroll
  const layout = useSyncExternalStore(subscribeLayout, () => readLayout(open ? STEPS[i].target : null), () => "");
  const { vw, rect } = parseLayout(layout);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setI((v) => Math.min(STEPS.length - 1, v + 1));
      if (e.key === "ArrowRight") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  if (!open) return null;
  const s = STEPS[i];
  const pad = 6;
  const cardW = Math.min(300, vw - 32);
  // rail sits on the right (RTL) → place the card to the left of the target
  const cardRight = rect ? Math.min(vw - cardW - 16, vw - rect.left + 14) : 16;
  const cardTop = rect ? Math.max(12, rect.top - 8) : 120;
  const last = i === STEPS.length - 1;
  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="جولة تعريفية">
      {rect ? (
        <div
          className="pointer-events-none fixed rounded-xl ring-2 ring-amber transition-all duration-200"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 9999px rgba(14, 59, 67,.6)" }}
        />
      ) : (
        <div className="fixed inset-0 bg-navy/60" />
      )}
      <div className="fixed inset-0" onClick={onClose} />
      <div className="fixed rounded-2xl bg-white p-4 text-sm shadow-2xl" style={{ top: cardTop, right: Math.max(16, cardRight), width: cardW }}>
        <div className="mb-1 flex items-center justify-between">
          <b className="text-navy">{s.title}</b>
          <span className="text-xs text-mut">{i + 1} من {STEPS.length}</span>
        </div>
        <p className="text-mut">{s.text}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button onClick={onClose} className="text-xs text-mut underline">إنهاء الجولة</button>
          <span className="flex gap-1.5">
            {i > 0 && <button onClick={() => setI(i - 1)} className="btn btn-gh px-3 py-1.5">السابق</button>}
            <button onClick={() => (last ? onClose() : setI(i + 1))} className="btn px-3 py-1.5">{last ? "تم" : "التالي"}</button>
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Help chat (FAQ only — no live chat backend) ---------------- */

const FAQ: [string, string][] = [
  ["كيف أنشئ أول بطاقة؟", "من «البطاقات» اختر «من قالب» أو «من الصفر»، أكمل الخطوات الأربع ثم اضغط «إنهاء وحفظ»."],
  ["كيف يحصل العميل على البطاقة؟", "شارك رابط البطاقة أو اطبع رمز QR، يملأ العميل النموذج وتُضاف البطاقة لجواله."],
  ["كيف يضيف الموظف ختمًا؟", "أضف الموظف من «الموظفون» ثم يسجّل الدخول في تطبيق الماسح ويمسح رمز بطاقة العميل."],
  ["هل الإشعارات مجانية؟", "نعم، إشعارات البطاقة مجانية وغير محدودة. تصل إلى العملاء الذين أضافوا البطاقة إلى المحفظة أو فعّلوا إشعارات البطاقة."],
  ["كيف يُحسب العائد على الاستثمار؟", "نقسم إيرادات الولاء (العملاء العائدون + الإحالات) خلال الفترة على تكلفة اشتراكك للفترة نفسها. أثناء التجربة المجانية نحسبه على سعر الاشتراك الشهري بعد التجربة."],
];

export function HelpChat({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState<number | null>(0);
  if (!open) return null;
  return (
    <div className="w-[min(320px,calc(100vw-40px))] overflow-hidden rounded-2xl border border-line bg-white text-sm shadow-2xl" role="dialog" aria-label="المساعدة">
      <div className="flex items-center justify-between bg-navy px-4 py-3 text-white">
        <b>مركز المساعدة</b>
        <button onClick={onClose} aria-label="إغلاق" className="text-white/80 hover:text-white"><Icon name="x" size={16} /></button>
      </div>
      <p className="border-b border-line bg-amber-soft px-4 py-2 text-xs text-amber-900">
        المحادثة المباشرة مع فريق الدعم غير متاحة في هذه النسخة بعد. هذه إجابات لأكثر الأسئلة شيوعًا.
      </p>
      <div className="max-h-[50svh] overflow-y-auto">
        {FAQ.map(([a, b], k) => (
          <div key={a} className="border-b border-line last:border-0">
            <button onClick={() => setQ(q === k ? null : k)} className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-start font-medium text-navy" aria-expanded={q === k}>
              {a}
              <span className={`text-mut transition ${q === k ? "rotate-45" : ""}`}><Icon name="plus" size={14} /></span>
            </button>
            {q === k && <p className="px-4 pb-3 text-xs leading-relaxed text-mut">{b}</p>}
          </div>
        ))}
      </div>
      <a href="/#faq" target="_blank" className="block bg-canvas px-4 py-2.5 text-center text-xs text-navy underline">كل الأسئلة الشائعة</a>
    </div>
  );
}
