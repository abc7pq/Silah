"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Mark } from "@/components/Brand";
import { arCount } from "@/components/dashboard/plural";
import type { ScanCard } from "@/lib/scanner";
import { CameraView } from "./Camera";
import { CardScreen, ChangeText, StampStrip, type ActionResult, type QueueInput } from "./CardScreen";
import { latinDigits } from "@/lib/digits";
import { flashFor, ProblemSheet, SuccessFlash, type FlashInfo, type Problem } from "./Flash";
import { useOutbox } from "./queue";
import { RecentOps, UndoDialog, type RecentItem } from "./Recent";
import { KioskRun, KioskSetup, type Program } from "./Kiosk";
import { SIcon } from "./icons";
import { copyText, DEFAULT_KIOSK, DEFAULT_PREFS, deviceId, feedback, loadKiosk, loadPrefs, post, saveKiosk, savePrefs, unlockAudio, type KioskPrefs, type Prefs } from "./prefs";
import { useDialog } from "./useDialog";
import { useClearScannerShell, useScannerOffline } from "./offline";
import type { PermissionKey } from "@/lib/permissions";

/** «عملية واحدة معلّقة / عمليتان معلّقتان / 3 عمليات معلّقة / 12 عملية معلّقة». */
const PENDING_OPS: [string, string, string, string] = ["عملية واحدة معلّقة", "عمليتان معلّقتان", "عمليات معلّقة", "عملية معلّقة"];

export function ScannerLogin() {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useClearScannerShell();
  return (
    <main className="mx-auto flex min-h-svh max-w-sm flex-col justify-center px-6 text-center">
      <Mark size={56} className="mx-auto mb-3 rounded-2xl" />
      <h1 className="text-lg font-bold text-navy">ماسح صِلة</h1>
      <p className="sub">سجّل الدخول بحساب الموظف</p>
      <form method="post"
        className="mt-6 text-start"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          const r = await post("/api/scanner/login", Object.fromEntries(new FormData(e.currentTarget)));
          if (r.ok) router.refresh();
          else {
            setErr(r.data.error || "تعذّر الدخول");
            setBusy(false);
          }
        }}
      >
        <input name="email" type="email" required placeholder="البريد" aria-label="البريد" className="inp en min-h-11 text-end" autoComplete="username" />
        <input name="password" type="password" required placeholder="كلمة المرور" aria-label="كلمة المرور" className="inp en mt-2 min-h-11 text-end" autoComplete="current-password" />
        {err && <p className="mt-2 text-sm text-bad" role="alert">{err}</p>}
        <button disabled={busy} className="btn mt-3.5 w-full py-3">{busy ? "جاري الدخول…" : "تسجيل الدخول"}</button>
      </form>
      <p className="sub mt-4 text-[11px]">نسيت كلمة المرور؟ يعيّنها لك صاحب المتجر من صفحة الموظفين. ويمكن للمالك الدخول ببيانات لوحة التحكم.</p>
    </main>
  );
}

