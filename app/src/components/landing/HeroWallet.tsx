"use client";

import { easeGradient } from "@/lib/easeGradient";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { PhoneFrame, WalletPass } from "@/components/WalletPass";
import { defaultConfig, EMPTY_STATE, type CardState } from "@/lib/cardModel";
import { SAMPLE_CAFE, SAMPLE_LOGO } from "@/config/samples";

/** Sticky header height; the phone pins just below it. Keep in sync with .lp-sticky in globals.css. */
const HEAD = 64;

function heroCfg() {
  const c = defaultConfig("stamp", "بطاقة الأختام");
  c.info.companyName = SAMPLE_CAFE;
  c.design = {
    ...c.design,
    bg: "#1F140E",
    stripBg: "#3B2418",
    // same as the «عرض تجريبي» card (demo-stamp: 10 stamps, «القهوة العاشرة علينا»; QA 2026-12-08)
    stampCount: 10,
    stampIconOn: "coffee",
    stampIconOff: "coffee",
    stampOn: "#D9A441",
    stripImage: "/samples/coffee.svg",
    labelLeft: "أختام حتى المكافأة",
    labelRight: "المكافآت المتاحة",
    logo: SAMPLE_LOGO.stamp,
    offerText: "القهوة العاشرة علينا",
  };
  c.settings.barcode = "pdf417";
  return c;
}
const HERO_CFG = heroCfg();
const HERO_STATE: CardState = { ...EMPTY_STATE, stamps: 4 };

/** Fictional cards that sit in the customer's wallet around the Silah pass. */
// Light and coloured cards mixed, like a real wallet. Each brand has its own wordmark (public/samples/logos/wallet-*.png).
const FAKE: { name: string; label: string; value: string; bg: string; logo: string; light?: boolean; kind: "bank" | "air" | "store" | "ticket" | "club" }[] = [
  { name: "بنك الواحة", label: "بطاقة خصم", value: "•••• 4821", bg: easeGradient("135deg", "#0F766E", "#064E3B"), logo: "/samples/logos/wallet-bank.png", kind: "bank" },
  { name: "طيران سحاب", label: "البوابة", value: "B12", bg: "#FFFFFF", logo: "/samples/logos/wallet-air.png", light: true, kind: "air" },
  { name: "متجر مدار", label: "النقاط", value: "1,240", bg: "#F5F3FF", logo: "/samples/logos/wallet-store.png", light: true, kind: "store" },
  { name: "سينما نجوم", label: "القاعة", value: "4", bg: easeGradient("135deg", "#E11D48", "#9F1239"), logo: "/samples/logos/wallet-cinema.png", kind: "ticket" },
  { name: "نادي الأفق", label: "العضوية", value: "ذهبية", bg: easeGradient("135deg", "#304347", "#0D191C"), logo: "/samples/logos/wallet-club.png", kind: "club" },
];

function FakePass({ c }: { c: (typeof FAKE)[number] }) {
  return (
    <div className={`h-[168px] overflow-hidden rounded-[14px] p-3 shadow-[0_-1px_8px_color-mix(in_oklch,var(--shadow-color)_14%,transparent)] ${c.light ? "text-slate-900 ring-1 ring-black/5" : "text-white"}`} style={{ background: c.bg }}>
      <div className="flex min-h-[30px] items-center justify-between gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={c.logo} alt={c.name} className="h-[26px] w-auto min-w-0 object-contain object-right" />
        <span className="shrink-0 text-end leading-tight">
          <small className={`block text-[10px] ${c.light ? "text-slate-600" : "text-white/80"}`}>{c.label}</small>
          <span className="en text-[16px] font-medium">{c.value}</span>
        </span>
      </div>
      {c.kind === "bank" && (
        <div className="mt-6">
          <span className="block h-6 w-9 rounded-md bg-gradient-to-br from-amber-200 to-amber-600 opacity-90" />
          <span className="en mt-4 block text-[13px] tracking-[0.2em] opacity-90">•••• •••• •••• 4821</span>
        </div>
      )}
      {c.kind === "air" && (
        <div className="mt-5 flex items-center justify-between">
          <span><b className="en block text-[24px] leading-none">DMM</b><small className="text-[10px] text-slate-600">الدمام</small></span>
          <span className="mx-3 flex-1 border-t border-dashed border-slate-400" />
          <span className="text-end"><b className="en block text-[24px] leading-none">JED</b><small className="text-[10px] text-slate-600">جدة</small></span>
        </div>
      )}
      {c.kind === "store" && <div className="mt-7 h-10 rounded-md bg-[repeating-linear-gradient(90deg,#3B0764_0_2px,transparent_2px_5px)] opacity-70" />}
      {c.kind === "ticket" && <div className="mt-8 border-t-2 border-dotted border-white/50 pt-2 text-[11px]">العرض: رحلة إلى القمر · <bdi dir="ltr">9:30</bdi> م</div>}
      {c.kind === "club" && <div className="mt-8 text-[11px] text-white/85">صالحة حتى <bdi dir="ltr">03/2027</bdi></div>}
    </div>
  );
}

/** [full label, short label for phones] — the short one keeps three tabs on one line at 320–375px. */
// short labels fit three tabs even at 320px ("Google Wallet" did not, in Chromium on Linux)
const TABS: [string, string][] = [["iPhone", "iPhone"], ["أندرويد مع Google Wallet", "أندرويد"], ["أندرويد بدون Google Wallet", "بطاقة ويب"]];

