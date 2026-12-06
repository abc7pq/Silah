"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Sheet } from "./Sheet";
import {
  CARD_PAGE_PATH,
  consentCovers,
  consentKey,
  CONSENT_VERSION,
  parseConsent,
  PROVIDER_LABEL,
  providersOf,
  type AnalyticsConsent,
  type AnalyticsIds,
  type AnalyticsProvider,
} from "@/lib/analytics";

/**
 * Consent-gated measurement on the customer pages (issue page, card page and its sub-pages).
 *
 * PDPL: nothing third-party is loaded, no cookie is set and no request leaves the page until the visitor taps «موافق».
 * «رفض» is as easy as «موافق» and is remembered the same way. The choice lives on the device per merchant
 * (localStorage, see consentKey); adding a provider later re-asks. A browser that sends Global Privacy Control is
 * treated as a «رفض» without a banner. With the choice saved, later visits load the tags straight away.
 *
 * The vendor snippets are written in code (no inline <script>, no innerHTML): the only values that reach them are ids
 * that passed validAnalyticsIds() on the server. The free-form `settings.analyticsScript` is never injected.
 *
 * Conversion: the card page is reached with `?new=1` right after an issue; with consent given, one GA4 `sign_up` is
 * sent per serial (remembered on the device so a reload does not count twice). Meta, TikTok and GTM get their
 * `CompleteRegistration` / `silah_signup` on the issue page instead (JoinForm calls `window.__silahSignup` right
 * before it leaves for the new card), because they are not loaded on the card page at all: its URL holds the serial,
 * the card's bearer key, and those tags report the page URL as they see it. GA4 on the card page reports
 * CARD_PAGE_PATH instead of the real URL (`page_location` / `page_path` overrides).
 */
type SignupHook = Window & { __silahSignup?: () => void };
type W = Window & {
  dataLayer?: unknown[];
  gtag?: (...a: unknown[]) => void;
  fbq?: ((...a: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; push?: unknown; loaded?: boolean; version?: string };
  _fbq?: unknown;
  ttq?: TtqStub;
  TiktokAnalyticsObject?: string;
};
type TtqStub = unknown[] & {
  methods?: string[];
  setAndDefer?: (t: TtqStub, e: string) => void;
  instance?: (t: string) => TtqStub;
  load?: (id: string) => void;
  page?: () => void;
  track?: (ev: string) => void;
  _i?: Record<string, TtqStub & { _u?: string }>;
  _t?: Record<string, number>;
  _o?: Record<string, unknown>;
} & Record<string, unknown>;

const TTQ_METHODS = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];

function addScript(src: string, provider: AnalyticsProvider) {
  if (document.querySelector(`script[data-analytics="${provider}"]`)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  s.dataset.analytics = provider;
  document.head.appendChild(s);
}

/** Load every configured tag (idempotent). Each vendor's official bootstrap, rewritten in code. */
function loadTags(ids: AnalyticsIds, hideUrl: boolean) {
  const w = window as W;
  if (ids.ga) {
    w.dataLayer = w.dataLayer || [];
    if (!w.gtag) {
      w.gtag = function gtag(...args: unknown[]) {
        w.dataLayer!.push(args);
      };
      w.gtag("js", new Date());
    }
    // the card page: the serial in the URL never reaches Google (see the header comment)
    const page = hideUrl ? { page_location: `${location.origin}${CARD_PAGE_PATH}`, page_path: CARD_PAGE_PATH, page_referrer: "" } : {};
    w.gtag("config", ids.ga, { anonymize_ip: true, ...page });
    addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.ga)}`, "ga");
  }
  if (ids.gtm) {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(ids.gtm)}`, "gtm");
  }
  if (ids.metaPixel) {
    if (!w.fbq) {
      const n: NonNullable<W["fbq"]> = function fbq(...args: unknown[]) {
        if (n.callMethod) n.callMethod(...args);
        else n.queue!.push(args);
      };
      n.push = n;
      n.loaded = true;
      n.version = "2.0";
      n.queue = [];
      w.fbq = n;
      w._fbq = n;
    }
    w.fbq("init", ids.metaPixel);
    w.fbq("track", "PageView");
    addScript("https://connect.facebook.net/en_US/fbevents.js", "metaPixel");
  }
  if (ids.tiktok) {
    w.TiktokAnalyticsObject = "ttq";
    const ttq = (w.ttq = w.ttq || ([] as unknown as TtqStub));
    if (!ttq.load) {
      ttq.methods = TTQ_METHODS;
      ttq.setAndDefer = (t, e) => {
        t[e] = (...args: unknown[]) => t.push([e, ...args]);
      };
      for (const m of TTQ_METHODS) ttq.setAndDefer(ttq, m);
      ttq.instance = (t) => {
        const e = (ttq._i?.[t] ?? []) as TtqStub;
        for (const m of TTQ_METHODS) ttq.setAndDefer!(e, m);
        return e;
      };
      ttq.load = (id) => {
        const url = "https://analytics.tiktok.com/i18n/pixel/events.js";
        ttq._i = ttq._i || {};
        ttq._i[id] = [] as unknown as TtqStub & { _u?: string };
        ttq._i[id]._u = url;
        ttq._t = ttq._t || {};
        ttq._t[id] = Date.now();
        ttq._o = ttq._o || {};
        ttq._o[id] = {};
        addScript(`${url}?sdkid=${encodeURIComponent(id)}&lib=ttq`, "tiktok");
      };
    }
    ttq.load!(ids.tiktok);
    ttq.page!();
  }
}