/* ---------- search (iOS-style alert with live results) ---------- */
function SearchDialog({ onPick, onClose, announce, codeOnly = false }: { onPick: (c: ScanCard) => void; onClose: () => void; announce: (t: string) => void; codeOnly?: boolean }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<ScanCard[]>([]);
  const [msg, setMsg] = useState("");
  /** the server refused the search for a missing permission: shown as a clear notice, not as "not found" */
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const ref = useDialog<HTMLDivElement>(onClose);
  // `onPick` is a new function on every parent render; reading it through a ref keeps `run` stable, so the
  // as-you-type timer below is not re-armed by unrelated renders (it used to fire after «بحث» and replace the
  // explicit search, which then never opened the single result).
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const run = useCallback(async (text: string, explicit: boolean) => {
    const id = ++seq.current;
    // «٠٥٥…» typed on an Arabic keyboard searches like «055…»
    const q = latinDigits(text.trim());
    setDenied(false);
    if (q.length < 2) {
      setRes([]);
      setMsg(explicit ? "اكتب حرفين على الأقل" : "");
      return;
    }
    // digits still being typed (a phone or serial needs more): no «not found» before the number is complete
    const digitsOnly = /^[\d\s-]+$/.test(q);
    const partial = !explicit && digitsOnly && q.replace(/\D/g, "").length < 9;
    if (!explicit && digitsOnly && q.replace(/\D/g, "").length < 4) {
      setRes([]);
      setMsg("");
      return;
    }
    setLoading(true);
    const r = await post<{ cards: ScanCard[]; denied?: string }>("/api/scanner/lookup", { q });
    if (id !== seq.current) return;
    setLoading(false);
    const cards = r.data.cards ?? [];
    setRes(cards);
    const isDenied = !cards.length && !!r.data.denied;
    setDenied(isDenied);
    const m = cards.length || (partial && !isDenied) ? "" : r.data.error || "لا توجد نتائج";
    setMsg(m);
    announce(cards.length ? `${arCount(cards.length, ["نتيجة واحدة", "نتيجتان", "نتائج", "نتيجة"])} — ${cards.map((c) => c.customer).slice(0, 3).join("، ")}` : m);
    if (explicit && cards.length === 1) pickRef.current(cards[0]);
  }, [announce]);

  useEffect(() => {
    timer.current = setTimeout(() => void run(q, false), 300);
    return () => clearTimeout(timer.current);
  }, [q, run]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14svh] sm:px-8" onClick={onClose}>
      <div
        ref={ref}
        data-scanner-dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby="sc-search-title"
        className="w-full max-w-[340px] overflow-hidden rounded-[14px] bg-white text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
      <form method="post"
        onSubmit={(e) => {
          e.preventDefault();
          clearTimeout(timer.current);
          void run(q, true);
        }}
      >
        <div className="px-4 pt-4">
          <h2 id="sc-search-title" className="text-[16px] font-bold text-navy">البحث عن عميل</h2>
          <p className="mt-0.5 text-[12.5px] text-mut" data-testid="search-hint">{codeOnly ? "برقم البطاقة فقط (البحث بالاسم والجوال يحتاج صلاحية «رؤية بيانات العملاء»)" : "رقم البطاقة، الاسم، الجوال أو البريد"}</p>
          <input
            data-autofocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="بحث"
            type="search"
            enterKeyHint="search"
            className="mt-3 min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy sm:text-sm"
            placeholder={codeOnly ? "مثال: 960063-123-456" : "مثال: 960063 أو سارة"}
          />
        </div>
        <div className="mt-3 max-h-[38svh] overflow-y-auto text-start">
          {res.map((c) => (
            <button
              type="button"
              key={c.id}
              onClick={() => onPick(c)}
              className="flex min-h-14 w-full items-center gap-3 border-t border-line px-4 py-2.5 hover:bg-canvas"
              data-testid="search-result"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold" style={{ background: c.bg, color: c.fg }} aria-hidden>
                {c.customer.trim().charAt(0) || "؟"}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm leading-[1.6] text-ink">{c.customer}</b>
                <span className="block truncate text-[11px] text-mut">
                  {c.cardName} · {c.headline.label}: {c.headline.value}
                  {c.testMode && " · تجريبية"}
                </span>
                {c.phone && (
                  <span className="en block truncate text-[11px] text-mut" dir="ltr">
                    {c.phone}
                  </span>
                )}
              </span>
              <span className="en shrink-0 text-[10.5px] text-mut" dir="ltr">{c.code}</span>
            </button>
          ))}
          {(msg || loading) &&
            (denied && !loading ? (
              <p className="border-t border-line bg-amber-soft px-4 py-2.5 text-center text-[13px] font-medium leading-relaxed text-amber-900" role="alert" data-testid="search-denied">
                {msg}
              </p>
            ) : (
              <p className="border-t border-line px-4 py-2.5 text-center text-xs text-mut">{loading ? "جاري البحث…" : msg}</p>
            ))}
        </div>
        <div className="grid grid-cols-2 border-t border-line text-[15px]">
          <button type="button" onClick={onClose} className="min-h-11 border-e border-line py-3 text-info">إلغاء</button>
          <button className="min-h-11 py-3 font-semibold text-info">بحث</button>
        </div>
      </form>
      </div>
    </div>
  );
}

