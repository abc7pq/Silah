"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Sheet, copyText, useToast } from "./Sheet";
import { GuideSteps } from "./InstallGuide";
import type { Device } from "./lib";
import { PUBLIC_APP_URL, publicUrl } from "@/lib/publicUrl";

/* ---------------- install prompt store (beforeinstallprompt is fired once, early) ---------------- */
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: BIPEvent | null = null;
const subs = new Set<() => void>();
let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
    subs.forEach((f) => f());
  });
}
if (typeof window !== "undefined") listen();
function useInstallPrompt() {
  return useSyncExternalStore(
    (f) => {
      listen();
      subs.add(f);
      return () => subs.delete(f);
    },
    () => deferred,
    () => null,
  );
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true;
}

async function markInstalled(serial: string) {
  await fetch(`/api/pass/${serial}/install`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ via: "pwa" }) }).catch(() => null);
}

/**
 * Records installedVia=pwa when the card is launched from the home screen, and marks this browser as one that has
 * opened the card (httpOnly cookie via /api/pass/{serial}/seen) so re-registering with the same phone on this device
 * can open the existing card directly (other devices get the link by SMS instead — see /api/issue).
 */
export function StandaloneTracker({ serial, installed }: { serial: string; installed: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const k = `silah-seen:${serial}`;
    let seen = false;
    try {
      seen = localStorage.getItem(k) === "1";
    } catch {}
    if (seen) return;
    fetch(`/api/pass/${serial}/seen`, { method: "POST" })
      .then((r) => {
        if (r.ok)
          try {
            localStorage.setItem(k, "1");
          } catch {}
      })
      .catch(() => null);
  }, [serial]);
  useEffect(() => {
    if (installed) return;
    const done = () => markInstalled(serial).then(() => router.refresh());
    if (isStandalone()) done();
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, [serial, installed, router]);
  return null;
}

/* ---------------- push (real Web Push: service worker + VAPID subscription) ---------------- */
const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function b64ToBytes(b64: string) {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type PushResult = { ok: true } | { ok: false; reason: string; msg: string };

const PUSH_MSG: Record<string, string> = {
  unsupported: "متصفحك لا يدعم إشعارات الويب. على iPhone أضف البطاقة إلى الشاشة الرئيسية أولا ثم فعّل الإشعارات منها، أو استخدم Chrome على Android أو الكمبيوتر.",
  insecure: "الإشعارات تتطلب اتصالا آمنًا (https). افتح البطاقة من الرابط الآمن ثم حاول مجددًا.",
  denied: "الإشعارات محظورة في هذا المتصفح. اسمح بها من إعدادات الموقع (رمز القفل بجانب العنوان) ثم اضغط «تفعيل» مجددًا.",
  default: "لم يُمنح الإذن بعد. اضغط «تفعيل» مرة أخرى واختر «السماح».",
  error: "تعذّر تفعيل الإشعارات الآن. تحقق من اتصالك وحاول مرة أخرى.",
};

async function recordChoice(serial: string, permission: string) {
  await fetch(`/api/pass/${serial}/push`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optIn: false, permission }) }).catch(() => null);
}

function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function swRegistration() {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 8000))]);
  return reg;
}

/** register /sw.js → ask permission → pushManager.subscribe → POST /api/pass/{serial}/subscribe. Failures are recorded as opt-out. */
async function enablePush(serial: string): Promise<PushResult> {
  const fail = async (reason: string): Promise<PushResult> => {
    await recordChoice(serial, reason);
    return { ok: false, reason, msg: PUSH_MSG[reason] ?? PUSH_MSG.error };
  };
  if (!pushSupported() || !VAPID_KEY) return fail("unsupported");
  if (!window.isSecureContext) return fail("insecure");
  try {
    const reg = await swRegistration();
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") return fail(perm === "denied" ? "denied" : "default");
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_KEY) }));
    const r = await fetch(`/api/pass/${serial}/subscribe`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), permission: perm }) });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: "error", msg: j.error || PUSH_MSG.error };
    }
    return { ok: true };
  } catch (e) {
    console.warn("[push] enable failed", e);
    return fail("error");
  }
}

