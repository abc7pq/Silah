"use client";

import { firstWord } from "@/lib/phone";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Mark } from "@/components/Brand";
import type { ScanCard } from "@/lib/scanner";
import { KIOSK_CARD_TYPES } from "@/config/cardTypes";
import { CameraView } from "./Camera";
import { ChangeText, StampStrip, type ActionResult } from "./CardScreen";
import { SIcon } from "./icons";
import { latinDigits } from "@/lib/digits";
import { arCount } from "@/components/dashboard/plural";
import { useDialog } from "@/components/landing/useDialog";
import { feedback, newRequestId, post, type KioskPrefs, type Prefs } from "./prefs";
import { kioskBlockText, kioskTypedCode } from "@/lib/kiosk";

export type Program = { id: string; name: string; type: string; status: string };

const AUTO_TYPES: readonly string[] = KIOSK_CARD_TYPES;
const TYPE_AR: Record<string, string> = {
  stamp: "الأختام",
  reward: "النقاط",
  membership: "العضوية",
  discount: "الخصم المتدرّج",
  cashback: "الاسترداد النقدي",
  coupon: "الكوبون",
  multipass: "الباقة المسبقة",
  gift: "الهدية",
};

/** Kiosk setup screen: delay between repeat scans and per-program auto-accrue toggles. */
export function KioskSetup({
  programs,
  kiosk,
  setKiosk,
  onStart,
  onBack,
}: {
  programs: Program[];
  kiosk: KioskPrefs;
  setKiosk: (k: KioskPrefs) => void;
  /** the delay just validated; the caller starts the server-side kiosk session and marks the device active only on success */
  onStart: (delay: number) => void;
  onBack: () => void;
}) {
  const [delay, setDelay] = useState(String(kiosk.delay));
  const [err, setErr] = useState("");
  return (
    <div className="px-4 pb-10">
      <div className="flex items-center gap-2 py-2.5">
        <button onClick={onBack} className="grid h-11 w-11 place-items-center rounded-full text-navy hover:bg-canvas" aria-label="رجوع">
          <SIcon name="back" size={22} />
        </button>
        <b className="text-[17px] text-navy">وضع الكشك</b>
      </div>
      <div className="rounded-2xl bg-navy p-5 text-white">
        <SIcon name="tablet" size={34} className="text-amber" />
        <h2 className="mt-2 text-lg font-bold">خدمة ذاتية على جهاز لوحي</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-white/75">
          ثبّت الجهاز عند الكاشير أو المدخل بحيث تواجه الكاميرا العميل. يمسح العميل بطاقته بنفسه، وتُضاف الزيارة تلقائيًا للبطاقات المفعّل لها ذلك.
        </p>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-white p-4">
        <label className="text-sm font-semibold text-navy" htmlFor="k-delay">المهلة بين مسحين لنفس البطاقة</label>
        <p className="sub">يمنع إضافة زيارتين بالخطأ إذا بقيت البطاقة أمام الكاميرا.</p>
        <div className="mt-2 flex items-center gap-2">
          <input
            id="k-delay"
            value={delay}
            onChange={(e) => {
              setDelay(e.target.value);
              setErr("");
            }}
            inputMode="numeric"
            className={`inp en min-h-11 w-24 text-center ${err ? "border-bad" : ""}`}
          />
          <span className="text-sm text-mut">ثانية</span>
        </div>
        {err && <p className="mt-1 text-xs text-bad">{err}</p>}
      </div>

      <div className="mt-3 rounded-2xl border border-line bg-white p-4">
        <b className="text-sm text-navy">الإضافة التلقائية للزيارات</b>
        <p className="sub">عند التفعيل، يضيف مسح البطاقة ختمًا/زيارة واحدة فورًا ويعرض تأكيدًا كبيرًا ثم يعود للمسح. بدونها يرى العميل بطاقته ويضغط زرًا واحدًا لإضافة ختم واحد. الصرف ومبالغ الشراء يتولاها الموظف من الماسح.</p>
        {programs.length === 0 && <p className="mt-3 rounded-lg bg-canvas p-3 text-center text-xs text-mut">لا توجد بطاقات بعد. أنشئ بطاقة من لوحة التحكم.</p>}
        <div className="mt-2">
          {programs.map((p) => {
            const supported = AUTO_TYPES.includes(p.type);
            const on = supported && !!kiosk.auto[p.id];
            return (
              <div key={p.id} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-ink">{p.name}</div>
                  <div className="text-[11px] text-mut">
                    {TYPE_AR[p.type] ?? p.type}
                    {p.status === "paused" && <span className="text-bad"> · موقوفة</span>}
                    {p.status === "inactive" && <span className="text-amber-800"> · وضع تجريبي</span>}
                    {!supported && " · تحتاج مبلغ شراء، يتولاها الموظف"}
                  </div>
                </div>
                {supported ? (
                  <button
                    role="switch"
                    aria-checked={on}
                    aria-label={`إضافة تلقائية: ${p.name}`}
                    onClick={() => setKiosk({ ...kiosk, auto: { ...kiosk.auto, [p.id]: !on } })}
                    className="-me-2 grid h-11 w-14 shrink-0 place-items-center rounded-full"
                  >
                    <span className={`tg ${on ? "on" : ""}`} aria-hidden />
                  </button>
                ) : (
                  <span className="bd bd-gr">يدوي</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <p className="sub mt-3 flex items-start gap-1.5">
        <SIcon name="lock" size={14} className="mt-0.5 shrink-0" />
        للخروج من وضع الكشك: اضغط مطولا على زر القفل ثم أدخل كلمة مرور حساب الماسح أو كلمة مرور المالك.
      </p>
      <button
        onClick={() => {
          const dl = latinDigits(delay.trim()); // «٣» typed on an Arabic keyboard counts as 3
          const d = Number(dl);
          if (!Number.isFinite(d) || d < 0 || d > 300 || !/^\d+$/.test(dl)) return setErr("أدخل عددًا صحيحًا من 0 إلى 300 ثانية");
          setKiosk({ ...kiosk, delay: d });
          onStart(d);
        }}
        className="btn btn-am mt-4 w-full py-3.5 text-[15px]"
      >
        <Icon name="cam" size={18} /> ابدأ وضع الكشك
      </button>
      <p className="sub mt-2 text-center">سيطلب المتصفح إذن استخدام الكاميرا عند البدء.</p>
    </div>
  );
}

type Overlay =
  | { k: "confirm"; r: ActionResult }
  | { k: "msg"; tone: "bad" | "warn"; title: string; text: string }
  | { k: "card"; card: ScanCard }
  | { k: "pick"; cards: ScanCard[] }
  | null;

/** The kiosk faces the customer: never more than a first name, even if a server answer were not masked. */
// compound first names stay whole («عبد الله», «أبو بكر»; round 41, INPUT-4)
const firstName = (name: string) => firstWord(name) || name.trim();
/** Arabic text from the server is shown as is; anything else (an English stack message) gets the fallback. */
const arabicOr = (t: unknown, fallback: string) => (typeof t === "string" && /[؀-ۿ]/.test(t) ? t : fallback);
/** One stamp / visit with nothing to type: the only operation a customer may do on the kiosk. */
const kioskCanAdd = (c: ScanCard) =>
  AUTO_TYPES.includes(c.type) && !c.req.purchaseRequired && !c.req.commentRequired && !c.spec.askPurchase && !c.spec.askComment && (c.type !== "stamp" || c.spec.askQty) && !c.daily;
/** The customer's card screen closes by itself after this long without a tap (the next customer must not see it). */
const CARD_IDLE_MS = 20000;

/** Running kiosk: camera always on, auto-accrue, repeat-scan delay, guarded exit. */
export function KioskRun({ kiosk, prefs, onExit, onActivity }: { kiosk: KioskPrefs; prefs: Prefs; onExit: () => void; onActivity: () => void }) {
  const [ov, setOv] = useState<Overlay>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState("");
  const [exitAsk, setExitAsk] = useState(false);
  const [holding, setHolding] = useState(false);
  const last = useRef<Record<string, number>>({});
  const holdT = useRef<ReturnType<typeof setTimeout> | null>(null);

  // auto-dismiss confirmations and messages, then return to scanning
  useEffect(() => {
    if (!ov) return;
    const t = setTimeout(() => setOv(null), ov.k === "card" || ov.k === "pick" ? CARD_IDLE_MS : ov.k === "confirm" ? 4500 : 4000);
    return () => clearTimeout(t);
  }, [ov]);

  // one idempotency key per card until the server answered: a stamp whose response was lost (timeout, a restart during
  // a deploy, a Wi-Fi blip) is replayed with the same requestId on the rescan, so it is never applied twice (review
  // 2026-12-21, DI-2); the key is dropped on any answer, including a refusal
  const pendingId = useRef<Record<string, string>>({});
  /** Add exactly one stamp / visit (the server forces the same for device "kiosk"). */
  async function addOne(c: ScanCard) {
    setBusy(true);
    const requestId = (pendingId.current[c.id] ??= newRequestId());
    const r = await post<ActionResult>("/api/scanner/action", { id: c.id, action: "add", qty: 1, device: "kiosk", requestId });
    setBusy(false);
    if (!r.network) delete pendingId.current[c.id];
    if (r.ok) {
      onActivity();
      setOv({ k: "confirm", r: r.data });
    } else {
      feedback(prefs, false);
      setOv({
        k: "msg",
        tone: "warn",
        title: "لم تتم الإضافة",
        text: arabicOr(r.data.error, "حاول مرة أخرى أو راجع الموظف."),
      });
    }
  }

  async function handleCard(c: ScanCard) {
    const now = Date.now();
    const prev = last.current[c.id];
    if (kiosk.delay > 0 && prev && now - prev < kiosk.delay * 1000) {
      const wait = Math.ceil((kiosk.delay * 1000 - (now - prev)) / 1000);
      feedback(prefs, false);
      return setOv({ k: "msg", tone: "warn", title: "تم مسح هذه البطاقة قبل لحظات", text: `انتظر ${arCount(wait, ["ثانية واحدة", "ثانيتين", "ثوان", "ثانية"])} قبل مسحها مرة أخرى.` });
    }
    last.current[c.id] = now;
    feedback(prefs, true);
    // the block's hint is written for the cashier (dashboard tabs, «أوقف المالك…»): the customer gets their own words (L23)
    if (c.block) return setOv({ k: "msg", tone: "bad", title: c.block.title, text: kioskBlockText(c.block) });
    // auto-add on: the scan itself adds one stamp. Otherwise the customer sees their card and confirms one stamp.
    if (kiosk.auto[c.cardId] && kioskCanAdd(c)) return addOne(c);
    setOv({ k: "card", card: c });
  }

  /**
   * scanned: the text came from the camera. Typed text must be the whole scan code printed under the barcode (12 letters
   * and digits, since round 17C) or the whole 12-digit serial of an older pass: no phone or name search here (M13).
   */
  async function lookup(q: string, scanned: boolean) {
    if (busy || ov || exitAsk) return;
    let text = latinDigits(q.trim());
    if (!scanned) {
      const typed = kioskTypedCode(text);
      if (!typed) {
        feedback(prefs, false);
        // «رقم البطاقة» is what the card itself calls the text under the barcode (Pass.tsx, the pass back); «كاملا» without
        // the mark after lam (GLOSSARY-AR › Writing rules: WebKit misdraws lam-alef with tanween, and the kiosk is often an iPad)
        return setOv({ k: "msg", tone: "warn", title: "أدخل رقم البطاقة كاملا", text: "رقم البطاقة 12 خانة من حروف وأرقام، ويظهر أسفل الباركود في بطاقتك على الجوال." });
      }
      text = typed;
    }
    setBusy(true);
    const r = await post<{ cards: ScanCard[] }>("/api/scanner/lookup", { q: text, scan: scanned, kiosk: true });
    setBusy(false);
    const cards = r.data.cards ?? [];
    if (!cards.length) {
      feedback(prefs, false);
      return setOv({
        k: "msg",
        tone: "bad",
        title: r.network ? "تعذّر الاتصال" : "تعذّر التعرّف على البطاقة",
        text: arabicOr(r.data.error, "تأكد أن الرمز من بطاقة هذا المتجر ثم حاول مجددًا."),
      });
    }
    if (cards.length > 1) return setOv({ k: "pick", cards });
    await handleCard(cards[0]);
  }

  const startHold = () => {
    setHolding(true);
    holdT.current = setTimeout(() => {
      setHolding(false);
      setExitAsk(true);
    }, 1500);
  };
  const endHold = () => {
    setHolding(false);
    if (holdT.current) clearTimeout(holdT.current);
  };

  const paused = busy || !!ov || exitAsk;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-navy text-white" data-testid="kiosk">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="flex items-center gap-2 font-bold">
          <Mark size={30} /> صِلة
        </span>
        <span className="text-xs text-white/60">خدمة ذاتية</span>
        <button
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          // a keyboard, Switch Access or a screen reader activates with a click that has no pointer press (detail 0):
          // that opens the password prompt directly; the password is the real guard, the long press only keeps
          // customers' taps away (review 2026-12-21C, A11Y-6)
          onClick={(e) => {
            if (e.detail === 0) setExitAsk(true);
          }}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative grid h-11 w-11 select-none place-items-center rounded-full transition ${holding ? "scale-110 bg-amber text-navy" : "bg-white/10 text-white/70"}`}
          aria-label="الخروج من وضع الكشك (يطلب كلمة المرور)"
          title="اضغط مطولا للخروج"
        >
          <SIcon name="lock" size={18} />
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-5">
        <h1 className="text-center text-2xl font-bold">امسح بطاقتك هنا</h1>
        <p className="mt-1 text-center text-sm text-white/70">اعرض رمز البطاقة من محفظة جوالك أمام الكاميرا</p>
        <CameraView id="kiosk-reader" onCode={(code) => void lookup(code, true)} paused={paused} className="mt-5 aspect-square w-full max-w-[360px] rounded-3xl" box={210} />
        <form method="post"
          className="mt-5 flex w-full max-w-[360px] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) {
              void lookup(manual, false);
              setManual("");
            }
          }}
        >
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="أو أدخل رقم بطاقتك"
            aria-label="رقم البطاقة"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-3 text-sm text-white outline-none placeholder:text-white/45 focus:border-amber"
          />
          <button disabled={busy} className="btn btn-am px-4" aria-label="تأكيد">
            <Icon name="check" />
          </button>
        </form>
        {busy && <p className="mt-3 text-sm text-white/70">جاري التحقق…</p>}
        <p className="mt-6 flex items-center gap-1.5 text-[11px] text-white/45">
          <SIcon name="timer" size={13} /> المهلة بين مسحين لنفس البطاقة: {kiosk.delay} ثانية
        </p>
      </div>

      {ov?.k === "confirm" && (
        <button className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-ok px-6 text-center text-white" onClick={() => setOv(null)} data-testid="kiosk-confirm">
          <span className="grid h-28 w-28 place-items-center rounded-full bg-white/20">
            <Icon name="check" size={64} />
          </span>
          <div className="mt-5 text-lg opacity-90">أهلا {firstName(ov.r.card.customer)}</div>
          <div className="mt-1 text-[56px] font-bold leading-none">
            <ChangeText text={ov.r.change} />
          </div>
          <div className="mt-3 max-w-sm text-base opacity-90" role="status">{ov.r.message}</div>
          <div className="mt-5 w-full max-w-sm rounded-2xl bg-white/15 p-4">
            {ov.r.card.grid ? <StampStrip card={{ ...ov.r.card, fg: "#FFFFFF" }} big /> : null}
            <div className="mt-2 text-sm">
              {ov.r.card.headline.label}: <b>{ov.r.card.headline.value}</b>
            </div>
          </div>
          {ov.r.earnedReward && <div className="mt-4 rounded-full bg-amber px-4 py-1.5 text-sm font-bold text-navy">مكافأتك جاهزة! اطلبها من الموظف</div>}
        </button>
      )}

      {ov?.k === "msg" && (
        <button
          className={`fixed inset-0 z-40 flex flex-col items-center justify-center px-8 text-center text-white ${ov.tone === "bad" ? "bg-bad" : "bg-amber-600"}`}
          onClick={() => setOv(null)}
        >
          {/* the overlay stays a button (role=alert on it replaced the button role); the message is the alert (review 2026-12-21C, A11Y-6) */}
          <SIcon name="alert" size={64} />
          <span role="alert" className="flex flex-col items-center">
            <span className="mt-4 block text-2xl font-bold">{ov.title}</span>
            <span className="mt-2 block max-w-sm text-base opacity-90">{ov.text}</span>
          </span>
          <span className="mt-6 block text-xs opacity-75">اضغط للمتابعة</span>
        </button>
      )}

      {ov?.k === "pick" && (
        <PickDialog
          cards={ov.cards}
          onPick={(c) => {
            setOv(null);
            void handleCard(c);
          }}
          onClose={() => setOv(null)}
        />
      )}

      {ov?.k === "card" && (
        <KioskCard card={ov.card} busy={busy} onAdd={() => void addOne(ov.card)} onClose={() => setOv(null)} />
      )}

      {exitAsk && <ExitPrompt onCancel={() => setExitAsk(false)} onOk={onExit} />}
    </div>
  );
}

/** «اختر البطاقة» when one scan matched several cards: a real dialog (focus moves in, Tab stays inside, Esc closes). */
function PickDialog({ cards, onPick, onClose }: { cards: ScanCard[]; onPick: (c: ScanCard) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, onClose);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-5">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="k-pick-title" tabIndex={-1} className="w-full max-w-sm overflow-hidden rounded-2xl bg-white text-ink outline-none">
        <div id="k-pick-title" className="p-4 text-center font-semibold text-navy">اختر البطاقة</div>
        {cards.map((c) => (
          <button key={c.id} onClick={() => onPick(c)} className="flex w-full items-center justify-between border-t border-line px-4 py-3 text-start text-sm">
            <span>
              <b>{firstName(c.customer)}</b>
              <span className="block text-xs text-mut">{c.cardName}</span>
            </span>
            <span className="en text-xs text-mut">{c.code}</span>
          </button>
        ))}
        <button onClick={onClose} className="w-full border-t border-line py-3 text-sm text-info">إلغاء</button>
      </div>
    </div>
  );
}

/**
 * What a customer sees after scanning on the kiosk (auto-add off, or a card that needs staff): their first name, the
 * card and its balance, and at most ONE action: add one stamp / visit. No quantity, no amount, no «صرف», no customer
 * details; everything else is «راجع الموظف».
 */
function KioskCard({ card: c, busy, onAdd, onClose }: { card: ScanCard; busy: boolean; onAdd: () => void; onClose: () => void }) {
  const used = c.type === "multipass" && c.visits >= c.visitsTotal;
  const canAdd = kioskCanAdd(c) && !used;
  const addLabel = c.type === "stamp" ? (c.stampsPerVisit > 1 ? "أضف زيارة" : "أضف ختمًا") : c.spec.add || "تسجيل زيارة";
  const why = c.daily
    ? c.daily.title
    : used
      ? "انتهت زيارات الباقة."
      : "هذه البطاقة تحتاج مبلغ الشراء أو بيانات يدخلها الموظف.";
  // focus moves to the action, Tab stays inside, Esc closes (not while an add is in flight: its result replaces this)
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, () => {
    if (!busy) onClose();
  });
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-5 text-ink" role="dialog" aria-modal="true" aria-labelledby="k-card-name" data-testid="kiosk-card">
      <div ref={ref} tabIndex={-1} className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-center shadow-2xl outline-none">
        <div className="p-5" style={{ background: c.bg, color: c.fg }}>
          <div className="line-clamp-2 break-words text-xs opacity-75">{c.cardName}</div>
          <h2 id="k-card-name" className="mt-1 line-clamp-2 break-words text-2xl font-bold leading-[1.6]">أهلا {firstName(c.customer)}</h2>
          {c.grid ? (
            <div className="mt-3">
              <StampStrip card={c} big />
            </div>
          ) : null}
          <div className="mt-3 text-sm">
            {c.headline.label}: <b>{c.headline.value}</b>
          </div>
        </div>
        <div className="p-5">
          {c.type === "stamp" && c.rewardsAvailable > 0 && (
            <p className="mb-3 rounded-full bg-amber-soft px-4 py-1.5 text-sm font-semibold text-amber-900">لديك مكافأة جاهزة! اطلبها من الموظف</p>
          )}
          {canAdd ? (
            <button onClick={onAdd} disabled={busy} className="btn btn-am min-h-14 w-full py-3.5 text-lg" data-testid="kiosk-add">
              {busy ? "جاري الإضافة…" : addLabel}
            </button>
          ) : (
            <p className="rounded-xl bg-canvas p-3 text-sm text-ink" role="status" data-testid="kiosk-staff">
              <b className="block text-navy">راجع الموظف لإتمام العملية</b>
              <span className="mt-1 block text-xs text-mut">{why}</span>
            </p>
          )}
          <button onClick={onClose} disabled={busy} className="mt-2.5 min-h-12 w-full rounded-xl py-3 text-[15px] text-info" data-testid="kiosk-card-close">
            {canAdd ? "إلغاء" : "حسنًا"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ExitPrompt({ onCancel, onOk }: { onCancel: () => void; onOk: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!pw) return setErr("أدخل كلمة المرور");
    setBusy(true);
    const r = await post("/api/scanner/verify", { password: pw });
    setBusy(false);
    if (r.ok) onOk();
    else setErr(r.data.error || "كلمة المرور غير صحيحة");
  }
  const ref = useRef<HTMLFormElement>(null);
  useDialog(ref, true, onCancel, { initial: "input" });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6 text-ink" role="dialog" aria-modal="true" aria-labelledby="k-exit-title">
      <form method="post"
        ref={ref}
        className="w-full max-w-[300px] overflow-hidden rounded-[14px] bg-white/95 text-center shadow-xl backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <div className="px-4 pt-4">
          <b id="k-exit-title" className="text-[15px] text-navy">الخروج من وضع الكشك</b>
          <p className="mt-1 text-xs text-mut">أدخل كلمة مرور حساب الماسح أو كلمة مرور المالك.</p>
          <input
            type="password"
            value={pw}
            onChange={(e) => {
              setPw(e.target.value);
              setErr("");
            }}
            aria-label="كلمة المرور"
            // a wrong password is announced and tied to the field (review 2026-12-21C, A11Y-6)
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? "k-exit-err" : undefined}
            className="inp en mt-3 text-center"
            autoComplete="current-password"
          />
          {err && <p id="k-exit-err" role="alert" className="mt-1.5 text-xs text-bad">{err}</p>}
        </div>
        <div className="mt-4 grid grid-cols-2 border-t border-line text-[15px]">
          <button type="button" onClick={onCancel} className="border-e border-line py-3 text-info">إلغاء</button>
          <button disabled={busy} className="py-3 font-semibold text-info">{busy ? "…" : "خروج"}</button>
        </div>
      </form>
    </div>
  );
}