export function HeroWallet() {
  const wrap = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(0);
  const caps = useRef<HTMLDivElement>(null);
  const [capsIn, setCapsIn] = useState(false);

  // Captions: reveal once, a little before they scroll into view, then stay fully visible (no scroll link).
  useEffect(() => {
    const el = caps.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setCapsIn(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px 25% 0px" },
    );
    el.querySelectorAll(".wl-cap").forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = stick.current;
    const box = wrap.current;
    if (!el || !box) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    const update = () => {
      raf = 0;
      // reduced motion, and phones (round 21: no pinned sequence below 768px, see .lp-pin in globals.css): card open
      if (mq.matches || window.innerWidth < 768) {
        el.style.setProperty("--p", "1");
        return;
      }
      const r = box.getBoundingClientRect();
      const span = r.height - (window.innerHeight - HEAD);
      const raw = span > 0 ? (HEAD - r.top) / span : 0;
      const p = Math.min(1, Math.max(0, raw / 0.8));
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      el.style.setProperty("--p", e.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    mq.addEventListener("change", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      mq.removeEventListener("change", onScroll);
    };
  }, []);

  return (
    <div ref={wrap} id="wallet" data-bg="#E4EFEC" className="lp-pin relative">
      <div ref={stick} className="lp-sticky flex flex-col items-center px-4 pt-3" style={{ "--p": 0 } as React.CSSProperties}>
        <div ref={caps} className="relative flex w-full max-w-6xl justify-center">
          {/* desktop captions on both sides of the phone: fully visible for the whole stack sequence */}
          <div className={`wl-cap ${capsIn ? "in" : ""} pointer-events-none absolute start-0 top-[30%] hidden w-[300px] lg:block`}>
            <span className="lp-fg-soft text-[13px] font-semibold">محفظة عميلك</span>
            <p className="lp-fg mt-1 text-[26px] font-bold leading-snug">بطاقتك بين بطاقاته اليومية</p>
            <p className="lp-fg-soft mt-2 text-[14px] leading-7">بجانب بطاقة البنك وتذكرة الطيران، حاضرة في كل مرة يفتح فيها محفظته.</p>
          </div>
          <div className={`wl-cap ${capsIn ? "in" : ""} pointer-events-none absolute end-0 top-[30%] hidden w-[300px] lg:block`} style={{ transitionDelay: capsIn ? "120ms" : undefined }}>
            <span className="lp-fg-soft text-[13px] font-semibold">بلمسة واحدة</span>
            <p className="lp-fg mt-1 text-[26px] font-bold leading-snug">تتقدّم بطاقتك وتُفتح كاملة</p>
            <p className="lp-fg-soft mt-2 text-[14px] leading-7">أختامه ومكافأته ورمز المسح أمامه، بلا تطبيق ولا كروت ورقية.</p>
          </div>

          <div className="lp-phone lp-pass relative">
            <div className="absolute -inset-12 -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(217,164,65,.28),transparent)]" />
            {tab === 0 && (
              <PhoneFrame width={280}>
                <div className="relative h-[478px] overflow-hidden">
                  <div className="wl-stack absolute inset-0">
                    {FAKE.map((c, i) => (
                      <div key={c.name} className="wl-card absolute inset-x-0 top-0" style={{ "--i": i } as React.CSSProperties}>
                        <FakePass c={c} />
                      </div>
                    ))}
                  </div>
                  <div className="wl-main absolute inset-x-0 top-0">
                    <WalletPass cfg={HERO_CFG} state={HERO_STATE} />
                  </div>
                </div>
              </PhoneFrame>
            )}
            {tab === 1 && (
              <PhoneFrame width={280} variant="google">
                <WalletPass cfg={HERO_CFG} state={HERO_STATE} variant="google" />
              </PhoneFrame>
            )}
            {tab === 2 && (
              <PhoneFrame width={280} variant="google" wallet={false}>
                <div className="mb-2 mt-3 flex items-center justify-between rounded-xl bg-white px-3 py-2 text-[11px] text-slate-600 shadow-sm">
                  <span className="en">silah.win/p/n3o…</span>
                  <span className="rounded-md bg-navy px-2 py-0.5 text-[10px] text-white">تطبيق ويب</span>
                </div>
                <WalletPass cfg={HERO_CFG} state={HERO_STATE} />
                <div className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-[11px] text-slate-600 shadow-sm">
                  <Icon name="download" size={13} /> أُضيفت إلى الشاشة الرئيسية
                </div>
              </PhoneFrame>
            )}
          </div>
        </div>

        {/* a plain toggle group (aria-pressed): the three buttons swap the phone above, there is no separate tab panel */}
        <div
          id="wallet-tabs"
          role="group"
          aria-label="نوع الجهاز"
          className="relative mt-4 grid w-full max-w-[440px] grid-cols-3 sm:max-w-[560px] rounded-full bg-navy p-1 text-[12px] shadow-[0_8px_20px_rgba(14,59,67,.3)] sm:text-[13px]"
        >
          <span
            aria-hidden="true"
            className="absolute bottom-1 top-1 rounded-full bg-white shadow transition-transform duration-300 ease-in-out motion-reduce:transition-none"
            style={{ insetInlineStart: 4, width: "calc((100% - 8px) / 3)", transform: `translateX(${tab * -100}%)` }}
          />
          {TABS.map(([t, short], i) => (
            <button
              key={t}
              type="button"
              aria-pressed={i === tab}
              onClick={() => setTab(i)}
              className={`lp-btn relative z-[1] min-h-[40px] rounded-full px-2 py-1.5 font-semibold leading-tight ${i === tab ? "text-navy" : "text-white hover:text-white/80"}`}
            >
              <span className={i === 0 ? "en" : ""}>
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{t}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
