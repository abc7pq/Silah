"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { previewText } from "@/lib/pushRules";

type Ctx = { brand: string; text: string; title: string; setPreview: (text: string, title?: string) => void };
const PreviewCtx = createContext<Ctx | null>(null);

const DEFAULT_TEXT = "نص الإشعار يظهر هنا كما سيصل إلى شاشة قفل جوال العميل.";

/** Shared state between the message being edited (anywhere on the page) and the side lock-screen preview. */
export function PreviewProvider({ brand, children }: { brand: string; children: React.ReactNode }) {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const setPreview = useCallback((t: string, ti?: string) => {
    setText(t);
    if (ti !== undefined) setTitle(ti);
  }, []);
  const value = useMemo<Ctx>(() => ({ brand, text, title, setPreview }), [brand, text, title, setPreview]);
  return <PreviewCtx.Provider value={value}>{children}</PreviewCtx.Provider>;
}

export function usePreview() {
  return useContext(PreviewCtx) ?? { brand: "", text: "", title: "", setPreview: () => {} };
}

/** Pushes an initial text into the preview once (e.g. the first rule's message). */
export function PreviewSeed({ text, title }: { text: string; title?: string }) {
  const { setPreview } = usePreview();
  useEffect(() => {
    setPreview(text, title ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function clock() {
  const d = new Date();
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function LockScreen({ brand, text, title, width = 264 }: { brand: string; text: string; title?: string; width?: number }) {
  const [time, setTime] = useState("9:41");
  const [date, setDate] = useState("");
  useEffect(() => {
    const tick = () => {
      setTime(clock());
      setDate(new Date().toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long" }));
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  const body = previewText(text.trim() || DEFAULT_TEXT, brand);
  return (
    <div className="relative shrink-0 rounded-[46px] bg-[#0d0f14] p-[10px] shadow-[0_20px_50px_rgba(14, 59, 67,.28),inset_0_0_0_2px_#2a2e37]" style={{ width, height: Math.round(width * 2.05) }} aria-label="معاينة شاشة القفل">
      <div className="relative h-full overflow-hidden rounded-[37px]" style={{ background: "linear-gradient(170deg,#1F5A63 0%,#145059 45%,#0E3B43 100%)" }}>
      <div className="absolute left-1/2 top-[9px] z-10 h-[24px] w-[84px] -translate-x-1/2 rounded-full bg-black" />
      <div className="en flex items-center justify-between px-6 pt-3 text-[12px] font-semibold text-white" dir="ltr">
        <span>{time}</span>
        <span className="flex items-center gap-1">
          <svg width="16" height="10" viewBox="0 0 16 10" fill="currentColor" aria-hidden><rect x="0" y="6" width="3" height="4" rx="1" /><rect x="4.3" y="4" width="3" height="6" rx="1" /><rect x="8.6" y="2" width="3" height="8" rx="1" /><rect x="12.9" y="0" width="3" height="10" rx="1" /></svg>
          <svg width="22" height="11" viewBox="0 0 22 11" fill="none" stroke="currentColor" aria-hidden><rect x=".5" y=".5" width="18" height="10" rx="3" /><rect x="2" y="2" width="13" height="7" rx="1.6" fill="currentColor" /><path d="M20.5 4v3" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </span>
      </div>
      <div className="mt-6 text-center text-[12px] text-white/80">{date || " "}</div>
      <div className="en text-center text-[54px] font-light leading-none text-white">{time}</div>
      <div className="mx-2.5 mt-9 rounded-[16px] bg-white/85 px-3 py-2.5 text-[11.5px] leading-relaxed text-ink shadow-lg backdrop-blur">
        <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-mut">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] bg-navy text-[9px] font-bold text-amber">{(brand || "ص").trim().charAt(0)}</span>
            <span className="truncate font-semibold uppercase">{brand || "اسم النشاط"}</span>
          </span>
          <span>الآن</span>
        </div>
        {title && <div className="mb-0.5 font-semibold">{title}</div>}
        <div className="whitespace-pre-wrap break-words">{body}</div>
      </div>
      <div className="absolute bottom-2 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-white/70" />
      </div>
    </div>
  );
}

/** Side pane: live lock-screen preview of whatever message is being edited. */
export function LivePreview({ note }: { note?: string }) {
  const { brand, text, title } = usePreview();
  return (
    <aside className="border-line bg-white px-4 py-[22px] xl:border-s">
      <div className="flex flex-col items-center xl:sticky xl:top-4">
      <span className="bd bd-ok mb-3">● معاينة مباشرة</span>
      <LockScreen brand={brand} text={text} title={title} />
      <p className="sub mt-3 max-w-[264px] text-center">{note ?? "المتغيرات مثل {customerFirstName} تُستبدل هنا بقيم تجريبية، وعند الإرسال ببيانات كل عميل."}</p>
      </div>
    </aside>
  );
}

/** Two-column page: content + live preview pane. */
export function WithPreview({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_360px]">
      <main className="hc-split min-w-0 px-4 pb-28 pt-5 md:px-[26px]">{children}</main>
      <LivePreview note={note} />
    </div>
  );
}