/** One sign-up conversion to the loaded tags: GA4 on the card page (`ga`), the others on the issue page (`others`). */
function trackSignup(ids: AnalyticsIds, which: "ga" | "others") {
  const w = window as W;
  if (which === "ga") {
    if (ids.ga && w.gtag) w.gtag("event", "sign_up", { method: "join" });
    return;
  }
  if (ids.gtm && w.dataLayer) w.dataLayer.push({ event: "silah_signup" });
  if (ids.metaPixel && w.fbq) w.fbq("track", "CompleteRegistration");
  if (ids.tiktok && w.ttq?.track) w.ttq.track("CompleteRegistration");
}

const read = (key: string) => {
  try {
    return parseConsent(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const save = (key: string, c: AnalyticsConsent) => {
  try {
    localStorage.setItem(key, JSON.stringify(c));
  } catch {}
};

export function Analytics({
  ids,
  merchantId,
  brand,
  policy,
  serial,
  dark = false,
  className = "",
}: {
  /** already validated on the server (validAnalyticsIds) */
  ids: AnalyticsIds;
  merchantId: string;
  brand: string;
  /** the merchant's full privacy text, shown from the banner's link */
  policy?: string;
  /** card page: the serial the sign-up conversion is counted for (once per device) */
  serial?: string;
  dark?: boolean;
  className?: string;
}) {
  const providers = providersOf(ids);
  const key = consentKey(merchantId);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const loaded = useRef(false);
  // `?new=1` is read once, during the first client render: the first-view toast strips it from the URL in its own
  // effect (before this component's effect re-runs under dev StrictMode), and the visitor may tap «موافق» much later
  const [fresh] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("new"));

  function apply(c: AnalyticsConsent) {
    if (c.choice !== "accept" || loaded.current) return;
    loaded.current = true;
    loadTags(ids, !!serial);
    if (!serial) {
      // issue page: JoinForm calls this right before it leaves for the new card (Meta / TikTok / GTM registration)
      (window as SignupHook).__silahSignup = () => trackSignup(ids, "others");
      return;
    }
    if (!fresh) return;
    const convKey = `silah-analytics-signup:${serial}`;
    try {
      if (localStorage.getItem(convKey) === "1") return;
      localStorage.setItem(convKey, "1");
    } catch {
      return;
    }
    trackSignup(ids, "ga");
  }

  useEffect(() => {
    if (!providers.length) return;
    const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
    const saved = read(key);
    if (consentCovers(saved, providers)) {
      apply(saved!);
      return;
    }
    if (gpc) return; // the browser already said no on the visitor's behalf
    const t = setTimeout(() => setOpen(true), 400);
    return () => clearTimeout(t);
    // ids/providers come from the server and never change on the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function choose(choice: "accept" | "reject") {
    const c: AnalyticsConsent = { v: CONSENT_VERSION, choice, at: Date.now(), providers };
    save(key, c);
    setOpen(false);
    apply(c);
  }

  if (!open) return null;
  const labels = providers.map((p) => PROVIDER_LABEL[p]).join("، ");
  return (
    <>
      <section
        role="region"
        aria-labelledby="an-consent-title"
        data-consent-banner
        className={`rounded-2xl px-3.5 py-3 text-[12.5px] leading-6 ring-1 ${dark ? "bg-white/[.08] text-white/90 ring-white/10" : "bg-white text-ink shadow-sm ring-line"} ${className}`}
      >
        <div className="flex items-start gap-2.5">
          <Icon name="eye" size={18} className={`mt-1 shrink-0 ${dark ? "text-amber" : "text-navy"}`} />
          <div className="min-w-0 flex-1">
            <h2 id="an-consent-title" className="text-[13.5px] font-bold">
              قياس الزيارات
            </h2>
            <p className={dark ? "text-white/75" : "text-mut"}>
              يستخدم <bdi>{brand}</bdi> أدوات قياس (<span className="en">{labels}</span>) لمعرفة أداء بطاقته. لا يُحمَّل أي منها قبل موافقتك، ويمكنك الرفض دون أن يتأثر عمل بطاقتك.
              {policy && (
                <>
                  {" "}
                  <button type="button" onClick={() => setMore(true)} className="underline underline-offset-4">
                    سياسة الخصوصية
                  </button>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={() => choose("accept")} data-consent-accept className={`min-h-10 flex-1 rounded-[10px] text-[13px] font-semibold ${dark ? "bg-amber text-navy" : "bg-navy text-white"}`}>
            موافق
          </button>
          <button type="button" onClick={() => choose("reject")} data-consent-reject className={`min-h-10 flex-1 rounded-[10px] text-[13px] font-semibold ring-1 ${dark ? "bg-white/10 text-white ring-white/15" : "bg-white text-ink ring-line"}`}>
            رفض
          </button>
        </div>
      </section>
      {policy && (
        <Sheet open={more} onClose={() => setMore(false)} title="سياسة الخصوصية" labelledBy="an-policy" dark={dark}>
          <p className={`whitespace-pre-line text-sm leading-7 ${dark ? "text-white/90" : "text-ink"}`}>{policy}</p>
        </Sheet>
      )}
    </>
  );
}