/** Unsubscribe this browser from the card's notifications (used when the card is removed). */
async function disablePush(serial: string) {
  try {
    if (!pushSupported()) return;
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    const r = await fetch(`/api/pass/${serial}/subscribe`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    const j = (await r.json().catch(() => ({}))) as { keep?: boolean };
    if (r.ok && !j.keep) await sub.unsubscribe();
  } catch {
    /* best effort — the server deletes the card's subscriptions anyway */
  }
}

export function NotifyBar({ serial, device = "Desktop" }: { serial: string; device?: Device }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [guide, setGuide] = useState(false);
  // iPhone / iPad in a Safari tab: web push only exists once the card is on the home screen, so say that up front
  // instead of an «تفعيل» button that can only fail (K3)
  const iosTab = useSyncExternalStore(
    noopSubscribe,
    () => !pushSupported() && !isStandalone() && (device === "iPhone" || /iPhone|iPad|iPod/.test(navigator.userAgent)),
    () => false,
  );
  if (iosTab)
    return (
      <div className="rounded-2xl bg-white/[.07] px-3.5 py-2 ring-1 ring-white/10" data-push-ios>
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-[13px] leading-5 text-white/85">
            <Icon name="bell" size={17} className="shrink-0 text-amber" /> أضف البطاقة إلى الشاشة الرئيسية لتصلك الإشعارات
          </span>
          <button type="button" onClick={() => setGuide(true)} className="min-h-11 shrink-0 rounded-full bg-white/15 px-4 text-[12.5px] font-semibold text-white">
            دليل التثبيت
          </button>
        </div>
        <InstallGuideSheet open={guide} onClose={() => setGuide(false)} device={device === "Desktop" ? "iPhone" : device} serial={serial} />
      </div>
    );
  return (
    <div className="rounded-2xl bg-white/[.07] px-3.5 py-2 ring-1 ring-white/10">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 text-[13px] leading-5 text-white/85">
          <Icon name="bell" size={17} className="shrink-0 text-amber" /> فعّل الإشعارات لتصلك تحديثات رصيدك
        </span>
        <button
          type="button"
          aria-busy={busy}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg("");
            const r = await enablePush(serial);
            if (r.ok) router.refresh();
            else {
              setMsg(r.msg);
              setBusy(false);
            }
          }}
          className="min-h-11 shrink-0 rounded-full bg-amber px-4 text-[12.5px] font-semibold text-navy disabled:opacity-60"
        >
          {busy ? "لحظة…" : "تفعيل الإشعارات"}
        </button>
      </div>
      {msg && (
        <p role="alert" className="mt-2 text-[12px] leading-5 text-amber-200" data-push-error>
          {msg}
        </p>
      )}
    </div>
  );
}

