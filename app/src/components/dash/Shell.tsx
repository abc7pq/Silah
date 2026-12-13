"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Brand";
import { HelpButton } from "@/components/ui/HelpDrawer";
import { Tour, HelpChat, TOUR_EVENT } from "@/components/dashboard/TourChat";
import { relTime, CARD_COOKIE } from "@/components/dashboard/time";

const RAIL = [
  ["home", "/dashboard", "لوحة التحكم", "home"],
  ["card", "/dashboard/cards", "البطاقات", "cards"],
  ["users", "/dashboard/customers", "العملاء", "customers"],
  ["chat", "/dashboard/messages/push", "الرسائل", "messages"],
  ["pin", "/dashboard/locations", "المواقع", "locations"],
  ["mgr", "/dashboard/managers", "الموظفون", "managers"],
  ["gear", "/dashboard/settings", "الإعدادات", "settings"],
] as const;

const SECTIONS: { prefix: string; icon: string; tabs: [string, string][]; help?: string }[] = [
  { prefix: "/dashboard/cards", icon: "card", tabs: [["بطاقاتي", "/dashboard/cards"], ["القوالب", "/dashboard/cards/templates"], ["العروض", "/dashboard/cards/promotions"]] },
  { prefix: "/dashboard/customers", icon: "users", help: "customers", tabs: [["العملاء", "/dashboard/customers"], ["التقييمات", "/dashboard/customers/feedback"]] },
  {
    prefix: "/dashboard/messages",
    icon: "chat",
    tabs: [
      ["إرسال إشعار", "/dashboard/messages/push"],
      ["أتمتة الإشعارات", "/dashboard/messages/auto-push"],
      ["إشعارات مخصصة", "/dashboard/messages/custom-push"],
    ],
  },
  {
    prefix: "/dashboard/settings",
    icon: "gear",
    tabs: [
      ["الاشتراك", "/dashboard/settings"],
      ["الإعدادات الشخصية", "/dashboard/settings/personal"],
      ["المحافظ الرقمية", "/dashboard/settings/wallets"],
      ["شرائح العملاء", "/dashboard/settings/rfm"],
    ],
  },
];

const isBuilder = (p: string) => /^\/dashboard\/cards\/(new|[^/]+\/edit)/.test(p);
/** The messages rail item opens «إرسال إشعار» but stays lit on every /dashboard/messages/* tab (round 16: no inbox). */
const railBase = (href: string) => (href.startsWith("/dashboard/messages/") ? "/dashboard/messages" : href);
const railOn = (p: string, href: string) => (href === "/dashboard" ? p === "/dashboard" : p === railBase(href) || p.startsWith(railBase(href) + "/"));
/** Short labels for the mobile bottom bar (8 items share 375px). */
const SHORT: Record<string, string> = { "/dashboard": "الرئيسية" };

/** Desktop icon rail (md and up). Below 768px the same items move to {@link BottomNav}. */
export function Rail() {
  const p = usePathname();
  const [tip, setTip] = useState<RailTip | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const hide = () => {
    window.clearTimeout(timer.current);
    setTip(null);
  };
  // hover: open after a short delay (a pointer passing over the rail shows nothing); keyboard focus: at once
  const show = (el: HTMLElement, label: string, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTip({ label, rect: el.getBoundingClientRect(), path: p }), delay);
  };
  useEffect(() => {
    if (!tip) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("keydown", k);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("keydown", k);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <nav aria-label="القائمة الرئيسية" className="sticky top-0 z-30 hidden w-14 shrink-0 flex-col items-center gap-2 self-start bg-(--hc-rail) pt-4 md:flex" style={{ minHeight: "calc(100vh - 64px)" }}>
      {RAIL.map(([ic, href, label, tour]) => {
        const on = railOn(p, href);
        return (
          <Link
            key={href}
            href={href}
            aria-label={label}
            aria-current={on ? "page" : undefined}
            data-tour={tour}
            onPointerEnter={(e) => e.pointerType === "mouse" && show(e.currentTarget, label, 400)}
            onPointerLeave={hide}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(e.currentTarget, label, 0)}
            onBlur={hide}
            onClick={hide}
            className={`relative grid h-10 w-10 place-items-center rounded-[4px] transition ${on ? "bg-navy text-amber" : "text-ink hover:bg-navy/10"}`}
          >
            <Icon name={ic} size={22} strokeWidth={1.5} />
          </Link>
        );
      })}
      {/* a click navigates: a tooltip opened on the previous page is not shown on the new one */}
      {tip && tip.path === p && <RailTooltip tip={tip} />}
    </nav>
  );
}