/* ---------- result screen ---------- */
function ResultScreen({ r, fromSearch, onHome, onNext, onSearch }: { r: ActionResult; fromSearch: boolean; onHome: () => void; onNext: () => void; onSearch: () => void }) {
  const c = r.card;
  // a neutral line for the cashier (r.message is the customer's notification text)
  const line = r.duplicate ? "" : flashFor(r).title;
  const ref = useDialog<HTMLDivElement>(onHome);
  return (
    <div ref={ref} data-scanner-dialog className="fixed inset-0 z-50 overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-labelledby="sc-result-title" data-testid="result">
      <div className="mx-auto flex min-h-full max-w-md flex-col items-center px-6 pb-8 pt-16 text-center">
        <span className="grid h-24 w-24 place-items-center rounded-full bg-ok-soft text-ok" aria-hidden>
          <Icon name="check" size={52} />
        </span>
        <h2 id="sc-result-title" tabIndex={-1} data-autofocus className="mt-4 text-xl font-bold text-navy outline-none">
          {r.duplicate ? "تمت هذه العملية مسبقًا" : "تمت العملية بنجاح"}
        </h2>
        <div className="mt-2 text-[40px] font-bold leading-none text-ok" data-testid="change">
          <ChangeText text={r.change} />
        </div>
        {line && <p className="mt-3 text-sm text-ink" data-testid="result-line">{line}</p>}
        {r.test && (
          <p className="mt-3 rounded-full bg-amber-soft px-4 py-1.5 text-xs font-semibold text-amber-900" data-testid="result-test">
            عملية تجريبية — لا تُحتسب في الإحصاءات والإيرادات
          </p>
        )}
        {r.earnedReward && <p className="mt-3 rounded-full bg-amber-soft px-4 py-1.5 text-sm font-semibold text-amber-900">اكتملت البطاقة — مكافأة جديدة متاحة للعميل</p>}
        <div className="mt-6 w-full rounded-2xl p-4" style={{ background: c.bg, color: c.fg }}>
          <div className="line-clamp-2 break-words text-xs opacity-75">{c.cardName}</div>
          <div className="mt-0.5 line-clamp-2 break-words text-lg font-bold leading-[1.6]">{c.customer}</div>
          {c.grid && (
            <div className="mt-3">
              <StampStrip card={c} />
            </div>
          )}
          <div className="mt-3 text-sm">
            الرصيد الجديد — {c.headline.label}: <b data-testid="new-balance">{c.headline.value}</b>
          </div>
        </div>
        <div className="mt-auto w-full pt-8">
          {fromSearch ? (
            <>
              {/* the customer was found by search: the next one most likely is too (one tap back to the search box) */}
              <button onClick={onSearch} className="btn btn-am min-h-14 w-full py-3.5 text-[15px]" data-testid="search-next">
                <Icon name="search" size={18} /> بحث عن عميل آخر
              </button>
              <button onClick={onNext} className="btn btn-white mt-2.5 min-h-12 w-full py-3.5 text-[15px]">
                <Icon name="cam" size={18} /> مسح بطاقة
              </button>
            </>
          ) : (
            <>
              <button onClick={onNext} className="btn btn-am min-h-14 w-full py-3.5 text-[15px]">
                <Icon name="cam" size={18} /> مسح بطاقة أخرى
              </button>
              <button onClick={onSearch} className="btn btn-white mt-2.5 min-h-12 w-full py-3.5 text-[15px]" data-testid="search-next">
                <Icon name="search" size={18} /> بحث عن عميل آخر
              </button>
            </>
          )}
          <button onClick={onHome} className="btn btn-white mt-2.5 min-h-12 w-full py-3.5 text-[15px]">العودة للرئيسية</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- settings ---------- */
const SETTINGS: { k: keyof Prefs; icon: string; t: string; d: string }[] = [
  { k: "continuous", icon: "timer", t: "مسح متواصل", d: "بعد إضافة ختم لبطاقة ممسوحة: تأكيد أخضر كبير لثانية ونصف ثم تعود الكاميرا تلقائيًا." },
  { k: "vibrate", icon: "vibrate", t: "الاهتزاز", d: "اهتزاز قصير عند قراءة الرمز ونجاح العملية (على الأجهزة الداعمة)." },
  { k: "beep", icon: "sound", t: "صوت التنبيه", d: "نغمة قصيرة عند نجاح المسح، ونغمة منخفضة عند الخطأ." },
  { k: "showResult", icon: "result", t: "عرض شاشة النتيجة", d: "شاشة كاملة بما تغيّر والرصيد الجديد بعد كل عملية. عند الإيقاف تظهر رسالة قصيرة أعلى الشاشة." },
  { k: "copySerial", icon: "clip", t: "نسخ رقم البطاقة", d: "نسخ رقم البطاقة (قيمة الباركود) إلى الحافظة بعد كل مسح (لنظام نقاط البيع مثلا)." },
];

function SettingsView({ prefs, setPrefs, onBack }: { prefs: Prefs; setPrefs: (p: Prefs) => void; onBack: () => void }) {
  return (
    <main className="px-4 pb-10">
      <div className="flex items-center gap-2 py-2.5">
        <button onClick={onBack} className="grid h-11 w-11 place-items-center rounded-full text-navy hover:bg-canvas" aria-label="رجوع">
          <SIcon name="back" size={22} />
        </button>
        <h1 className="text-[17px] font-bold text-navy">الإعدادات</h1>
      </div>
      <div className="rounded-2xl border border-line bg-white px-4">
        {SETTINGS.map((s) => (
          <div key={s.k} className="flex items-center gap-3 border-b border-line py-3.5 last:border-b-0">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-canvas text-navy" aria-hidden>
              <SIcon name={s.icon} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-ink">{s.t}</div>
              <div className="text-[11.5px] leading-snug text-mut">{s.d}</div>
            </div>
            <button
              role="switch"
              aria-checked={prefs[s.k]}
              aria-label={s.t}
              onClick={() => {
                const p = { ...prefs, [s.k]: !prefs[s.k] };
                setPrefs(p);
                if (s.k === "beep" && p.beep) feedback({ ...p, vibrate: false });
                if (s.k === "vibrate" && p.vibrate) feedback({ ...p, beep: false });
              }}
              className="-me-2 grid h-11 w-14 shrink-0 place-items-center rounded-full"
            >
              <span className={`tg ${prefs[s.k] ? "on" : ""}`} aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <p className="sub mt-3">تُحفظ هذه الإعدادات على هذا الجهاز فقط.</p>
    </main>
  );
}

/* ---------- small modal wrappers (focus trap + Escape) ---------- */
function MenuDrawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="fixed inset-0 z-50 bg-black/40" onClick={onClose}>
      <div
        ref={ref}
        data-scanner-dialog
        role="dialog"
        aria-modal="true"
        aria-label="القائمة"
        className="absolute inset-y-0 end-0 w-[78%] max-w-[300px] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <nav aria-label="قائمة الماسح" className="flex h-full flex-col p-4">
          {children}
        </nav>
      </div>
    </div>
  );
}

function PickDialog({ cards, onPick, onClose }: { cards: ScanCard[]; onPick: (c: ScanCard) => void; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 sm:px-8" onClick={onClose}>
      <div
        ref={ref}
        data-scanner-dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby="sc-pick-title"
        className="w-full max-w-[340px] overflow-hidden rounded-[14px] bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="sc-pick-title" className="p-3 text-center text-sm font-semibold text-navy">اختر البطاقة</h2>
        {cards.map((c) => (
          <button key={c.id} onClick={() => onPick(c)} className="flex min-h-12 w-full items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-start text-sm">
            <span className="min-w-0">
              <b className="block truncate leading-[1.6]">{c.customer}</b>
              <span className="block truncate text-xs text-mut">{c.cardName}</span>
            </span>
            <span className="en shrink-0 text-xs text-mut" dir="ltr">{c.code}</span>
          </button>
        ))}
        <button onClick={onClose} className="min-h-11 w-full border-t border-line py-3 text-[15px] text-info">إلغاء</button>
      </div>
    </div>
  );
}

function CameraOverlay({
  onCode,
  onClose,
  onManual,
  paused,
  busy,
}: {
  onCode: (c: string) => void;
  onClose: () => void;
  onManual: () => void;
  paused: boolean;
  busy: boolean;
}) {
  const ref = useDialog<HTMLDivElement>(onClose);
  const cb = useRef(onCode);
  useEffect(() => {
    cb.current = onCode;
  });
  // A decoded code can also arrive as a "silah:scan" window event (bridge for external Bluetooth / USB scanners or a
  // native wrapper, and how the e2e tests feed a decode). It takes exactly the camera's path.
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<unknown>).detail;
      if (typeof t === "string" && t.trim()) cb.current(t);
    };
    window.addEventListener("silah:scan", on);
    return () => window.removeEventListener("silah:scan", on);
  }, []);
  return (
    <div ref={ref} data-scanner-dialog role="dialog" aria-modal="true" aria-label="مسح رمز البطاقة" className="fixed inset-0 z-40 bg-navy-950" data-testid="camera">
      <CameraView id="qr-reader" onCode={onCode} paused={paused} className="absolute inset-0" />
      <div className="absolute inset-x-0 top-16 px-16 text-center text-sm text-white" aria-live="polite">
        {busy ? "جاري قراءة البطاقة…" : "وجّه الكاميرا إلى رمز البطاقة"}
      </div>
      <button onClick={onClose} className="absolute end-4 top-4 grid h-14 w-14 place-items-center rounded-full bg-white/15 text-white" aria-label="إغلاق الكاميرا">
        <Icon name="x" />
      </button>
      <button onClick={onManual} className="absolute inset-x-6 bottom-[max(2rem,env(safe-area-inset-bottom))] min-h-14 rounded-2xl bg-white/15 py-3 text-[15px] text-white backdrop-blur">
        <Icon name="search" size={16} className="inline" /> البحث يدويًا
      </button>
    </div>
  );
}