export function PushChoice({ serial, next }: { serial: string; next: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "yes" | "no">("");
  const [msg, setMsg] = useState("");
  return (
    <div className="space-y-2.5">
      {msg && (
        <p role="alert" className="rounded-2xl bg-white/10 px-3.5 py-2.5 text-[13px] leading-6 text-amber-200" data-push-error>
          {msg}
        </p>
      )}
      <button
        disabled={!!busy}
        onClick={async () => {
          setBusy("yes");
          setMsg("");
          const r = await enablePush(serial);
          if (r.ok) router.replace(next);
          else {
            setMsg(r.msg);
            setBusy("");
          }
        }}
        className="w-full rounded-2xl bg-amber py-3.5 text-[15px] font-semibold text-navy shadow-lg disabled:opacity-60"
      >
        {busy === "yes" ? "جاري التفعيل…" : msg ? "المحاولة مجددًا" : "تفعيل"}
      </button>
      <button
        disabled={!!busy}
        onClick={async () => {
          setBusy("no");
          if (!msg) await recordChoice(serial, "declined");
          router.replace(next);
        }}
        className="w-full rounded-2xl bg-white/10 py-3.5 text-[15px] font-medium text-white/90 disabled:opacity-60"
      >
        {msg ? "متابعة إلى البطاقة" : "لا شكرًا"}
      </button>
    </div>
  );
}

/* ---------------- install ---------------- */
export function InstallGuideSheet({ open, onClose, device, serial }: { open: boolean; onClose: () => void; device: Device; serial: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"ios" | "android">(device === "Android" ? "android" : "ios");
  // a phone sees only its own steps (iPhone: Safari's share button, never Android's ⋮ menu); a computer can pick
  const platform = device === "iPhone" ? "ios" : device === "Android" ? "android" : tab;
  const otherIosBrowser = useSyncExternalStore(
    noopSubscribe,
    () => device === "iPhone" && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|Snapchat|TikTok|Twitter|Line\//.test(navigator.userAgent),
    () => false,
  );
  return (
    <Sheet open={open} onClose={onClose} title="طريقة التثبيت على الشاشة الرئيسية" labelledBy="sh-guide" dark>
      {otherIosBrowser && (
        <p className="mb-3 rounded-xl bg-amber/15 px-3 py-2 text-[13px] leading-6 text-amber-100" data-open-in-safari>
          افتح هذه الصفحة في Safari أولا: انسخ الرابط والصقه في Safari، ثم اتبع الخطوات.
        </p>
      )}
      <div className={`mb-4 grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1 text-[13px] ${device === "Desktop" ? "" : "hidden"}`} role="group" aria-label="نوع الجوال">
        {(
          [
            ["ios", "iPhone (Safari)"],
            ["android", "Android (Chrome)"],
          ] as const
        ).map(([k, t]) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={`en min-h-11 rounded-lg font-medium ${tab === k ? "bg-white text-navy" : "text-white/80"}`}
          >
            {t}
          </button>
        ))}
      </div>
      <GuideSteps platform={platform} />
      <button
        onClick={async () => {
          await markInstalled(serial);
          onClose();
          router.refresh();
        }}
        className="mt-5 w-full rounded-2xl bg-amber py-3 text-[14px] font-semibold text-navy"
      >
        أضفتها إلى الشاشة الرئيسية
      </button>
      <button onClick={onClose} className="mt-2 w-full rounded-2xl bg-white/10 py-3 text-[14px] text-white/85">
        لاحقًا
      </button>
    </Sheet>
  );
}

function useInstall(serial: string, device: Device) {
  const router = useRouter();
  const evt = useInstallPrompt();
  const [guide, setGuide] = useState(false);
  const start = useCallback(async () => {
    if (evt) {
      await evt.prompt();
      const c = await evt.userChoice.catch(() => ({ outcome: "dismissed" as const }));
      deferred = null;
      subs.forEach((f) => f());
      if (c.outcome === "accepted") {
        await markInstalled(serial);
        router.refresh();
      }
    } else setGuide(true);
  }, [evt, serial, router]);
  const sheet = <InstallGuideSheet open={guide} onClose={() => setGuide(false)} device={device} serial={serial} />;
  return { start, sheet, openGuide: () => setGuide(true), native: !!evt };
}

const DISMISS_KEY = "silah-install-dismissed";

function isMobileDevice(device: Device) {
  if (typeof window === "undefined") return false;
  // UA says phone, or a touch-first pointer (covers iPadOS / Android tablets reporting a desktop UA). Never on mouse desktops.
  return device !== "Desktop" || !!window.matchMedia?.("(pointer: coarse)").matches;
}

/**
 * Install prompt for the card page: a compact, NON-modal bottom sheet, mobile only, shown ~3 s after load or on the
 * first scroll, never on desktop. A spacer of the sheet's height is added under the page and, when it opens, the page
 * scrolls just enough to keep the card's barcode above it. Dismissal is remembered on this device (localStorage).
 * `via` = the wallet the customer picked on the issue page (not available yet) — explained in the sheet.
 */
export function InstallPrompt({ serial, device, installed, brand, via }: { serial: string; device: Device; installed: boolean; brand: string; via: string }) {
  const [open, setOpen] = useState(false);
  const [h, setH] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const { start, sheet } = useInstall(serial, device);
  const key = `${DISMISS_KEY}:${serial}`;
  useEffect(() => {
    if (installed || isStandalone() || !isMobileDevice(device)) return;
    try {
      if (localStorage.getItem(key) === "1") return;
    } catch {}
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setOpen(true);
    };
    const t = setTimeout(show, via ? 1500 : 3000);
    const onScroll = () => window.scrollY > 8 && show();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onScroll);
    };
  }, [installed, device, key, via]);

  // keep the barcode clear of the sheet: reserve its height under the page and nudge the scroll if they overlap
  useEffect(() => {
    if (!open || !ref.current) return;
    const sh = ref.current.offsetHeight;
    setH(sh);
    const code = document.querySelector("[data-pass-barcode]");
    if (!code) return;
    requestAnimationFrame(() => {
      const r = code.getBoundingClientRect();
      const limit = window.innerHeight - sh - 12;
      if (r.top < window.innerHeight && r.bottom > limit) window.scrollBy({ top: r.bottom - limit, behavior: "smooth" });
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });

  function dismiss() {
    setOpen(false);
    setH(0);
    try {
      localStorage.setItem(key, "1");
    } catch {}
  }

  return (
    <>
      {open && <div aria-hidden="true" style={{ height: h }} data-install-spacer />}
      {open && (
        <div
          ref={ref}
          role="dialog"
          aria-modal="false"
          aria-labelledby="install-title"
          data-install-sheet
          className="lp-modal-box fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md rounded-t-[22px] bg-[#1A1F2B] px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 text-white shadow-[0_-12px_30px_rgba(0,0,0,.45)] ring-1 ring-white/10"
        >
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber text-navy">
              <Icon name="phone" size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="install-title" className="truncate text-[14.5px] font-bold">
                ثبّت بطاقة <bdi>{brand}</bdi>
              </h2>
              <p className="text-[12px] leading-5 text-white/75">
                {via ? `إضافة البطاقة إلى ${via} غير متاحة بعد، ثبّتها على الشاشة الرئيسية بدلا منها.` : "افتحها بلمسة واحدة من الشاشة الرئيسية."}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                dismiss();
                await start();
              }}
              className="min-h-11 shrink-0 rounded-full bg-amber px-4 text-[13.5px] font-semibold text-navy"
            >
              تثبيت
            </button>
            <button type="button" onClick={dismiss} aria-label="إخفاء اقتراح التثبيت" className="-me-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/70">
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>
      )}
      {sheet}
    </>
  );
}