type RailTip = { label: string; rect: DOMRect; path: string };

/** Text extent of the page heading (the h1 is often a wide block; only its glyphs matter for overlap). */
function headingBox(): DOMRect | null {
  const h = document.querySelector<HTMLElement>("#dash-content h1");
  if (!h) return null;
  const r = document.createRange();
  r.selectNodeContents(h);
  const b = r.getBoundingClientRect();
  return b.width && b.height ? b : h.getBoundingClientRect();
}

/**
 * Rail tooltip, rendered in a portal (position: fixed) beside the rail on the content side, centred on its icon.
 * Collision check: when that spot would sit over the page heading, it moves below the heading (its pointer still
 * aimed at the icon) and is clamped to the viewport, so it never hides the start of the title.
 */
function RailTooltip({ tip }: { tip: RailTip }) {
  const ref = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  // measured and placed before paint (no state: the DOM node is positioned directly)
  useLayoutEffect(() => {
    const el = ref.current;
    const ar = arrowRef.current;
    if (!el || !ar) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const a = tip.rect;
    const gap = 14;
    // RTL: the rail is on the right, so the tooltip opens to its left (and the other way round in LTR)
    const toLeft = a.left > window.innerWidth / 2;
    const x = toLeft ? a.left - gap - w : a.right + gap;
    const cy = a.top + a.height / 2;
    let y = cy - h / 2;
    const hd = headingBox();
    if (hd && x < hd.right + 4 && x + w > hd.left - 4 && y < hd.bottom + 4 && y + h > hd.top - 4) y = hd.bottom + 6;
    y = Math.max(8, Math.min(y, window.innerHeight - h - 8));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.visibility = "visible";
    ar.style.top = `${Math.max(6, Math.min(h - 6, cy - y))}px`;
    ar.style[toLeft ? "right" : "left"] = "-4px";
  }, [tip]);
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      aria-hidden="true"
      data-testid="rail-tooltip"
      className="hc-pop pointer-events-none fixed z-[80] whitespace-nowrap rounded-[4px] bg-navy px-2.5 py-1.5 text-xs font-medium leading-none text-white shadow-lg"
      style={{ left: -9999, top: 0, visibility: "hidden" }}
    >
      <span ref={arrowRef} aria-hidden="true" className="absolute h-2 w-2 -translate-y-1/2 rotate-45 bg-navy" />
      <span className="relative">{tip.label}</span>
    </div>,
    document.body,
  );
}

/** The rail items a phone reaches through «المزيد» (set up once, rarely visited). */
const MORE = new Set(["/dashboard/locations", "/dashboard/managers", "/dashboard/settings"]);
const BAR_ITEM = "relative flex h-[60px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[11px] leading-[1.6] transition";

/**
 * Mobile bottom navigation (under 768px), round 22: الرئيسية، البطاقات، **الماسح**، العملاء، الرسائل، **المزيد**. The scanner
 * is the merchant's daily tool, so it sits in the bar (raised, gold); locations, staff and settings move under «المزيد»,
 * a small menu above the bar. The pages themselves do not move, and the desktop rail is unchanged.
 */
