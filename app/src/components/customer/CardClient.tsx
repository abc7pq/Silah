"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { arRelative } from "./lib";

/** After this long without a change the poll slows down to SLOW_EVERY (a card left open on a table all afternoon). */
const SLOW_AFTER_MS = 120_000;
const SLOW_EVERY = 30_000;

/**
 * Keeps the card live after a scan: polls the card's change token (GET /api/pass/{serial}/version — one indexed query)
 * every `every` ms while the page is visible and online, and re-renders the route (router.refresh, the full RSC
 * render) only when the token differs from `v`, the one this HTML was rendered with. Backs off to 30 s after two
 * minutes without a change; a change, a return to the foreground or coming back online resets the pace.
 */
export function LiveRefresh({ serial, v, every = 8000 }: { serial: string; v: string; every?: number }) {
  const router = useRouter();
  // the token this screen shows: the server prop after each render, the last polled value between renders
  const seen = useRef(v);
  useEffect(() => {
    seen.current = v;
  }, [v]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let inflight = false;
    let lastChange = Date.now();
    const schedule = (ms = Date.now() - lastChange > SLOW_AFTER_MS ? SLOW_EVERY : every) => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(tick, ms);
    };
    const tick = async () => {
      // hidden / offline: skip this round (a failed refresh would turn into a full reload); the offline note explains
      // the age of the data
      if (document.visibilityState !== "visible" || navigator.onLine === false || inflight) return schedule();
      inflight = true;
      try {
        const r = await fetch(`/api/pass/${serial}/version`, { cache: "no-store", credentials: "same-origin" });
        if (r.ok) {
          const { v: now } = (await r.json()) as { v?: unknown };
          if (typeof now === "string" && now !== seen.current) {
            // remembered here too: should the refreshed HTML carry the same token, the poll does not refresh again
            seen.current = now;
            lastChange = Date.now();
            router.refresh();
          }
        }
      } catch {}
      inflight = false;
      schedule();
    };
    // back in the foreground: check at once and poll at the fast pace again
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      lastChange = Date.now();
      schedule(0);
    };
    // back online: the screen may be a cached copy (see OfflineCard) — refresh outright, as before
    const back = () => {
      lastChange = Date.now();
      router.refresh();
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", back);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", back);
    };
  }, [router, serial, every]);
  return null;
}

const CARD_CACHE = "silah-card-v1";
const STALE_MS = 90_000;
/** a server/phone clock difference up to this is skew, not age (phones are often a few minutes off) */
const SKEW_TOLERANCE_MS = 10 * 60e3;
/** Cache key prefix of the per-page asset lists (JSON array of URLs) that cacheCardPage keeps for its trim. */
const ASSET_INDEX = "/__silah-assets";

/**
 * Drop the /_next/static chunks of builds nobody opens any more. Every build hashes its chunks differently, so without
 * this the cache grew by a full build on each deploy, forever. Kept: the chunks any card page stored on this device
 * (its own list, written by cacheCardPage — the card page and its details page load different chunks, and two cards
 * from two merchants may sit in one browser), the page HTML entries, manifests, icons and fonts.
 */
async function trimStaticChunks(c: Cache) {
  const keys = await c.keys();
  const keep = new Set<string>();
  for (const k of keys) {
    if (!new URL(k.url).pathname.startsWith(`${ASSET_INDEX}/`)) continue;
    const list = (await (await c.match(k))?.json().catch(() => null)) as unknown;
    if (Array.isArray(list)) list.forEach((u) => typeof u === "string" && keep.add(u));
  }
  await Promise.all(keys.filter((k) => new URL(k.url).pathname.startsWith("/_next/static/") && !keep.has(k.url)).map((k) => c.delete(k).catch(() => null)));
}

/** Caches this card page and everything it loaded (scripts, styles, fonts, images) so it opens without network. */
async function cacheCardPage() {
  if (!("caches" in window) || !window.isSecureContext) return;
  const c = await caches.open(CARD_CACHE);
  const own = (u: string) => {
    try {
      const x = new URL(u, location.href);
      return x.origin === location.origin && !x.pathname.startsWith("/api/") && !x.pathname.startsWith("/__nextjs");
    } catch {
      return false;
    }
  };
  const assets = performance
    .getEntriesByType("resource")
    .map((e) => e.name)
    .filter((u) => own(u) && /\/_next\/static\/|\.(png|svg|webp|jpe?g|woff2?)(\?|$)/.test(u));
  // the page itself (and its manifest) unless the service worker already stored this visit (it caches controlled visits)
  if (!navigator.serviceWorker?.controller || !(await c.match(location.pathname))) {
    const manifest = document.querySelector<HTMLLinkElement>("link[rel=manifest]")?.getAttribute("href");
    await Promise.all([location.pathname, manifest].filter(Boolean).map((u) => c.add(new Request(u!, { credentials: "same-origin" })).catch(() => null)));
  }
  const wanted = [...new Set(assets)];
  await Promise.all(
    wanted.map(async (u) => {
      if (!(await c.match(u))) await c.add(u).catch(() => null);
    }),
  );
  // this page's chunk list (absolute URLs, as cache keys are), then the trim of what no stored page needs any more
  const chunks = wanted.filter((u) => new URL(u).pathname.startsWith("/_next/static/"));
  if (chunks.length) {
    await c.put(new Request(`${ASSET_INDEX}${location.pathname}`), new Response(JSON.stringify(chunks), { headers: { "content-type": "application/json" } })).catch(() => null);
    await trimStaticChunks(c).catch(() => null);
  }
}