const FIRST_VIEW: Record<string, string> = {
  new: "تم إصدار بطاقتك 🎉 اعرضها للموظف عند كل زيارة.",
  newTest: "تم إصدار بطاقتك 🎉 — بطاقة تجريبية لم يفعّلها النشاط بعد",
  existing: "هذه بطاقتك المسجّلة مسبقًا برصيدها الحالي.",
  restored: "أعدنا تفعيل بطاقتك السابقة برصيدها المحفوظ.",
};

/**
 * One toast for the first view of a card (issued / existing / restored, merged with the test-mode note).
 * Fixed overlay (no layout shift), announced via role=status, auto-dismisses after ~5 s (paused while hovered or
 * focused), dismissible, and strips its ?new=1 / ?existing=1 / ?restored=1 flag from the address so a reload or a
 * shared link doesn't show it again.
 * inline: shown in the page flow instead of over it (used while the wallet hand-off banner is on screen, so the toast
 * never covers its «إضافة» button); it then stays until closed, so nothing jumps when it would have timed out.
 */
export function FirstViewToast({ kind, test, inline = false }: { kind: "new" | "existing" | "restored"; test: boolean; inline?: boolean }) {
  const [dismissed, setDismissed] = useState(false);
  const [hold, setHold] = useState(false);
  // empty on the server / during hydration, filled right after mount so screen readers announce it
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const msg = mounted && !dismissed ? (kind === "new" && test ? FIRST_VIEW.newTest : FIRST_VIEW[kind] + (test && kind !== "new" ? " (بطاقة تجريبية)" : "")) : "";
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      ["new", "existing", "restored", "via"].forEach((k) => u.searchParams.delete(k));
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch {}
  }, [kind, test]);
  useEffect(() => {
    if (!msg || hold || inline) return;
    const t = setTimeout(() => setDismissed(true), 5000);
    return () => clearTimeout(t);
  }, [msg, hold, inline]);
  return (
    <div
      role="status"
      aria-live="polite"
      className={inline ? (msg ? "mb-3 flex justify-center" : "") : "pointer-events-none fixed inset-x-0 top-[max(10px,env(safe-area-inset-top))] z-40 flex justify-center px-3"}
      data-first-toast={inline ? "inline" : ""}
    >
      {msg && (
        <div
          onMouseEnter={() => setHold(true)}
          onMouseLeave={() => setHold(false)}
          onFocus={() => setHold(true)}
          onBlur={() => setHold(false)}
          className={`lp-modal pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl py-1 pe-1 ps-4 text-[13.5px] font-medium leading-6 shadow-[0_10px_30px_rgba(0,0,0,.45)] ring-1 ${
            test ? "bg-[#3B2A05] text-amber-100 ring-amber/40" : "bg-[#0E3B2C] text-emerald-50 ring-emerald-400/30"
          }`}
        >
          <span className="min-w-0 flex-1 py-1.5">{msg}</span>
          <button type="button" onClick={() => setDismissed(true)} aria-label="إغلاق الرسالة" className="grid h-11 w-11 shrink-0 place-items-center rounded-full">
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

/** "Add to Home Screen" + "Install guide" buttons on the details view. */
export function InstallActions({ serial, device, installed }: { serial: string; device: Device; installed: boolean }) {
  const { start, sheet, openGuide } = useInstall(serial, device);
  return (
    <div className="space-y-2">
      <button onClick={start} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-[14px] font-medium text-white">
        <Icon name="phone" size={17} /> {installed ? "مثبّتة على الشاشة الرئيسية ✓" : "أضف إلى الشاشة الرئيسية"}
      </button>
      <button onClick={openGuide} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-[14px] font-medium text-white">
        <Icon name="info" size={17} /> دليل التثبيت
      </button>
      {sheet}
    </div>
  );
}

/* ---------------- share / remove ---------------- */
const noopSubscribe = () => () => {};
export function ShareCard({ path, brand, bonus }: { path: string; brand: string; bonus: string }) {
  const { toast, toastNode } = useToast();
  // public link: NEXT_PUBLIC_APP_URL when set, else this browser's origin (server renders the bare path until then)
  const url = useSyncExternalStore(
    noopSubscribe,
    () => publicUrl(path),
    () => (PUBLIC_APP_URL ? publicUrl(path) : path),
  );
  return (
    <div>
      {bonus && <p className="mb-2.5 text-[12.5px] leading-6 text-white/75">{bonus}</p>}
      <div dir="ltr" className="en mb-2.5 truncate rounded-xl bg-black/30 px-3 py-2 text-[12px] text-white/70" data-share-link>
        {url}
      </div>
      <button
        onClick={async () => {
          const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
          if (nav.share) {
            try {
              await nav.share({ title: brand, text: `انضم إلى بطاقة ${brand} واحصل على مكافآتك`, url });
              return;
            } catch (e) {
              if ((e as Error)?.name === "AbortError") return;
            }
          }
          toast((await copyText(url)) ? "تم نسخ رابط الدعوة" : "تعذّر النسخ، انسخ الرابط يدويًا");
        }}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber py-3 text-[14px] font-semibold text-navy"
      >
        <Icon name="share" size={17} /> مشاركة البطاقة
      </button>
      {toastNode}
    </div>
  );
}

export function RemoveCard({ serial }: { serial: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-500/15 py-3 text-[14px] font-medium text-red-300">
        <Icon name="trash" size={17} /> إزالة البطاقة
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="إزالة البطاقة؟" labelledBy="sh-remove" dark>
        <p className="text-[13.5px] leading-7 text-white/80">
          ستُزال البطاقة من جوالك ولن تصلك إشعاراتها. يبقى رصيدك محفوظًا لدى النشاط التجاري، ويمكنك استعادة البطاقة لاحقًا بالتسجيل من جديد برقم جوالك نفسه.
        </p>
        {err && <p className="mt-3 rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</p>}
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await disablePush(serial);
            const r = await fetch(`/api/pass/${serial}/remove`, { method: "POST" }).catch(() => null);
            if (r?.ok) {
              setOpen(false);
              router.refresh();
            } else {
              setErr("تعذّرت إزالة البطاقة، حاول مرة أخرى");
              setBusy(false);
            }
          }}
          className="mt-5 w-full rounded-2xl bg-red-500 py-3.5 text-[15px] font-semibold text-white disabled:opacity-60"
        >
          {busy ? "لحظة…" : "نعم، أزل البطاقة"}
        </button>
        <button onClick={() => setOpen(false)} className="mt-2 w-full rounded-2xl bg-white/10 py-3 text-[14px] text-white/85">
          إلغاء
        </button>
      </Sheet>
    </>
  );
}