/* ---------- app ---------- */
type View = "home" | "settings" | "kiosk-setup" | "kiosk";
/** after the confirmation, the same code is ignored this long (the customer's phone may still face the camera) */
const SAME_CODE_COOLDOWN_MS = 4000;

export function ScannerApp({
  name,
  role,
  email,
  phone,
  location,
  scansToday,
  rewardsToday,
  programs,
  initialPerms,
  userKey,
  kioskSession = false,
}: {
  name: string;
  role: "owner" | "manager";
  email: string;
  phone: string;
  location: string;
  scansToday: number;
  rewardsToday: number;
  programs: Program[];
  /** The signed-in user's permissions, rendered by the server so nothing flashes before /api/scanner/recent answers. */
  initialPerms?: PermissionKey[];
  /** this device holds a server-side kiosk session (round 17C): it opens in kiosk mode whatever local storage says */
  kioskSession?: boolean;
  /** stable id of the signed-in scanner user (manager id or "owner:<merchant id>"): the offline queue is kept per user */
  userKey?: string;
}) {
  const router = useRouter();
  useScannerOffline();
  const [view, setView] = useState<View>("home");
  const [menu, setMenu] = useState(false);
  const [cam, setCam] = useState(false);
  const [search, setSearch] = useState(false);
  const [pick, setPick] = useState<ScanCard[]>([]);
  const [card, setCard] = useState<ScanCard | null>(null);
  const [fromScan, setFromScan] = useState(false);
  const [result, setResult] = useState<{ r: ActionResult; fromSearch: boolean } | null>(null);
  const [flash, setFlash] = useState<{ info: FlashInfo; back: boolean } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string; code?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefsS] = useState<Prefs>(DEFAULT_PREFS);
  const [kiosk, setKioskS] = useState<KioskPrefs>(DEFAULT_KIOSK);
  const [live, setLive] = useState("");
  const [recent, setRecent] = useState<{ items: RecentItem[]; skew: number }>({ items: [], skew: 0 });
  const [undo, setUndo] = useState<{ it: RecentItem; busy: boolean; error: string } | null>(null);
  // the signed-in user's permissions (from /api/scanner/recent); null until known: nothing is hidden meanwhile, the server enforces
  const [perms, setPerms] = useState<PermissionKey[] | null>(initialPerms ?? null);
  const may = (k: PermissionKey) => !perms || perms.includes(k);
  const scanLock = useRef(false);
  const lastCode = useRef<{ code: string; until: number }>({ code: "", until: 0 });
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  });

  /** Screen-reader announcement (polite live region). Re-announces identical text by clearing first. */
  const announce = useCallback((t: string) => {
    setLive("");
    requestAnimationFrame(() => setLive(t));
  }, []);

  const loadRecent = useCallback(async () => {
    const t0 = Date.now();
    const r = await post<{ items: RecentItem[]; now: string; perms?: PermissionKey[] }>("/api/scanner/recent", { deviceId: deviceId() });
    if (r.ok && Array.isArray(r.data.perms)) {
      const p = r.data.perms;
      setPerms(p);
      // kiosk mode only adds stamps: without «إضافة الأختام والنقاط» it cannot run on this account
      if (!p.includes("earn")) setView((v) => (v === "kiosk" || v === "kiosk-setup" ? "home" : v));
    }
    if (!r.ok || !Array.isArray(r.data.items)) return;
    const server = new Date(r.data.now).getTime();
    const skew = Number.isFinite(server) ? server - Math.round((t0 + Date.now()) / 2) : 0;
    setRecent({ items: r.data.items, skew });
  }, []);

  const outbox = useOutbox(userKey ?? `${role}:${email}`, (sent, rejected) => {
    if (sent.length) {
      const text = sent.length === 1 ? `أُرسلت العملية المعلّقة — ${sent[0].card.customer}` : `أُرسلت ${arCount(sent.length, PENDING_OPS)}`;
      setToast({ ok: true, text });
      announce(text);
    }
    if (rejected.length) {
      feedback(prefsRef.current, false);
      const text = `لم تُقبل ${arCount(rejected.length, ["عملية معلّقة", "عمليتان معلّقتان", "عمليات معلّقة", "عملية معلّقة"])} — التفاصيل في «آخر العمليات»`;
      setToast({ ok: false, text });
      announce(text);
    }
    void loadRecent();
    router.refresh();
  });

  useEffect(() => {
    // the SERVER session decides whether this device is a kiosk (round 17C); the local flag only mirrors it. A stale
    // «active» left behind by a failed start or a session that ended elsewhere must never open the kiosk screen over a
    // normal owner session (review 2026-12-19B, M14)
    const k = { ...loadKiosk(), active: kioskSession };
    saveKiosk(k);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate device-local prefs after mount
    setPrefsS(loadPrefs());
    setKioskS(k);
    if (kioskSession) setView("kiosk");
    void loadRecent();
  }, [loadRecent, kioskSession]);
  useEffect(() => {
    const on = () => unlockAudio();
    const opts = { capture: true, passive: true };
    for (const ev of ["pointerdown", "touchend", "keydown"]) document.addEventListener(ev, on, opts);
    return () => {
      for (const ev of ["pointerdown", "touchend", "keydown"]) document.removeEventListener(ev, on, opts);
    };
  }, []);
  const setPrefs = (p: Prefs) => {
    setPrefsS(p);
    savePrefs(p);
  };
  const setKiosk = (k: KioskPrefs) => {
    setKioskS(k);
    saveKiosk(k);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  function openCard(c: ScanCard, scanned: boolean) {
    setSearch(false);
    setPick([]);
    setFromScan(scanned);
    setCard(c);
    if (scanned) feedback(prefs, true);
    // the raw code, as the barcode carries it (a POS matches the scanned value), not the dashed display form (COPY-5)
    if (prefs.copySerial)
      void copyText(c.code.replace(/-/g, "")).then((ok) => ok && setToast({ ok: true, text: "تم نسخ رقم البطاقة (قيمة الباركود)", code: c.code.replace(/-/g, "") }));
  }

  /** The camera (or a "silah:scan" bridge event) decoded a code. The camera stays mounted (paused) under the card. */
  async function onScan(code: string) {
    if (scanLock.current || card || flash || problem || pick.length) return;
    const now = Date.now();
    if (code === lastCode.current.code && now < lastCode.current.until) return;
    scanLock.current = true;
    setBusy(true);
    const r = await post<{ cards: ScanCard[]; problem?: Problem }>("/api/scanner/lookup", { q: code, scan: true });
    setBusy(false);
    scanLock.current = false;
    const cards = r.data.cards ?? [];
    if (!cards.length) {
      feedback(prefs, false);
      const p: Problem = r.network
        ? { title: "تعذّر الاتصال بالخادم", hint: "تحقق من الإنترنت ثم امسح مجددًا. العمليات المرسلة من قبل محفوظة.", reason: "network" }
        : r.data.problem ?? { title: r.data.error || "لم نجد البطاقة", hint: may("customers") ? "امسح مجددًا أو ابحث بجوال العميل." : "امسح مجددًا أو ابحث برقم البطاقة." };
      setProblem(p);
      announce(`${p.title}. ${p.hint}`);
      return;
    }
    lastCode.current = { code, until: 0 };
    if (cards.length === 1) openCard(cards[0], true);
    else {
      setPick(cards);
      announce(`${arCount(cards.length, ["بطاقة واحدة مطابقة", "بطاقتان مطابقتان", "بطاقات مطابقة", "بطاقة مطابقة"])} — اختر البطاقة`);
    }
  }

  function afterFlash(back: boolean) {
    setFlash(null);
    if (back) {
      lastCode.current = { code: lastCode.current.code, until: Date.now() + SAME_CODE_COOLDOWN_MS };
      setCam(true);
    }
  }

  function done(r: ActionResult) {
    feedback(prefs, true);
    const scanned = fromScan;
    setCard(null);
    const summary = `${r.card.customer} — ${r.message} · ${r.card.headline.label}: ${r.card.headline.value}${r.test ? " · عملية تجريبية" : ""}`;
    announce(summary);
    void loadRecent();
    router.refresh();
    if (scanned && prefs.continuous) {
      // «مسح متواصل»: big green confirmation, then straight back to the camera. lastCode keeps the RAW text the camera
      // read (set in onScan): the cooldown compares the next read against it, and the card's formatted code
      // («ABCD-EFGH-JK23») never matches a raw read (review 2026-12-19B, L20)
      setFlash({ info: flashFor(r), back: true });
      return;
    }
    setCam(false);
    if (prefs.showResult) setResult({ r, fromSearch: !scanned });
    else setToast({ ok: true, text: summary });
  }

  function queued(q: QueueInput) {
    if (!card) return;
    outbox.add({ requestId: q.requestId, body: { ...q.body, at: new Date().toISOString() }, customer: card.customer, cardName: card.cardName, label: q.label, at: new Date().toISOString() });
    feedback(prefs, true);
    const scanned = fromScan;
    const c = card;
    setCard(null);
    const n = outbox.pending.filter((x) => x.requestId !== q.requestId).length + 1;
    const text = `سيُرسل عند عودة الاتصال — ${c.customer}`;
    announce(`${text}. ${arCount(n, PENDING_OPS)}`);
    if (!(scanned && prefs.continuous)) setCam(false); // continuous: lastCode already holds the raw read (L20)
    setFlash({
      info: { tone: "pending", title: "سيُرسل عند عودة الاتصال", sub: `${c.customer} · ${q.label}`, extra: arCount(n, PENDING_OPS) },
      back: scanned && prefs.continuous,
    });
  }

  async function confirmUndo() {
    if (!undo || undo.busy) return;
    setUndo({ ...undo, busy: true, error: "" });
    const r = await post<{ message: string; card: ScanCard | null; already?: boolean }>("/api/scanner/reverse", { txId: undo.it.id, deviceId: deviceId() });
    if (!r.ok) {
      feedback(prefs, false);
      setUndo({ ...undo, busy: false, error: r.data.error || "تعذّر التراجع. أعد المحاولة." });
      void loadRecent();
      return;
    }
    feedback(prefs, true);
    setUndo(null);
    setToast({ ok: true, text: r.data.message });
    announce(r.data.message);
    void loadRecent();
    router.refresh();
  }

  /**
   * Kiosk mode is a server-side session (round 17C): only after the server switched this device over does it start, and
   * only then is «active» written locally (a failed request leaves no flag that a reload could act on; review
   * 2026-12-19B, M14). `delay` is the value just validated on the setup screen.
   */
  async function startKiosk(delay: number) {
    // operations queued offline belong to the staff session: under the kiosk session the server would force one stamp
    // and refuse points / cashback, and the kiosk screen shows no result (review 2026-12-21, SCN-2)
    if (outbox.pending.length) {
      setToast({ ok: false, text: `أرسل العمليات المعلّقة أولا (${outbox.pending.length}) ثم ابدأ وضع الكشك.` });
      return;
    }
    const r = await fetch("/api/scanner/kiosk", { method: "POST" }).catch(() => null);
    const j = r ? ((await r.json().catch(() => ({}))) as { ok?: boolean; error?: string }) : {};
    if (!r?.ok || !j.ok) {
      setToast({ ok: false, text: j.error || "تعذّر تشغيل وضع الكشك الآن. تحقق من الاتصال ثم أعد المحاولة." });
      return;
    }
    // functional update: an auto-accrue toggle flipped while the request was in flight must not be overwritten by the
    // value captured when «ابدأ» was tapped
    setKioskS((k) => {
      const next = { ...k, delay, active: true };
      saveKiosk(next);
      return next;
    });
    setView("kiosk");
  }

  if (view === "kiosk")
    return (
      <KioskRun
        kiosk={kiosk}
        prefs={prefs}
        onActivity={() => router.refresh()}
        onExit={() => {
          // the password was checked by /api/scanner/verify, which also gave this device a normal scanner session back
          setKiosk({ ...kiosk, active: false });
          setView("home");
          router.refresh();
        }}
      />
    );

  const roleLabel = role === "owner" ? "المالك" : "موظف";
  const muted = !prefs.beep;

  return (
    <div className="mx-auto min-h-svh max-w-md bg-white">
      {/* top bar: camera / logo / sound + menu */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white/95 px-3 py-2 backdrop-blur">
        <button onClick={() => setCam(true)} className="grid h-12 w-12 place-items-center rounded-full text-navy hover:bg-canvas" aria-label="فتح الكاميرا">
          <Icon name="cam" size={22} />
        </button>
        <span className="flex items-center gap-2 text-[17px] font-bold text-navy">
          <Mark size={28} /> صِلة
        </span>
        <span className="flex items-center">
          <button
            onClick={() => {
              const p = { ...prefs, beep: muted };
              setPrefs(p);
              if (p.beep) feedback({ ...p, vibrate: false });
              announce(p.beep ? "الصوت مفعّل" : "تم كتم الصوت");
            }}
            className={`grid h-12 w-12 place-items-center rounded-full hover:bg-canvas ${muted ? "text-bad" : "text-navy"}`}
            aria-label="كتم الصوت"
            aria-pressed={muted}
            data-testid="mute"
          >
            <SIcon name={muted ? "mute" : "sound"} size={22} />
          </button>
          <button onClick={() => setMenu(true)} className="grid h-12 w-12 place-items-center rounded-full text-navy hover:bg-canvas" aria-label="القائمة" aria-expanded={menu}>
            <Icon name="menu" size={22} />
          </button>
        </span>
      </header>

      {view === "settings" && <SettingsView prefs={prefs} setPrefs={setPrefs} onBack={() => setView("home")} />}
      {view === "kiosk-setup" && (
        <KioskSetup programs={programs} kiosk={kiosk} setKiosk={setKiosk} onBack={() => setView("home")} onStart={(d) => void startKiosk(d)} />
      )}

      {view === "home" && (
        <main className="px-4 pb-10 pt-4">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-mut">مسجّل الدخول باسم</div>
              <div className="mt-0.5 flex min-w-0 items-start gap-2">
                <h1 className="min-w-0 break-words text-lg font-bold leading-snug text-navy [overflow-wrap:anywhere]" data-testid="scanner-user">{name}</h1>
                <span className={`bd mt-1 shrink-0 ${role === "owner" ? "bd-am" : "bd-gr"}`} data-testid="scanner-role">{roleLabel}</span>
              </div>
              <div className="mt-0.5 flex min-w-0 flex-wrap gap-x-2 text-xs text-mut">
                {email && <span className="en max-w-full truncate" dir="ltr">{email}</span>}
                {phone && <span className="en" dir="ltr">{phone}</span>}
              </div>
              {location && <span className="bd bd-gr mt-2 max-w-full truncate align-top" title={location}>{location}</span>}
            </div>
          </div>

          <button
            onClick={() => setCam(true)}
            disabled={busy}
            className="mt-4 flex h-[200px] w-full flex-col items-center justify-center gap-3 rounded-3xl bg-navy text-white shadow-[0_12px_30px_-12px_rgba(14,59,67,.6)] transition active:scale-[.99] max-[380px]:h-[176px]"
          >
            <span className="grid h-20 w-20 place-items-center rounded-full bg-white/10 text-amber" aria-hidden>
              <Icon name="cam" size={44} />
            </span>
            <span className="text-2xl font-bold">{busy ? "جاري البحث…" : "مسح"}</span>
          </button>
          <label className="mt-3 flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-canvas px-4">
            <span className="min-w-0 flex-1">
              <b className="block text-[15px] text-navy">مسح متواصل</b>
              <span className="block text-[11.5px] leading-snug text-mut">بعد كل عملية: تأكيد أخضر كبير ثم تعود الكاميرا تلقائيًا</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={prefs.continuous}
              onChange={(e) => setPrefs({ ...prefs, continuous: e.target.checked })}
              className="peer sr-only"
              data-testid="continuous"
            />
            <span className={`tg ${prefs.continuous ? "on" : ""} peer-focus-visible:ring-2 peer-focus-visible:ring-navy`} aria-hidden />
          </label>
          <button onClick={() => setSearch(true)} className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-navy py-3.5 text-[15px] font-semibold text-navy">
            <Icon name="search" size={18} /> البحث عن عميل
          </button>

          {may("reports") && (
          <div className="mt-4 grid grid-cols-2 gap-2.5" data-testid="today-summary">
            <div className="box p-3">
              <div className="kv text-[22px]" data-testid="scans-today">{scansToday}</div>
              <div className="kl">عمليات اليوم</div>
            </div>
            <div className="box p-3">
              <div className="kv text-[22px]" data-testid="rewards-today">{rewardsToday}</div>
              <div className="kl">مكافآت اليوم</div>
            </div>
          </div>
          )}

          <RecentOps
            items={recent.items}
            pending={outbox.pending}
            rejected={outbox.rejected}
            skew={recent.skew}
            onUndo={(it) => setUndo({ it, busy: false, error: "" })}
            onDismiss={outbox.dismiss}
            onRetry={() => void outbox.flush()}
          />
        </main>
      )}

      {/* menu drawer */}
      {menu && (
        <MenuDrawer onClose={() => setMenu(false)}>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-navy">
              <Mark size={28} /> ماسح صِلة
            </span>
            <button onClick={() => setMenu(false)} className="grid h-11 w-11 place-items-center rounded-full text-mut hover:bg-canvas" aria-label="إغلاق القائمة">
              <Icon name="x" size={18} />
            </button>
          </div>
          <div className="mt-2 border-b border-line pb-3 text-xs text-mut">
            <span className="line-clamp-2 break-words">{name}</span>
            <span className="text-[11px]">{roleLabel}</span>
          </div>
          {(
            [
              ["home", "home", "الرئيسية"],
              ["kiosk-setup", "tablet", "وضع الكشك"],
              ["settings", "gear", "الإعدادات"],
            ] as const
          ).filter(([v]) => v !== "kiosk-setup" || may("earn")).map(([v, ic, t]) => (
            <button
              key={v}
              onClick={() => {
                setView(v);
                setMenu(false);
              }}
              aria-current={view === v ? "page" : undefined}
              className={`mt-1 flex min-h-12 items-center gap-3 rounded-xl px-3 py-3 text-start text-[15px] ${view === v ? "bg-canvas font-semibold text-navy" : "text-ink"}`}
            >
              {ic === "tablet" ? <SIcon name="tablet" size={20} /> : <Icon name={ic} size={20} />}
              {t}
            </button>
          ))}
          <form action="/api/scanner/logout" method="post" className="mt-auto" onSubmit={() => setKiosk({ ...kiosk, active: false })}>
            <button className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-3 text-start text-[15px] text-bad">
              <Icon name="logout" size={20} /> تسجيل الخروج
            </button>
          </form>
        </MenuDrawer>
      )}

      {toast && (
        <div role="status" className={`fixed inset-x-4 top-4 z-[70] mx-auto max-w-md break-words rounded-xl px-4 py-3 text-sm shadow-lg ${toast.ok ? "bg-ok text-white" : "bg-bad text-white"}`} data-testid="toast">
          {toast.text}
          {toast.code && (
            <>
              {" "}
              <bdi className="en font-semibold" dir="ltr">{toast.code}</bdi>
            </>
          )}
        </div>
      )}

      {/* polite live region: search counts, opened card, action results */}
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="live">
        {live}
      </div>

      {cam && (
        <CameraOverlay
          onCode={(c) => void onScan(c)}
          paused={busy || !!card || !!flash || !!problem || pick.length > 0}
          busy={busy}
          onClose={() => setCam(false)}
          onManual={() => {
            setCam(false);
            setSearch(true);
          }}
        />
      )}
      {pick.length > 1 && <PickDialog cards={pick} onPick={(c) => openCard(c, cam)} onClose={() => setPick([])} />}
      {search && <SearchDialog onPick={(c) => openCard(c, false)} onClose={() => setSearch(false)} announce={announce} codeOnly={!may("customers")} />}
      {card && (
        <CardScreen
          card={card}
          device="scanner"
          isOwner={role === "owner"}
          perms={perms ?? undefined}
          onClose={() => setCard(null)}
          onDone={done}
          onFail={() => feedback(prefs, false)}
          onQueue={queued}
          onCardUpdate={(c) => {
            setCard(c);
            router.refresh();
          }}
          announce={announce}
        />
      )}
      {problem && (
        <ProblemSheet
          p={problem}
          onClose={() => setProblem(null)}
          onRescan={() => {
            setProblem(null);
            setCam(true);
          }}
          onSearch={() => {
            setProblem(null);
            setCam(false);
            setSearch(true);
          }}
        />
      )}
      {flash && <SuccessFlash info={flash.info} onDone={() => afterFlash(flash.back)} />}
      {undo && <UndoDialog it={undo.it} busy={undo.busy} error={undo.error} onOk={() => void confirmUndo()} onClose={() => setUndo(null)} />}
      {result && (
        <ResultScreen
          r={result.r}
          fromSearch={result.fromSearch}
          onHome={() => {
            setResult(null);
            setView("home");
          }}
          onNext={() => {
            setResult(null);
            setCam(true);
          }}
          onSearch={() => {
            setResult(null);
            setView("home");
            setSearch(true);
          }}
        />
      )}
    </div>
  );
}