/**
 * Offline support for the card page: registers the service worker (network-first for this page, cache fallback) and
 * stores the page with its assets, so the barcode still opens with no connection. Shows «آخر تحديث منذ …» when the
 * page came from the cache or the phone is offline. `renderedAt` = server time the HTML was made.
 */
export function OfflineCard({ renderedAt }: { renderedAt: number }) {
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(renderedAt);
  // the age of this copy is measured on the phone's own clock from the moment it mounted; the server/phone difference
  // at mount counts only when it is far too large to be clock skew (a cached copy from long ago), so a phone a few
  // minutes off never sees a false «آخر تحديث» note (review 2026-12-21, PH-5)
  // measured in the effect, not in the first render: the server HTML (and a cached copy of it) holds the empty note,
  // so the first client render must match it (review R40-CLI-2)
  const [mount, setMount] = useState({ at: renderedAt, ageAtArrival: 0 });
  const measured = useRef(false);
  useEffect(() => {
    const upd = () => {
      if (!measured.current) {
        measured.current = true;
        const skew = Date.now() - renderedAt;
        setMount({ at: Date.now(), ageAtArrival: Math.abs(skew) > SKEW_TOLERANCE_MS ? Math.max(0, skew) : 0 });
      }
      setOnline(navigator.onLine !== false);
      setNow(Date.now());
    };
    upd();
    const t = setInterval(() => setNow(Date.now()), 30_000);
    window.addEventListener("online", upd);
    window.addEventListener("offline", upd);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", upd);
      window.removeEventListener("offline", upd);
    };
  }, [renderedAt]);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    // register once the page is idle (never competes with the card's first paint); failures are harmless
    const go = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
      if (navigator.onLine !== false) cacheCardPage().catch(() => null);
    };
    if (document.readyState === "complete") setTimeout(go, 300);
    else window.addEventListener("load", () => setTimeout(go, 300), { once: true });
  }, []);
  const ageMs = mount.ageAtArrival + Math.max(0, now - mount.at);
  const stale = ageMs > STALE_MS;
  if (online && !stale) return <div role="status" aria-live="polite" className="sr-only" />;
  return (
    <div role="status" aria-live="polite" data-cache-note className="mb-3 flex items-center gap-2 rounded-2xl bg-white/[.07] px-3.5 py-2 text-[12.5px] leading-5 text-white/80 ring-1 ring-white/10">
      <Icon name="clock" size={16} className="shrink-0 text-amber" />
      <span>
        {online ? "" : "أنت غير متصل بالإنترنت — "}
        آخر تحديث {arRelative(new Date(now - ageMs), new Date(now))}. يمكنك عرض الرمز للموظف كالمعتاد.
      </span>
    </div>
  );
}

/** Rating box on the card page. `id` is the customer card's database id (POST /api/feedback accepts `id` or `serial`). */
export function Feedback({ id }: { id: string }) {
  const [rating, setRating] = useState(0);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [comment, setComment] = useState("");
  if (sent) return <p role="status" className="text-center text-sm text-emerald-700">شكرًا لتقييمك!</p>;
  return (
    <div>
      <div className="flex justify-center" dir="ltr" role="group" aria-label="التقييم من 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} من 5`} aria-pressed={n <= rating} className={`grid h-11 w-11 place-items-center ${n <= rating ? "text-amber" : "text-slate-400"}`}>
            <Icon name="star" size={28} strokeWidth={1.5} style={{ fill: n <= rating ? "currentColor" : "none" }} />
          </button>
        ))}
      </div>
      {rating > 0 && (
        <div className="mt-2">
          <textarea aria-label="تعليقك على التجربة (اختياري)" value={comment} onChange={(e) => setComment(e.target.value)} className="inp h-16 text-sm" placeholder="أخبرنا عن تجربتك (اختياري)" />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr("");
              // a 4xx/5xx or a dropped connection is not «sent»: the button comes back so the customer can retry
              const r = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, rating, comment }) }).catch(() => null);
              const j = r ? ((await r.json().catch(() => ({}))) as { error?: string; limited?: boolean }) : {};
              // «وصلنا تقييمك، غدًا» (429, limited) is a sent rating, not a failure; otherwise the server's reason (review 2026-12-19B, L7)
              if (r?.ok || j.limited) return setSent(true);
              setErr(j.error || "تعذّر إرسال التقييم، حاول مرة أخرى.");
              setBusy(false);
            }}
            className="btn mt-2 w-full disabled:opacity-60"
          >
            {busy ? "جاري الإرسال…" : "إرسال التقييم"}
          </button>
          <p role="status" aria-live="polite" className={`mt-2 text-center text-sm text-red-700 ${err ? "" : "sr-only"}`} data-feedback-error={err ? "" : undefined}>
            {err}
          </p>
        </div>
      )}
    </div>
  );
}