export function BottomNav() {
  const p = usePathname();
  // open «on this page»: a navigation (new pathname) closes the menu without an effect
  const [moreAt, setMoreAt] = useState<string | null>(null);
  const more = moreAt === p;
  const setMore = (v: boolean) => setMoreAt(v ? p : null);
  const sheet = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreAt(null);
        btn.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!sheet.current?.contains(t) && !btn.current?.contains(t)) setMoreAt(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    sheet.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [more]);
  if (hideFab(p)) return null; // full-screen tools keep their own bottom controls
  const main = RAIL.filter(([, href]) => !MORE.has(href));
  const extra = RAIL.filter(([, href]) => MORE.has(href));
  const moreOn = extra.some(([, href]) => railOn(p, href));
  const item = ([ic, href, label]: (typeof RAIL)[number]) => {
    const on = railOn(p, href);
    return (
      <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`${BAR_ITEM} ${on ? "font-semibold text-amber" : "text-white/70 hover:text-white"}`}>
        {on && <span aria-hidden="true" className="absolute inset-x-2 top-0 h-[3px] rounded-b bg-amber" />}
        <Icon name={ic} size={20} strokeWidth={on ? 1.9 : 1.5} />
        <span className="max-w-full truncate">{SHORT[href] ?? label}</span>
      </Link>
    );
  };
  return (
    <>
      {/* spacer so the fixed bar never covers the end of the page */}
      <div aria-hidden="true" className="h-[calc(60px+env(safe-area-inset-bottom))] md:hidden" />
      {more && (
        <div ref={sheet} id="bar-more" className="lp-modal-box fixed inset-x-3 bottom-[calc(68px+env(safe-area-inset-bottom))] z-50 rounded-xl border border-line bg-white p-1.5 shadow-xl md:hidden" data-testid="bar-more">
          {extra.map(([ic, href, label]) => (
            <Link key={href} href={href} aria-current={railOn(p, href) ? "page" : undefined} className={`flex min-h-12 items-center gap-3 rounded-lg px-3 text-[15px] ${railOn(p, href) ? "bg-canvas font-semibold text-navy" : "text-ink hover:bg-canvas"}`}>
              <Icon name={ic} size={20} /> {label}
            </Link>
          ))}
        </div>
      )}
      <nav aria-label="القائمة الرئيسية" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-white/10 bg-navy pb-[env(safe-area-inset-bottom)] text-white md:hidden" data-testid="bottom-bar">
        {main.slice(0, 2).map(item)}
        {/* the scanner opens full screen (its own page has the way back to the dashboard) */}
        <Link href="/scanner" className={`${BAR_ITEM} font-semibold text-white`} data-testid="bar-scanner">
          <span className="-mt-5 grid h-12 w-12 place-items-center rounded-full bg-amber text-navy shadow-lg ring-4 ring-navy"><Icon name="qr" size={22} strokeWidth={1.9} /></span>
          <span className="max-w-full truncate">الماسح</span>
        </Link>
        {main.slice(2).map(item)}
        <button
          ref={btn}
          type="button"
          aria-expanded={more}
          aria-controls="bar-more"
          onClick={() => setMore(!more)}
          className={`${BAR_ITEM} ${moreOn || more ? "font-semibold text-amber" : "text-white/70 hover:text-white"}`}
          data-testid="bar-more-button"
        >
          {moreOn && <span aria-hidden="true" className="absolute inset-x-2 top-0 h-[3px] rounded-b bg-amber" />}
          <Icon name="dots" size={20} strokeWidth={moreOn ? 1.9 : 1.5} />
          <span className="max-w-full truncate">المزيد</span>
        </button>
      </nav>
    </>
  );
}

