"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PLAN, PLAN_INCLUDES, CURRENCY, TRIAL_DAYS, fmtPrice, yearlyPerMonth, yearlySaving } from "@/config/plans";
import { LANDING_EVENT, openLanding, type LandingModal } from "./events";
import { useDialog } from "./useDialog";
import { AccountLinks } from "./AccountLinks";
import { easeGradient } from "@/lib/easeGradient";

/** The modals (and qrcode / tour illustrations) load on demand; see Modals.tsx. */
const loadModals = () => import("./Modals");
const ModalHost = dynamic(loadModals, { ssr: false });

/* ------------------------------------------------------------------ */
/* Page effects: body background sequence + reveal on scroll           */
/* ------------------------------------------------------------------ */

type RGB = [number, number, number];
const NAVY: RGB = [14, 59, 67];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
/** WCAG AA for normal text is 4.5:1; keep a small safety margin. */
const AA = 4.6;
/** Margin while the background is mid-transition (one frame of lag at most). */
const AA_MOVING = 5.2;
/** Body colour change: `transition: background-color 1s linear` (globals.css, body.landing-bg) + a little slack. */
const BG_MS = 1000 + 80;

const hexRgb = (h: string): RGB => {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** "rgb(1, 2, 3)" / "rgba(1, 2, 3, 1)" (computed style) -> RGB. */
const cssRgb = (s: string): RGB | null => {
  const m = s.match(/[\d.]+/g);
  return m && m.length >= 3 ? [Math.round(+m[0]), Math.round(+m[1]), Math.round(+m[2])] : null;
};
const chan = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const lum = (c: RGB) => 0.2126 * chan(c[0]) + 0.7152 * chan(c[1]) + 0.0722 * chan(c[2]);
const contrast = (a: RGB, b: RGB) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
const rgb = (c: RGB, a = 1) => (a === 1 ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`);

/**
 * Text colours for a background: navy on light colours, white on dark / saturated ones. Mid-tones that are
 * passed through for a few frames while the colour changes (where neither reaches AA) get black, which
 * always does there. The "soft" colour (sublines) is the main colour faded toward the background only as
 * far as AA still holds.
 */
function textOn(bg: RGB, moving = false) {
  // While the colour is moving the text lags it by up to a frame: require a wider margin, and keep the
  // sublines at full strength (soft = fg) until the colour has settled.
  const aa = moving ? AA_MOVING : AA;
  const w = contrast(WHITE, bg);
  const n = contrast(NAVY, bg);
  // navy or white when one clears the margin; otherwise (mid-tones passed for a few frames) whichever of
  // white / navy / black contrasts most: at any luminance one of them reaches >= 4.58:1.
  const b = contrast(BLACK, bg);
  const fg = Math.max(w, n) >= aa ? (w >= n ? WHITE : NAVY) : w >= b && w >= n ? WHITE : b >= n ? BLACK : NAVY;
  let soft = fg;
  if (!moving) for (const k of [0.28, 0.2, 0.12]) {
    const c = mix(fg, bg, k);
    if (contrast(c, bg) >= AA) {
      soft = c;
      break;
    }
  }
  return { fg, soft, line: rgb(fg, fg === WHITE ? 0.45 : 0.3) };
}

/**
 * Signature effect: the whole page background switches to the colour of the section that crosses the middle
 * of the viewport (each block declares it in data-bg), with a CSS `background-color 1s linear` transition on
 * body.landing-bg. While that transition runs, a rAF loop reads the body's *computed* (in-transition) colour
 * and picks the text colours of everything on the body background (.lp-fg / .lp-fg-soft / .lp-line) from it,
 * on the same frame: contrast never drops below AA, not even mid-change. Reduced motion: no transition, the
 * colours switch at once.
 *
 * Also reveals, through one IntersectionObserver: .reveal elements (opacity + 50px rise, 1s expo-out) and
 * .lp-sec blocks (opacity, 0.5s ease). Restores the body on unmount so other routes are unaffected.
 */
export function LandingFx() {
  useEffect(() => {
    const body = document.body;
    const blocks = Array.from(document.querySelectorAll<HTMLElement>("[data-bg]"));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const s = body.style;
    let textKey = "";
    let target: RGB = WHITE;
    let until = 0;
    let follow = 0;
    const paintText = (c: RGB, moving = false) => {
      const t = textOn(c, moving);
      const key = `${t.fg}|${t.soft}`;
      if (key === textKey) return;
      textKey = key;
      s.setProperty("--lp-fg", rgb(t.fg));
      s.setProperty("--lp-fg-soft", rgb(t.soft));
      s.setProperty("--lp-line", t.line);
    };
    const frame = (now: number) => {
      const c = now < until ? cssRgb(getComputedStyle(body).backgroundColor) : null;
      paintText(c ?? target, !!c);
      follow = c ? requestAnimationFrame(frame) : 0;
    };
    const goTo = (hex: string, instant = false) => {
      const from = cssRgb(getComputedStyle(body).backgroundColor);
      target = hexRgb(hex);
      s.backgroundColor = hex;
      s.setProperty("--lp-bg", hex);
      if (instant || reduce.matches || !body.classList.contains("landing-bg")) {
        if (follow) cancelAnimationFrame(follow);
        follow = 0;
        paintText(target);
        return;
      }
      if (from) paintText(from, true);
      until = performance.now() + BG_MS;
      if (!follow) follow = requestAnimationFrame(frame);
    };
    let current = "";
    const pick = () => {
      const mid = window.innerHeight / 2;
      for (const b of blocks) {
        const r = b.getBoundingClientRect();
        if (r.top <= mid && r.bottom >= mid) {
          const c = b.dataset.bg || "";
          if (c && c !== current) {
            current = c;
            goTo(c);
          }
          return;
        }
      }
      if (!current && blocks[0]) {
        current = blocks[0].dataset.bg || "";
        goTo(current);
      }
    };

    // Reveal: .reveal (1s rise) and .lp-sec (0.5s section fade), once, as they come into view. Round 21: they start a
    // quarter of a screen BEFORE entering it (was 6% after), so a fast scroll never lands on an empty, still-hidden block.
    const SEL = ".reveal:not(.in), .lp-sec:not(.in)";
    const show = (el: Element) => {
      el.classList.add("in");
      io.unobserve(el);
    };
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && show(e.target)), {
      rootMargin: "0px 0px 25% 0px",
    });
    document.querySelectorAll(SEL).forEach((el) => io.observe(el));
    // Belt and braces: anything inside or above the viewport is revealed at once (and on scroll/resize), so a
    // missed observer delivery (narrow viewports, fast flings, anchor jumps) can never leave content faded.
    let pending = 0;
    const revealVisible = () => {
      pending = 0;
      const vh = window.innerHeight * 1.25;
      document.querySelectorAll(SEL).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < vh) show(el);
      });
    };
    const onScroll = () => {
      if (!pending) pending = requestAnimationFrame(revealVisible);
    };

    // First paint of the landing colours without a transition, and what is already on screen revealed
    // without a fade; only then body.landing-bg switches the transition and the section hiding on.
    pick();
    if (!current) goTo(blocks[0]?.dataset.bg || "#F7F3EA", true);
    revealVisible();
    void getComputedStyle(body).backgroundColor; // flush, so the first colour does not transition from white
    body.classList.add("landing-bg");
    const timer = window.setTimeout(revealVisible, 400);
    const bgIO = new IntersectionObserver(pick, { rootMargin: "-50% 0px -50% 0px" });
    blocks.forEach((b) => bgIO.observe(b));
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      if (pending) cancelAnimationFrame(pending);
      if (follow) cancelAnimationFrame(follow);
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      bgIO.disconnect();
      io.disconnect();
      body.classList.remove("landing-bg");
      s.backgroundColor = "";
      for (const v of ["--lp-bg", "--lp-fg", "--lp-fg-soft", "--lp-line"]) s.removeProperty(v);
    };
  }, []);
  return null;
}

/** Button that opens one of the shared landing modals (usable from server components). */
export function OpenButton({
  kind,
  arg,
  className = "",
  children,
  label,
}: {
  kind: LandingModal;
  arg?: string;
  className?: string;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <button type="button" aria-label={label} onClick={() => openLanding(kind, arg)} className={className}>
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile menu (header, below md)                                       */
/* ------------------------------------------------------------------ */

const MENU_ITEM = "lp-btn block w-full rounded-xl px-4 py-3 text-start text-[17px] font-semibold text-navy hover:bg-black/5";

/**
 * Hamburger button + sheet with the same links as the desktop nav (L1). The sheet opens right under the header's
 * real bottom edge (the promo bar above the sticky header moves it: 104px at the top of the page, 64px once
 * scrolled), so the logo and the × stay visible. Closes on a link, on Esc, on the × and on the backdrop; focus goes
 * to the first link, Tab cycles through the × and the menu, the page behind does not scroll, and focus returns
 * to the hamburger on close.
 */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(64);
  const btn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const measure = useCallback(() => {
    const header = btn.current?.closest("header");
    if (header) setTop(Math.max(0, Math.round(header.getBoundingClientRect().bottom)));
  }, []);
  useDialog(sheet, open, close, { extra: btn });
  useEffect(() => {
    if (!open) return;
    // rotation / resize can move the header; past md the menu is not used at all
    const onResize = () => (window.innerWidth >= 768 ? setOpen(false) : measure());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, measure]);
  return (
    <div className="md:hidden">
      <button
        ref={btn}
        type="button"
        aria-label={open ? "إغلاق القائمة" : "القائمة"}
        aria-expanded={open}
        aria-controls="lp-mobile-menu"
        onClick={() => {
          if (!open) measure();
          setOpen(!open);
        }}
        className="lp-btn -me-2 grid h-11 w-11 place-items-center rounded-full text-navy hover:bg-black/5"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {/* the sheet is portaled: the sticky header's backdrop-blur would otherwise clip a fixed child */}
      {open &&
        createPortal(
          <div className="lp-modal fixed inset-x-0 bottom-0 z-40 overflow-y-auto overscroll-contain bg-navy/50 backdrop-blur-sm md:hidden" style={{ top }} onClick={close}>
            <nav ref={sheet} id="lp-mobile-menu" aria-label="القائمة" className="lp-modal-box rounded-b-[28px] bg-slate-100 px-4 pb-6 pt-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <a href="#types" onClick={close} className={MENU_ITEM}>البطاقات</a>
              <a href="#tools" onClick={close} className={MENU_ITEM}>المزايا</a>
              <a href="#pricing" onClick={close} className={MENU_ITEM}>الأسعار</a>
              <a href="#faq" onClick={close} className={MENU_ITEM}>الأسئلة</a>
              <div className="mt-3 flex gap-3 border-t border-black/10 pt-4 text-[15px]">
                <AccountLinks
                  onClick={close}
                  loginClass="lp-btn flex-1 rounded-full border-[1.5px] border-navy py-2.5 text-center font-semibold text-navy"
                  startClass="lp-btn flex-1 rounded-full bg-navy py-2.5 text-center font-semibold text-white"
                />
              </div>
            </nav>
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Feature card (the five tools)                                        */
/* ------------------------------------------------------------------ */

/**
 * One of the five tools (round 21: was ExpandCard, whose text sat behind a «+»). Everything is visible: title, one-line
 * details, bullets, and the demo. Phones: the demo is scaled to 74% (negative margins give back the space it frees),
 * so showing the text does not make the section longer than before.
 */
export function FeatureCard({
  title,
  details,
  bullets,
  illo,
  tint,
  flip = false,
  bleed = false,
  demoDown = false,
}: {
  title: React.ReactNode;
  details: string;
  bullets?: string[];
  illo: React.ReactNode;
  tint: string;
  flip?: boolean;
  /** Illustration runs off the bottom edge (phones): anchor it to the card bottom. */
  bleed?: boolean;
  /** The demo comes down into place instead of rising (the reviews demo). */
  demoDown?: boolean;
}) {
  return (
    // section-block fade (0.5s ease); the heading and the demo then rise in on their own (1s expo-out)
    <div className="lp-sec">
      <article className="lp-card grid overflow-hidden rounded-[28px] md:min-h-[320px] md:grid-cols-2" style={{ background: tint }}>
        <div className={`flex flex-col justify-center p-6 pt-1 md:p-10 ${flip ? "md:order-2" : "md:order-1"}`}>
          <div className="reveal">
            <h3 className="text-[24px] font-bold leading-[1.45] text-navy md:text-[32px]">{title}</h3>
            <p className="mt-2 text-[15px] leading-7 text-ink/80">{details}</p>
            {bullets && (
              <ul className="mt-3 space-y-2">
                {bullets.map((b) => (
                  <li key={b} className="flex items-center gap-2.5 text-[14px] text-ink">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border-[1.5px] border-navy text-navy">
                      <Icon name="check" size={11} strokeWidth={2.6} />
                    </span>
                    {b}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div
          className={`relative order-first flex justify-center overflow-hidden px-4 pt-4 md:pt-6 ${flip ? "md:order-1" : "md:order-2"} ${
            bleed ? "items-end md:px-6 md:pb-0 md:pt-8" : "items-center pb-2 md:p-6"
          }`}
        >
          <div className={`reveal w-full max-md:-my-[39px] max-md:scale-[.74] ${demoDown ? "reveal-down" : ""}`}>{illo}</div>
          {/* phones: the demo fades into the card (an eased overlay in the card colour, not a mask) */}
          {bleed && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[22%] md:hidden" style={{ background: easeGradient("to bottom", `color-mix(in oklch, ${tint} 0%, transparent)`, tint) }} />}
        </div>
      </article>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pricing                                                              */
/* ------------------------------------------------------------------ */

function Check() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0">
      <circle cx="12" cy="12" r="9.5" strokeWidth="1.5" />
      <path d="M8 12.5l2.6 2.6L16 9.7" />
    </svg>
  );
}

/** One plan, every feature (round 20): a single card with a monthly / yearly switch. Prices come from config/plans.ts. */
export function Pricing() {
  const [yearly, setYearly] = useState(true);
  const save = yearlySaving();
  const p = PLAN;
  return (
    <>
      <div className="reveal flex flex-col items-center text-center">
        <h2 className="lp-fg text-[34px] font-bold leading-[1.6] md:text-[52px]">باقة واحدة. كل شيء.</h2>
        <p className="lp-fg-soft mt-2 max-w-xl text-[16px] md:text-[18px]">كل المزايا لكل تاجر بلا حدود، بسعر واحد واضح. لا باقات تختار بينها ولا ميزة مقفلة.</p>
        <div className="mt-6 inline-flex rounded-full bg-white p-1 text-[14px] shadow-sm" role="group" aria-label="مدة الاشتراك">
          <button type="button" onClick={() => setYearly(false)} aria-pressed={!yearly} className={`lp-btn rounded-full px-6 py-2 font-semibold ${!yearly ? "bg-navy text-white" : "text-navy"}`}>
            شهري
          </button>
          <button type="button" onClick={() => setYearly(true)} aria-pressed={yearly} className={`lp-btn flex items-center gap-2 rounded-full px-6 py-2 font-semibold ${yearly ? "bg-navy text-white" : "text-navy"}`}>
            سنوي
            {save > 0 && <span className="rounded-full bg-amber px-2 py-0.5 text-[11px] text-navy">وفّر {save}%</span>}
          </button>
        </div>
      </div>
      <div className="reveal mx-auto mt-8 max-w-xl">
        <div className="lp-card flex flex-col rounded-[24px] bg-mint-50 p-6 ring-2 ring-navy md:p-8" data-testid="plan-card">
          <div className="text-center">
            <h3 className="text-[24px] font-bold leading-[1.6] text-navy">{p.name}</h3>
            <p className="mt-1 text-[14px] leading-6 text-slate-600">{p.tagline}</p>
            <div className="mt-4 flex items-baseline justify-center gap-1.5 text-navy" data-testid="plan-price">
              <b className="en text-[48px] leading-none">{fmtPrice(yearly ? p.priceYearly : p.priceMonthly)}</b>
              <span className="text-[15px] text-slate-600">
                {CURRENCY} {yearly ? "سنويًا" : "شهريًا"}
              </span>
            </div>
            <p className="mt-2 text-[13px] text-slate-600">
              {yearly ? <>أي <bdi className="en">{fmtPrice(yearlyPerMonth())}</bdi> {CURRENCY} في الشهر، تُدفع مرة واحدة في السنة</> : "تُدفع شهريًا، وتوقفها متى شئت"}
            </p>
          </div>
          <Link href="/signup" className="lp-btn mt-5 rounded-full bg-navy py-3 text-center text-[15px] font-semibold text-white hover:bg-black">
            ابدأ تجربتك المجانية
          </Link>
          <p className="mt-2 text-center text-[13px] font-semibold text-navy">تجربة مجانية {TRIAL_DAYS} يومًا بكل المزايا، بلا بطاقة ائتمان</p>
          <ul className="mt-5 grid gap-2.5 border-t border-navy/10 pt-5 text-[14px] text-navy sm:grid-cols-2">
            {PLAN_INCLUDES.map((f) => (
              <li key={f} className="flex items-start gap-2 leading-6">
                <Check />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
        {/* round 21: what helps the decision, where the decision is made (instead of a separate trust section); all true today */}
        <ul className="lp-fg mt-6 grid gap-3 text-[14px] font-medium sm:grid-cols-3 sm:gap-4" data-testid="trust-lines">
          <li className="flex items-start gap-2 leading-6">
            <span className="mt-0.5 shrink-0"><Icon name="users" size={18} /></span>
            <span>فريق سعودي يساعدك في الإعداد.</span>
          </li>
          <li className="flex items-start gap-2 leading-6">
            <span className="mt-0.5 shrink-0"><Icon name="gift" size={18} /></span>
            <span>
              نجهّز بطاقتك الأولى مجانًا خلال التجربة.{" "}
              <OpenButton kind="lead" className="font-bold underline underline-offset-4">اطلبها</OpenButton>
            </span>
          </li>
          <li className="flex items-start gap-2 leading-6">
            <span className="mt-0.5 shrink-0"><Icon name="clock" size={18} /></span>
            <span>اشتراك شهري أو سنوي، تلغيه متى شئت.</span>
          </li>
        </ul>
        <p className="lp-fg-soft mt-5 text-center text-[13px]">تدير سلسلة كبيرة؟ تواصل معنا ونرتّب معك الإعداد.</p>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                  */
/* ------------------------------------------------------------------ */

export function Faq({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <div className="lp-line border-t">
      {items.map(([q, a], i) => {
        const isOpen = open === i;
        return (
          <div key={q} className="lp-line border-b">
            <button
              type="button"
              id={`${base}-q${i}`}
              aria-expanded={isOpen}
              aria-controls={`${base}-a${i}`}
              onClick={() => setOpen(isOpen ? null : i)}
              className="lp-plus lp-fg flex w-full items-center justify-between gap-4 py-5 text-start text-[17px] font-bold md:text-[20px]"
            >
              {q}
              <span className="lp-inv grid h-9 w-9 shrink-0 place-items-center rounded-full">
                <Icon name="plus" size={18} strokeWidth={2.4} />
              </span>
            </button>
            {/* closed answers leave the accessibility tree and the tab order (inert) but keep the height animation */}
            <div id={`${base}-a${i}`} role="region" aria-labelledby={`${base}-q${i}`} inert={!isOpen} className={`lp-faq-a ${isOpen ? "open" : ""}`}>
              <p className="lp-fg-soft pb-5 text-[15px] leading-8">{a}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Mounts once on the landing page and renders whichever modal was requested via openLanding(). */
export function LandingModals() {
  const [m, setM] = useState<{ kind: LandingModal; arg?: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setM((e as CustomEvent<{ kind: LandingModal; arg?: string }>).detail);
    window.addEventListener(LANDING_EVENT, on);
    // Fetch the modal chunk at the visitor's first interaction, so it is usually ready before a button is tapped.
    const warm = () => {
      loadModals();
      for (const ev of ["pointerdown", "keydown", "touchstart"]) window.removeEventListener(ev, warm);
    };
    for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, warm, { passive: true });
    return () => {
      window.removeEventListener(LANDING_EVENT, on);
      for (const ev of ["pointerdown", "keydown", "touchstart"]) window.removeEventListener(ev, warm);
    };
  }, []);
  const close = useCallback(() => setM(null), []);
  if (!m) return null;
  return <ModalHost m={m} onClose={close} />;
}