export function SubBar() {
  const p = usePathname();
  // the card builder portals its own top bar here; a labelled region keeps it inside a landmark
  // phones: the builder bar stays on screen while the long form scrolls (step, previous / next, preview)
  if (isBuilder(p)) return <div id="subbar-slot" role="region" aria-label="شريط محرر البطاقة" className="max-md:sticky max-md:top-0 max-md:z-30" />;
  const sec = SECTIONS.find((s) => p.startsWith(s.prefix));
  if (!sec) return <div id="subbar-slot" />;
  // exact match first, then longest prefix
  const active =
    sec.tabs.find(([, h]) => h === p)?.[1] ??
    [...sec.tabs].sort((a, b) => b[1].length - a[1].length).find(([, h]) => p.startsWith(h))?.[1];
  return (
    <nav aria-label="أقسام الصفحة" className="no-scrollbar flex min-h-14 items-center gap-2 overflow-x-auto bg-navy2 px-3 py-2 md:min-h-16 md:gap-5 md:py-0 md:ps-0 md:pe-6">
      <span aria-hidden="true" className="hidden h-16 w-14 shrink-0 place-items-center bg-(--hc-rail) text-ink md:grid"><Icon name={sec.icon} size={22} strokeWidth={1.5} /></span>
      {sec.tabs.map(([t, h]) => (
        <Link
          key={h}
          href={h}
          aria-current={h === active ? "page" : undefined}
          className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-[4px] border-[0.8px] border-white/30 px-4 py-[7px] text-sm leading-6 transition md:min-h-0 md:px-6 ${
            h === active ? "border-white bg-white font-medium text-navy" : "bg-white/10 text-white hover:bg-white/20"
          }`}
        >
          {t}
        </Link>
      ))}
      {sec.help && <HelpButton section={sec.help} />}
    </nav>
  );
}

/* ---------------- Top bar ---------------- */

export type TopCard = { id: string; name: string; status: string };
export type TopEvent = { id: string; kind: "customer" | "redeem" | "feedback"; text: string; sub: string; at: string; href: string };

type Menu = null | "account" | "cards" | "bell" | "info" | "profile";

/* "last seen" timestamp for the bell badge, kept in localStorage and read through an external store
   so the server render (nothing unread) and the client agree without a setState-in-effect. */
const SEEN_KEY = "silah_seen_events";
const seenListeners = new Set<() => void>();
const readSeen = () => {
  try {
    return Number(localStorage.getItem(SEEN_KEY) || 0);
  } catch {
    return 0;
  }
};
const subscribeSeen = (cb: () => void) => {
  seenListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    seenListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const useSeenEvents = () => useSyncExternalStore(subscribeSeen, readSeen, () => Number.MAX_SAFE_INTEGER);
const markEventsSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, String(Date.now()));
  } catch {}
  seenListeners.forEach((cb) => cb());
};

/* Header round buttons: a 28px white ring (the look) inside a larger hit area — 44px on phones, 36px from sm up. */
const circle = "group relative grid h-11 w-11 place-items-center rounded-full sm:h-9 sm:w-9";
const ring = "grid h-7 w-7 place-items-center rounded-full border-[1.5px] border-white transition group-hover:bg-white/10";
const pop = "hc-pop tap-list absolute top-11 z-50 overflow-hidden rounded-[4px] border border-line bg-white text-sm text-ink shadow-xl";
/** On phones the header popovers become full-width sheets under the bar, so they never run off-screen. */
const popMobile = "max-sm:fixed max-sm:inset-x-3 max-sm:top-[60px] max-sm:w-auto max-sm:max-h-[calc(100dvh-140px)] max-sm:overflow-y-auto";
/** «يوم واحد» / «يومان» / «5 أيام» / «14 يومًا» (nominative). */
const daysLeft = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومان" : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? "أيام" : "يومًا"}`);
const STATUS_AR: Record<string, [string, string]> = { active: ["نشطة", "bd-ok"], paused: ["موقوفة", "bd-am"], inactive: ["تجريبية", "bd-gr"] };
const EVENT_ICON: Record<TopEvent["kind"], [string, string]> = {
  customer: ["users", "bg-ok-soft text-ok"],
  redeem: ["gift", "bg-amber-soft text-amber-700"],
  feedback: ["star", "bg-canvas text-navy"],
};

export function TopBar({
  company,
  name,
  email,
  planName,
  trialDays,
  cards,
  currentCard,
  events,
}: {
  company: string;
  name: string;
  email: string;
  planName: string;
  trialDays: number | null;
  cards: TopCard[];
  currentCard: string;
  events: TopEvent[];
}) {
  const router = useRouter();
  const [menu, setMenu] = useState<Menu>(null);
  const seen = useSeenEvents();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setMenu(null);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("click", f);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("click", f);
      document.removeEventListener("keydown", k);
    };
  }, []);
  const toggle = (m: Menu) => setMenu((cur) => (cur === m ? null : m));
  const unread = events.filter((e) => new Date(e.at).getTime() > seen).length;
  const badge = unread > 9 ? "9+" : String(unread);
  const openBell = () => {
    toggle("bell");
    markEventsSeen();
  };
  const pickCard = (id: string) => {
    document.cookie = `${CARD_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    setMenu(null);
    router.refresh();
  };
  const cur = cards.find((c) => c.id === currentCard);
  const initials = (name || "؟").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("");

  return (
    <header className="relative z-40 flex h-16 items-center justify-between gap-2 bg-navy px-3 text-white sm:px-4" ref={ref}>
      <div className="flex min-w-0 items-center gap-3 sm:gap-12">
        <Link href="/dashboard" aria-label="صِلة — لوحة التحكم" className="flex min-h-11 shrink-0 items-center md:w-[150px]"><Logo light /></Link>

        {/* greeting + account dropdown */}
        <div className="relative hidden md:block">
          <button onClick={() => toggle("account")} className="flex items-center gap-16 text-start text-xs leading-[1.3] text-white" aria-expanded={menu === "account"}>
            <span className="block">
              <span className="block">مرحبًا،</span>
              <b className="block text-sm font-bold text-white">{name}</b>
            </span>
            <span className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-white/20 text-[9px] text-white/80 transition ${menu === "account" ? "rotate-180" : ""}`}>▾</span>
          </button>
          {menu === "account" && (
            <div className={`${pop} start-0 w-64`}>
              <div className="border-b border-line px-4 py-3">
                <b className="block text-navy">{company || "نشاطي"}</b>
                <span className="en block text-xs text-mut">{email}</span>
                <span className="bd bd-am mt-1.5">{planName}{trialDays !== null ? ` · المتبقي من التجربة: ${daysLeft(trialDays)}` : ""}</span>
              </div>
              <Link href="/dashboard/settings" className="block px-4 py-2.5 hover:bg-canvas">الإعدادات والاشتراك</Link>
              <Link href="/dashboard/settings/personal" className="block px-4 py-2.5 hover:bg-canvas">بيانات الشركة</Link>
              <Link href="/dashboard/locations" className="block px-4 py-2.5 hover:bg-canvas">المواقع والفروع</Link>
            </div>
          )}
        </div>

        {/* current card switcher (on phones it lives in the account menu) */}
        <div className="relative hidden min-w-0 sm:block">
          <button
            onClick={() => toggle("cards")}
            className="flex min-w-0 max-w-[150px] items-center gap-1.5 rounded-lg border border-white/20 bg-white/[.07] px-2.5 py-1.5 text-start text-xs hover:bg-white/15 sm:max-w-[230px]"
            aria-expanded={menu === "cards"}
            aria-haspopup="listbox"
            aria-label={`البطاقة الحالية: ${cur ? cur.name : "كل البطاقات"}`}
          >
            <Icon name="card" size={15} />
            <span className="min-w-0 leading-tight">
              <span className="block text-[10px] text-white/60">البطاقة الحالية</span>
              <span className="block truncate font-semibold">{cur ? cur.name : "كل البطاقات"}</span>
            </span>
            <span className="text-[10px] text-white/70">▾</span>
          </button>
          {menu === "cards" && (
            <div className={`${pop} start-0 w-[min(280px,calc(100vw-24px))]`} role="listbox" aria-label="اختيار البطاقة الحالية">
              <button onClick={() => pickCard("all")} className={`flex w-full items-center justify-between px-4 py-2.5 text-start hover:bg-canvas ${!cur ? "font-semibold text-navy" : ""}`} role="option" aria-selected={!cur}>
                كل البطاقات {!cur && <Icon name="check" size={15} />}
              </button>
              {cards.length === 0 && <div className="px-4 py-3 text-xs text-mut">لا توجد بطاقات بعد. <Link href="/dashboard/cards" className="text-navy underline">أنشئ بطاقتك الأولى</Link></div>}
              {cards.map((c) => {
                const [st, tone] = STATUS_AR[c.status] ?? STATUS_AR.inactive;
                return (
                  <button key={c.id} onClick={() => pickCard(c.id)} className={`flex w-full items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-start hover:bg-canvas ${cur?.id === c.id ? "font-semibold text-navy" : ""}`} role="option" aria-selected={cur?.id === c.id}>
                    <span className="min-w-0 truncate">{c.name}</span>
                    <span className="flex shrink-0 items-center gap-1.5"><span className={`bd ${tone}`}>{st}</span>{cur?.id === c.id && <Icon name="check" size={15} />}</span>
                  </button>
                );
              })}
              <p className="border-t border-line bg-canvas px-4 py-2 text-[11px] text-mut">تُصفّى إحصاءات لوحة التحكم حسب البطاقة المختارة.</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        {trialDays !== null && (
          <Link href="/dashboard/settings" className="hidden whitespace-nowrap rounded-[4px] bg-amber px-3 py-1 text-xs font-semibold text-navy lg:inline">
            {trialDays <= 3 ? <>تنتهي تجربتك {trialDays <= 0 ? "اليوم" : <>بعد {trialDays === 1 ? "يوم واحد" : trialDays === 2 ? "يومين" : `${trialDays} أيام`}</>}: اشترك الآن</> : <>المتبقي من التجربة المجانية: {daysLeft(trialDays)}</>}
          </Link>
        )}

        {/* bell */}
        <div className="relative">
          <button onClick={openBell} className={circle} aria-label={unread > 0 ? `التنبيهات: ${badge} جديدة` : "التنبيهات"} aria-expanded={menu === "bell"}>
            <span className={ring}><Icon name="bell" size={15} /></span>
            {unread > 0 && <span className="absolute end-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber px-1 text-[10px] font-bold text-navy sm:-end-1 sm:-top-1"><span className="en">{badge}</span></span>}
          </button>
          {menu === "bell" && (
            <div className={`${pop} ${popMobile} end-0 w-[330px]`}>
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <b className="text-navy">آخر الأحداث</b>
                <span className="text-[11px] text-mut">عملاء جدد · مكافآت · تقييمات</span>
              </div>
              <div className="max-h-[60svh] overflow-y-auto">
                {events.length === 0 && <div className="px-4 py-8 text-center text-xs text-mut">لا توجد أحداث بعد. ستظهر هنا عند انضمام عميل أو صرف مكافأة أو وصول تقييم.</div>}
                {events.map((e) => {
                  const [ic, tone] = EVENT_ICON[e.kind];
                  return (
                    <Link key={e.id} href={e.href} onClick={() => setMenu(null)} className="flex items-start gap-2.5 border-b border-line px-4 py-2.5 last:border-0 hover:bg-canvas">
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${tone}`}><Icon name={ic} size={15} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px]">{e.text}</span>
                        <span className="block truncate text-[11px] text-mut">{e.sub} · {relTime(e.at)}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* info / help */}
        <div className="relative hidden sm:block">
          <button onClick={() => toggle("info")} className={circle} aria-label="المساعدة" aria-expanded={menu === "info"}><span className={ring}><Icon name="info" size={15} /></span></button>
          {menu === "info" && (
            <div className={`${pop} end-0 w-56`}>
              <button onClick={() => { setMenu(null); window.dispatchEvent(new Event(TOUR_EVENT)); }} className="block w-full px-4 py-2.5 text-start hover:bg-canvas">ابدأ الجولة التعريفية</button>
              <a href="/#faq" target="_blank" className="block px-4 py-2.5 hover:bg-canvas">الأسئلة الشائعة</a>
              <Link href="/scanner" target="_blank" className="block px-4 py-2.5 hover:bg-canvas">تطبيق الماسح</Link>
              <a href="/privacy" target="_blank" className="block px-4 py-2.5 hover:bg-canvas">سياسة الخصوصية</a>
              <a href="/terms" target="_blank" className="block px-4 py-2.5 hover:bg-canvas">الشروط والأحكام</a>
            </div>
          )}
        </div>

        {/* profile */}
        <div className="relative">
          <button onClick={() => toggle("profile")} className={circle} aria-label="الحساب" aria-expanded={menu === "profile"} title={initials}>
            <span className={ring}><Icon name="mgr" size={15} /></span>
          </button>
          {menu === "profile" && (
            <div className={`${pop} ${popMobile} end-0 w-56`}>
              <div className="border-b border-line px-4 py-3">
                <b className="block text-navy">{name}</b>
                <span className="en block truncate text-xs text-mut">{email}</span>
                <Link href="/dashboard/settings" onClick={() => setMenu(null)} className="bd bd-am mt-1.5 lg:hidden">{planName}{trialDays !== null ? ` · المتبقي من التجربة: ${daysLeft(trialDays)}` : ""}</Link>
              </div>
              <Link href="/dashboard/settings/personal" className="block px-4 py-2.5 hover:bg-canvas">الإعدادات الشخصية</Link>
              <Link href="/scanner" className="block px-4 py-2.5 hover:bg-canvas">تطبيق الماسح</Link>
              <div className="sm:hidden">
                {/* phones: the card switcher and help move here from the header */}
                <div className="border-t border-line bg-canvas px-4 py-1.5 text-[11px] font-semibold text-mut">البطاقة الحالية</div>
                <button onClick={() => pickCard("all")} aria-pressed={!cur} className={`flex w-full items-center justify-between px-4 py-2.5 text-start hover:bg-canvas ${!cur ? "font-semibold text-navy" : ""}`}>
                  كل البطاقات {!cur && <Icon name="check" size={15} />}
                </button>
                {cards.map((c) => (
                  <button key={c.id} onClick={() => pickCard(c.id)} aria-pressed={cur?.id === c.id} className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-start hover:bg-canvas ${cur?.id === c.id ? "font-semibold text-navy" : ""}`}>
                    <span className="min-w-0 truncate">{c.name}</span>
                    {cur?.id === c.id && <Icon name="check" size={15} />}
                  </button>
                ))}
                <div className="border-t border-line bg-canvas px-4 py-1.5 text-[11px] font-semibold text-mut">المساعدة</div>
                <button onClick={() => { setMenu(null); window.dispatchEvent(new Event(TOUR_EVENT)); }} className="block w-full px-4 py-2.5 text-start hover:bg-canvas">الجولة التعريفية</button>
                <a href="/#faq" target="_blank" className="block px-4 py-2.5 hover:bg-canvas">الأسئلة الشائعة</a>
              </div>
              <form action="/api/auth/logout" method="post" className="border-t border-line">
                <button className="flex w-full items-center gap-2 px-4 py-2.5 text-start text-bad hover:bg-canvas"><Icon name="logout" size={15} />تسجيل الخروج</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/* ---------------- Floating tour + help chat ---------------- */

/** Full-screen tools (card builder, automation editor) have their own bottom controls; the floaters would cover them. */
const hideFab = (p: string) => isBuilder(p) || /^\/dashboard\/automations\/[^/]+/.test(p);

const TOUR_SEEN = "silah:tour-seen";
const tourSeenListeners = new Set<() => void>();
function readTourSeen() {
  try {
    return localStorage.getItem(TOUR_SEEN) === "1";
  } catch {
    return false;
  }
}
function markTourSeen() {
  try {
    localStorage.setItem(TOUR_SEEN, "1");
  } catch {}
  tourSeenListeners.forEach((f) => f());
}

/** true while the page is being scrolled down (past the first screenful); false again on any scroll up or near the top. */
function useScrollingDown() {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const f = () => {
      const y = window.scrollY;
      if (y < 80 || y < last - 6) setDown(false);
      else if (y > last + 6) setDown(true);
      last = y;
    };
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return down;
}

export function Fab() {
  const p = usePathname();
  const [tour, setTour] = useState(false);
  const [chat, setChat] = useState(false);
  const down = useScrollingDown();
  // the «جولة» pill shows until the tour has been opened once; after that the tour lives in the help (ⓘ) and account menus
  const tourSeen = useSyncExternalStore(
    (cb) => {
      tourSeenListeners.add(cb);
      return () => tourSeenListeners.delete(cb);
    },
    readTourSeen,
    () => true,
  );
  useEffect(() => {
    const f = () => {
      setChat(false);
      setTour(true);
      markTourSeen();
    };
    window.addEventListener(TOUR_EVENT, f);
    return () => window.removeEventListener(TOUR_EVENT, f);
  }, []);
  if (hideFab(p)) return null;
  const hidden = down && !chat;
  return (
    <>
      <HelpChatSlot open={chat} onClose={() => setChat(false)} />
      {/* compact floaters (phones: only the chat button — the tour is in the account menu); they slide away while the page
          scrolls down so they never sit on content being read, and come back on the first scroll up */}
      <div
        className={`fixed bottom-[calc(72px+env(safe-area-inset-bottom))] end-3 z-30 flex items-center gap-2 transition-[opacity,transform] duration-200 md:bottom-4 md:end-4 ${hidden ? "pointer-events-none translate-y-3 opacity-0" : "opacity-100"}`}
        data-testid="dash-floaters"
        data-hidden={hidden ? "1" : undefined}
      >
        {!tourSeen && (
          <button onClick={() => { setChat(false); setTour(true); markTourSeen(); }} tabIndex={hidden ? -1 : undefined} className="hidden h-10 rounded-full bg-amber px-3.5 text-sm font-semibold text-navy shadow-lg hover:brightness-95 md:inline-block">جولة</button>
        )}
        <button onClick={() => setChat(!chat)} tabIndex={hidden ? -1 : undefined} className="grid h-11 w-11 place-items-center rounded-full bg-amber text-navy shadow-lg hover:brightness-95 md:h-10 md:w-10" aria-label={chat ? "إغلاق المساعدة" : "المساعدة"} aria-expanded={chat}>
          {chat ? <Icon name="x" size={20} /> : <Icon name="chat" size={20} />}
        </button>
      </div>
      <Tour open={tour} onClose={() => setTour(false)} />
    </>
  );
}

/** Chat panel anchored above the floaters. */
function HelpChatSlot({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <div className="fixed bottom-[calc(124px+env(safe-area-inset-bottom))] end-3 z-30 md:bottom-16 md:end-4">
      <HelpChat open={open} onClose={onClose} />
    </div>
  );
}
