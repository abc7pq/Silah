"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { arCount } from "@/components/dashboard/plural";
import type { ScanCard } from "@/lib/scanner";
import { SIcon } from "./icons";
import { fmtDate, newRequestId, post, relTime } from "./prefs";
import { useDialog } from "./useDialog";
import { parseMoneyInput } from "@/lib/digits";
import { awaitingActivation } from "@/lib/cardModel";
import { ALL_PERMISSIONS, deniedMessage, type PermissionKey } from "@/lib/permissions";

export type ActionResult = {
  message: string;
  change: string;
  card: ScanCard;
  earnedReward: boolean;
  test?: boolean;
  duplicate?: boolean;
  txId?: string;
  kind?: string;
  amount?: number;
  at?: string;
};
/** An add that failed on the network, handed to the outbox (queue.ts) with its idempotency key. */
export type QueueInput = { requestId: string; body: Record<string, unknown>; label: string };

/** Glossary counts: ختم واحد / ختمان / 3–10 أختام / 11+ ختمًا (client copy of lib/scanner stampsAr — that module is server-only). */
const stampsAr = (n: number) => (n === 1 ? "ختم واحد" : n === 2 ? "ختمان" : n >= 3 && n <= 10 ? `${n} أختام` : `${n} ختمًا`);

/** Primary button text for stamp cards with the glossary counts: أضف ختمًا / أضف ختمين / أضف 3 أختام / أضف 11 ختمًا. */
export function addStampsLabel(n: number) {
  return n === 1 ? "أضف ختمًا" : n === 2 ? "أضف ختمين" : n >= 3 && n <= 10 ? `أضف ${n} أختام` : `أضف ${n} ختمًا`;
}

const INSTALL: Record<string, string> = {
  apple: "Apple Wallet",
  google: "Google Wallet",
  pwa: "تطبيق ويب على الشاشة الرئيسية",
};

/** «يحتاج نقطة واحدة إضافية / نقطتين إضافيتين / 5 نقاط إضافية / 15 نقطة إضافية». */
const POINTS_MORE: [string, string, string, string] = ["نقطة واحدة إضافية", "نقطتين إضافيتين", "نقاط إضافية", "نقطة إضافية"];
const EXPIRED_STAMPS: [string, string, string, string] = ["ختم واحد", "ختمين", "أختام", "ختمًا"];
const n2 = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
const isArabic = (s: string | undefined) => !!s && /[؀-ۿ]/.test(s);

/** "+2 ختم" rendered with the signed number isolated LTR so the sign stays in front of the digits. */
export function ChangeText({ text }: { text: string }) {
  const m = text.match(/^([+−-][\d.,]+)(\s.*)?$/);
  if (!m) return <>{text}</>;
  return (
    <>
      <bdi className="en" dir="ltr">{m[1]}</bdi>
      {m[2] ?? ""}
    </>
  );
}

export function StampStrip({ card, big = false }: { card: ScanCard; big?: boolean }) {
  if (!card.grid) return null;
  const sz = big ? "h-7 w-7" : "h-[22px] w-[22px]";
  return (
    <div className="flex flex-wrap justify-center gap-1.5" role="img" aria-label={`${card.grid.filled} من ${card.grid.total}`}>
      {Array.from({ length: card.grid.total }, (_, i) => {
        const on = i < card.grid!.filled;
        return (
          <span
            key={i}
            className={`${sz} grid place-items-center rounded-full border-2`}
            style={on ? { background: card.stampColor, borderColor: card.stampColor } : { borderColor: `${card.fg}55` }}
          >
            {on && <Icon name="check" size={big ? 15 : 12} className="text-white" />}
          </span>
        );
      })}
    </div>
  );
}

function Row({ k, v, en = false }: { k: string; v: React.ReactNode; en?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm last:border-b-0">
      <span className="shrink-0 text-mut">{k}</span>
      <span className={`min-w-0 text-end font-medium text-ink [overflow-wrap:anywhere] ${en ? "en" : ""}`} dir={en ? "ltr" : undefined}>
        {v}
      </span>
    </div>
  );
}

function when(d: string | null) {
  if (!d) return "—";
  const r = relTime(d);
  return (
    <>
      <span className="en" dir="ltr">{fmtDate(d)}</span>
      {r && <span className="block text-[11px] font-normal text-mut">{r}</span>}
    </>
  );
}

/** Test-mode notice; the owner can activate the program right here (optionally wiping the test transactions). */
function TestModeBanner({ card, isOwner, onActivated }: { card: ScanCard; isOwner: boolean; onActivated: (wiped: boolean) => Promise<void> }) {
  const [wipe, setWipe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function activate() {
    setBusy(true);
    setErr("");
    const r = await post<{ status?: string; wiped?: unknown }>(`/api/cards/${card.cardId}/status`, { status: "active", ...(wipe ? { wipeTest: true } : {}) });
    if (!r.ok) {
      setBusy(false);
      setErr(
        r.network
          ? r.data.error || "تعذّر الاتصال بالخادم. أعد المحاولة."
          : r.status === 401 || r.status === 404
            ? "تعذّر التحقق من صلاحية المالك على هذا الجهاز. فعّل البطاقة من لوحة التحكم (البطاقات ← تفعيل)."
            : isArabic(r.data.error)
              ? r.data.error!
              : "تعذّر تفعيل البطاقة. حاول مجددًا أو فعّلها من لوحة التحكم.",
      );
      return;
    }
    await onActivated(wipe && !!r.data.wiped);
    setBusy(false);
  }
  return (
    <div className="mb-3 rounded-xl border border-amber/40 bg-amber-soft p-3 text-amber-900" role="note" aria-labelledby="sc-test-title" data-testid="test-mode">
      <div className="flex gap-2.5">
        <SIcon name="alert" size={20} className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <b id="sc-test-title" className="block text-sm">وضع تجريبي</b>
          <p className="mt-0.5 text-xs leading-relaxed">
            هذا البرنامج لم يُفعَّل بعد. يمكنك تجربة كل العمليات عليه، وتُسجَّل كعمليات تجريبية لا تُحتسب في الإحصاءات والإيرادات.
            {!isOwner && " يفعّله المالك من لوحة التحكم."}
          </p>
        </div>
      </div>
      {isOwner && (
        <div className="mt-2.5 border-t border-amber/30 pt-2.5">
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs font-medium">
            <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} className="h-5 w-5 shrink-0 accent-navy" />
            احذف العمليات التجريبية (تُصفَّر أرصدة البطاقات التجريبية)
          </label>
          <button onClick={activate} disabled={busy} className="btn mt-1 min-h-11 w-full" data-testid="activate-card">
            {busy ? "جاري التفعيل…" : "فعّل البطاقة الآن"}
          </button>
          {err && (
            <p className="mt-2 text-xs font-medium text-bad" role="alert">
              {err}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Paused program: the owner can resume it right here (one action); staff are told to ask the owner. */
function ResumeButton({ card, onResumed }: { card: ScanCard; onResumed: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        onClick={async () => {
          setBusy(true);
          setErr("");
          const r = await post(`/api/cards/${card.cardId}/status`, { status: "active" });
          if (r.ok) await onResumed();
          else setErr(r.network ? "تعذّر الاتصال بالخادم. أعد المحاولة." : "تعذّر استئناف البرنامج. استأنفه من لوحة التحكم (البطاقات).");
          setBusy(false);
        }}
        disabled={busy}
        className="btn mt-2.5 min-h-14 w-full text-[15px]"
        data-testid="resume-card"
      >
        {busy ? "جاري الاستئناف…" : "استأنف البرنامج الآن"}
      </button>
      {err && <p className="mt-1.5 text-xs font-medium text-bad" role="alert">{err}</p>}
    </>
  );
}

export function CardScreen({
  card,
  device,
  isOwner = false,
  onClose,
  onDone,
  onCardUpdate,
  announce,
  onFail,
  onQueue,
  perms = ALL_PERMISSIONS,
}: {
  card: ScanCard;
  device: "scanner" | "kiosk";
  isOwner?: boolean;
  /** what the signed-in staff member may do (per-manager permissions); the server enforces the same */
  perms?: PermissionKey[];
  onClose: () => void;
  onDone: (r: ActionResult) => void;
  onCardUpdate?: (c: ScanCard) => void;
  announce?: (t: string) => void;
  /** a refusal or network error was shown (error sound / vibration) */
  onFail?: () => void;
  /** offline outbox: an add that failed on the network is handed over instead of showing «إعادة المحاولة» */
  onQueue?: (q: QueueInput) => void;
}) {
  const sp = card.spec;
  const block = card.block;
  // using a coupon hands out the reward: it needs «صرف المكافآت» like the server (review 2026-12-19, M4)
  const mayEarn = perms.includes(card.type === "coupon" ? "redeem" : "earn");
  const mayRedeem = perms.includes("redeem");
  const canAdd = mayEarn && (!block || block.allow.includes("add"));
  const canRedeem = mayRedeem && !!sp.redeem && (!block || block.allow.includes("redeem"));
  const [mode, setMode] = useState<"add" | "redeem">((!canAdd && canRedeem) || (!mayEarn && mayRedeem && !!sp.redeem) ? "redeem" : "add");
  const [qty, setQty] = useState(1);
  const [purchase, setPurchase] = useState("");
  const [comment, setComment] = useState("");
  const [reward, setReward] = useState(() => {
    const i = card.rewards.findIndex((r) => r.cost <= card.points);
    return i < 0 ? 0 : i;
  });
  const [err, setErr] = useState("");
  const [netErr, setNetErr] = useState("");
  const [notice, setNotice] = useState("");
  const [fieldErr, setFieldErr] = useState<{ purchase?: string; comment?: string }>({});
  const [busy, setBusy] = useState(false);
  // quantity stepper / optional amount + comment stay folded until needed (one big button for the usual single stamp)
  const [more, setMore] = useState(false);
  const [extras, setExtras] = useState(false);
  // idempotency: one id per intended action, reused by every retry until the server confirms it
  const requestId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const ref = useDialog<HTMLDivElement>(onClose);

  const t = card.type;
  const stampRedeem = mode === "redeem" && t === "stamp";
  const qtyAllowed = (mode === "add" && sp.askQty) || (stampRedeem && card.rewardsAvailable > 1);
  const showStepper = qtyAllowed && more;
  const visitUnit = !stampRedeem && card.spec.qtyUnit === "visit";
  const maxQty = stampRedeem ? Math.max(1, card.rewardsAvailable) : visitUnit && card.oncePerDay ? 1 : 99;
  // amount field: purchase for accrual, amount for cashback/gift redemption, top-up for gift
  const amountMode: "purchase" | "spend" | "topup" | null =
    mode === "add"
      ? t === "gift"
        ? "topup"
        : sp.askPurchase || card.req.purchaseRequired
          ? "purchase"
          : t === "stamp"
            ? "purchase"
            : null
      : t === "cashback" || t === "gift"
        ? "spend"
        : null;
  const amountRequired = mode === "add" ? t === "gift" || card.req.purchaseRequired || (sp.askPurchase && !sp.askQty) : amountMode === "spend";
  const amountLabel =
    amountMode === "topup" ? "مبلغ الشحن (ر.س)" : amountMode === "spend" ? "المبلغ المراد خصمه من الرصيد (ر.س)" : amountRequired ? "مبلغ الشراء (ر.س)" : "مبلغ الشراء (اختياري، ر.س)";
  const commentRequired = mode === "add" && card.req.commentRequired;
  // an optional purchase amount is shown right under the main button (not folded): it is what fills the revenue numbers
  const inlineAmount = mode === "add" && amountMode === "purchase" && !amountRequired;

  // explicit, never-silent reasons the current action cannot run
  let reason = "";
  const denied = mode === "add" ? (mayEarn ? null : card.type === "coupon" ? "redeem" : "earn") : mayRedeem ? null : "redeem";
  if (denied) reason = deniedMessage(denied);
  else if (block && !(mode === "add" ? canAdd : canRedeem)) reason = block.title;
  else if (mode === "add" && card.daily) reason = card.daily.title;
  else if (stampRedeem && card.rewardsAvailable < 1) {
    const total = card.grid?.total ?? 0;
    const left = total ? total - (card.stamps % total) : 0;
    reason = `لا توجد مكافآت متاحة بعد${left ? ` — يحتاج العميل ${arCount(left, ["ختمًا واحدًا إضافيًا", "ختمين إضافيين", "أختام إضافية", "ختمًا إضافيًا"])}` : ""}`;
  } else if (mode === "redeem" && t === "reward" && card.rewards.length && card.points < (card.rewards[reward]?.cost ?? 0))
    reason = `النقاط غير كافية لهذه المكافأة — يحتاج ${arCount((card.rewards[reward]?.cost ?? 0) - card.points, POINTS_MORE)}`;
  else if (mode === "redeem" && (t === "cashback" || t === "gift") && card.balance <= 0) reason = "الرصيد صفر — لا يوجد ما يمكن خصمه";
  else if (mode === "add" && t === "multipass" && card.visits >= card.visitsTotal) reason = "انتهت زيارات الباقة — جدّدها من تبويب «صرف»";

  // optional amount / comment (not required): folded behind «مبلغ أو تعليق»
  const hasOptional = (!!amountMode && !amountRequired) || (mode === "add" && !commentRequired);
  function switchMode(m: "add" | "redeem") {
    setMode(m);
    setQty(1);
    setMore(false);
    setErr("");
    setNetErr("");
    setFieldErr({});
    requestId.current = null;
  }
  const n = showStepper ? qty : 1;
  const label =
    mode === "add"
      ? t === "stamp" && (!visitUnit || card.stampsPerVisit === 1)
        ? addStampsLabel(n) // one visit = one stamp: say stamps
        : t === "stamp"
          ? n === 1
            ? `أضف زيارة (${stampsAr(card.stampsPerVisit)})`
            : n === 2
              ? `أضف زيارتين (${stampsAr(2 * card.stampsPerVisit)})`
              : `أضف ${n} ${n <= 10 ? "زيارات" : "زيارة"} (${stampsAr(n * card.stampsPerVisit)})`
          : sp.add
      : stampRedeem && n > 1
        ? `صرف ${n} ${n === 2 ? "مكافأتين" : n <= 10 ? "مكافآت" : "مكافأة"}`
        : sp.redeem ?? "";
  const modeBlocked = !!block && !block.allow.includes(mode);
  const showForm = !modeBlocked;

  // the value that will be sent, shown under the amount field (review 2026-12-21C, INPUT-1)
  const money = parseMoneyInput(purchase);
  // the money format of the glossary: two decimals unless whole, the number isolated, a no-break space before «ر.س»;
  // the verb says what happens to the amount (review R41 UI-10)
  const previewAmt =
    purchase.trim() && !fieldErr.purchase && money.value !== null && Number.isFinite(money.value) && money.value >= 0 ? money.value : null;
  const preview =
    previewAmt === null ? null : (
      <>
        {amountMode === "topup" ? "سيُشحن" : amountMode === "spend" ? "سيُخصم" : "سيُسجَّل"}{" "}
        <bdi className="en">{new Intl.NumberFormat("en-US", { minimumFractionDigits: Number.isInteger(previewAmt) ? 0 : 2, maximumFractionDigits: 2 }).format(previewAmt)}</bdi>
        {"\u00A0"}ر.س
      </>
    );

  async function submit() {
    if (inFlight.current) return; // a second tap while the first request is running never sends again
    setErr("");
    setNotice("");
    const fe: typeof fieldErr = {};
    // Arabic-Indic / Persian digits and «٫» typed on an Arabic keyboard are accepted (empty = 0); «12,5» is 12.5 and an
    // ambiguous comma is refused (review 2026-12-21C, INPUT-1: it used to be dropped, so «12,5» sent 125)
    const amt = purchase.trim() ? (money.value ?? NaN) : 0;
    if (amountMode && purchase.trim() && (!Number.isFinite(amt) || amt < 0)) fe.purchase = money.error ?? "أدخل مبلغًا صحيحًا بالأرقام";
    else if (amountMode && amountRequired && !(amt > 0))
      fe.purchase = amountMode === "topup" ? "أدخل مبلغ الشحن" : amountMode === "spend" ? "أدخل المبلغ المراد خصمه" : "أدخل مبلغ الشراء — مطلوب لهذه البطاقة";
    else if (amountMode === "spend" && amt > card.balance) fe.purchase = `المبلغ أكبر من الرصيد المتاح (${n2(card.balance)} ر.س)`;
    if (commentRequired && !comment.trim()) fe.comment = "اكتب تعليقًا — مطلوب لهذه البطاقة";
    setFieldErr(fe);
    if (fe.purchase || fe.comment) {
      if (fe.purchase && amountMode === "purchase" && !amountRequired && !inlineAmount) setExtras(true);
      onFail?.();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    requestId.current ??= newRequestId();
    const r = await post<ActionResult>("/api/scanner/action", {
      id: card.id,
      action: mode,
      qty: showStepper ? qty : 1,
      purchase: Number.isFinite(amt) ? amt : 0,
      rewardIndex: reward,
      comment: comment.trim(),
      device,
      requestId: requestId.current,
    }, onQueue && mode === "add" ? 8000 : 15000); // a busy counter does not wait 15 s: queue the add after 8 s
    inFlight.current = false;
    setBusy(false);
    if (r.ok) {
      requestId.current = null;
      setNetErr("");
      onDone(r.data);
      return;
    }
    if (r.network && onQueue && mode === "add") {
      // busy counter: hand the add to the outbox (same requestId) and move on to the next customer
      const id = requestId.current;
      requestId.current = null;
      onQueue({ requestId: id, label, body: { id: card.id, action: mode, qty: showStepper ? qty : 1, purchase: Number.isFinite(amt) ? amt : 0, rewardIndex: reward, comment: comment.trim(), device, requestId: id } });
      return;
    }
    onFail?.();
    if (r.network) {
      // keep the same requestId: if the first request did reach the server, the retry returns that result instead of adding again
      setNetErr(r.data.error || "تعذّر الاتصال بالخادم.");
      announce?.(`لم تكتمل العملية: ${r.data.error || "تعذّر الاتصال بالخادم"}`);
      return;
    }
    // business-rule rejection: nothing was stored, the next attempt is a new action
    requestId.current = null;
    setNetErr("");
    if (r.data.field === "comment") setFieldErr({ comment: r.data.error });
    else if (r.data.field === "purchase") setFieldErr({ purchase: r.data.error });
    else setErr(r.data.error || "تعذّر تنفيذ العملية");
    announce?.(r.data.error || "تعذّر تنفيذ العملية");
  }

  async function refreshAfterActivation(wiped: boolean, message?: string) {
    const l = await post<{ cards: ScanCard[] }>("/api/scanner/lookup", { q: card.code });
    const fresh = l.data.cards?.find((c) => c.id === card.id);
    const text = message ?? (wiped ? "تم تفعيل البطاقة وحذف العمليات التجريبية — العمليات الآن حقيقية" : "تم تفعيل البطاقة — العمليات الآن حقيقية");
    setNotice(text);
    announce?.(text);
    if (fresh) onCardUpdate?.(fresh);
  }

  const expiredStampsText =
    t === "stamp" && card.expiredStamps > 0
      ? `انتهت صلاحية ${arCount(card.expiredStamps, EXPIRED_STAMPS)} ولم ${card.expiredStamps === 1 ? "يعد يُحتسب" : "تعد تُحتسب"} — الأختام الصالحة الآن: ${card.stamps}`
      : "";

  return (
    <div ref={ref} data-scanner-dialog className="fixed inset-0 z-40 overflow-y-auto bg-surface" role="dialog" aria-modal="true" aria-labelledby="sc-card-customer">
      <div className="mx-auto max-w-md pb-10">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-surface/95 px-3 py-2 backdrop-blur">
          <button onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full text-navy hover:bg-canvas" aria-label="رجوع">
            <SIcon name="back" size={22} />
          </button>
          <b className="text-[15px] text-navy">بطاقة العميل</b>
          <span className="w-11" />
        </div>

        {/* pass header */}
        <div className="mx-4 rounded-2xl p-4 text-center shadow-sm" style={{ background: card.bg, color: card.fg }}>
          <div className="line-clamp-2 break-words text-xs opacity-75 [overflow-wrap:anywhere]">
            {card.cardName} · {card.typeName}
          </div>
          <h2 id="sc-card-customer" tabIndex={-1} data-autofocus className="mt-1 line-clamp-2 break-words text-[22px] font-bold leading-[1.6] outline-none [overflow-wrap:anywhere]" title={card.customer} data-testid="card-customer">
            {card.customer}
          </h2>
          {card.testMode && <span className="mt-1.5 inline-block rounded-full bg-amber px-2.5 py-0.5 text-[11px] font-bold text-navy">تجريبية</span>}
          {card.grid ? (
            <div className="mt-3">
              <StampStrip card={card} />
              <div className="mt-2 text-xs opacity-80">
                {t === "multipass" ? `الزيارات المستخدمة: ${card.grid.filled} من ${card.grid.total}` : `الأختام: ${card.grid.filled} من ${card.grid.total}`}
                {t === "stamp" && ` · المكافآت المتاحة: ${card.rewardsAvailable}`}
              </div>
              {t === "stamp" && (card.stampNotice || card.expiredStamps > 0) && (
                <div className="mt-1.5 text-[11px] font-semibold opacity-90" data-testid="stamp-life-notice">
                  {[card.stampNotice, card.expiredStamps > 0 ? `انتهت صلاحية ${arCount(card.expiredStamps, EXPIRED_STAMPS)}` : ""].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3">
              <div className="text-[11px] opacity-75">{card.headline.label}</div>
              <div className="break-words text-[28px] font-bold leading-tight">{card.headline.value}</div>
            </div>
          )}
        </div>

        <div className="mx-4 mt-3 rounded-2xl border border-line bg-white p-4">
          {notice && (
            <p className="mb-3 rounded-xl bg-ok-soft p-3 text-sm font-medium text-ok" role="status">
              {notice}
            </p>
          )}
          {card.testMode && !block && <TestModeBanner card={card} isOwner={isOwner && device === "scanner"} onActivated={refreshAfterActivation} />}
          {block && (
            <div className={`mb-3 rounded-xl p-3 ${block.allow.length ? "bg-amber-soft text-amber-900" : "bg-bad-soft text-bad"}`} role="alert" data-testid="card-block">
              <div className="flex gap-2.5">
                <SIcon name="alert" size={20} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <b className="block text-sm">{block.title}</b>
                  <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                    {block.hint}
                    {!isOwner && (block.code === "paused" || block.code === "expired") && " اطلب ذلك من المالك."}
                  </p>
                </div>
              </div>
              {block.code === "paused" && isOwner && device === "scanner" && <ResumeButton card={card} onResumed={() => refreshAfterActivation(false, "تم استئناف البرنامج — يمكنك الإضافة الآن")} />}
              {block.code === "expired" && !block.allow.length && isOwner && device === "scanner" && (
                <a href={`/dashboard/customers/${card.customerId}`} className="btn btn-white mt-2.5 flex min-h-14 w-full items-center justify-center text-[15px]" data-testid="open-customer">
                  افتح ملف العميل
                </a>
              )}
            </div>
          )}
          {card.daily && !block && mode === "add" && (
            <div className="mb-3 rounded-xl bg-amber-soft p-3 text-amber-900" role="alert" data-testid="daily-block">
              <div className="flex gap-2.5">
                <SIcon name="timer" size={20} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <b className="block text-sm">{card.daily.title}</b>
                  <p className="mt-0.5 text-xs leading-relaxed opacity-90">{card.daily.hint}</p>
                </div>
              </div>
              {canRedeem && (t !== "stamp" || card.rewardsAvailable > 0) && (
                <button onClick={() => switchMode("redeem")} className="btn mt-2.5 min-h-14 w-full text-[15px]" data-testid="go-redeem">
                  انتقل إلى {sp.redeem}
                </button>
              )}
            </div>
          )}
          {expiredStampsText && !block && mode === "add" && (
            <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-xs text-ink" role="note" data-testid="expired-stamps">
              {expiredStampsText} — يمكنك الإضافة كالمعتاد.
            </p>
          )}

          {sp.redeem && (!block || block.allow.length > 0) && mayEarn && mayRedeem && (
            <div className="grid grid-cols-2 rounded-[11px] bg-canvas p-1 text-sm" role="tablist" aria-label="نوع العملية">
              {(["add", "redeem"] as const).map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => switchMode(m)}
                  className={`min-h-12 rounded-lg py-2.5 text-[15px] ${mode === m ? "bg-white font-semibold text-navy shadow-sm" : "text-mut"}`}
                >
                  {m === "add" ? "إضافة" : "صرف"}
                  {m === "redeem" && t === "stamp" && card.rewardsAvailable > 0 && (
                    <span className="ms-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-amber px-1 text-[11px] font-bold text-navy" aria-label={`${card.rewardsAvailable} متاحة`}>
                      {card.rewardsAvailable}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {showForm && showStepper && (
            <div className="mt-4 flex items-center justify-between">
              <button
                onClick={() => setQty(Math.max(1, qty - 1))}
                className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-white text-2xl text-navy active:bg-canvas"
                aria-label="إنقاص"
              >
                −
              </button>
              <div className="text-center" aria-live="polite">
                <div className="en text-[44px] font-bold leading-none text-navy" data-testid="qty">{qty}</div>
                <div className="kl mt-1">
                  {stampRedeem ? (qty > 2 && qty < 11 ? "مكافآت" : "مكافأة") : visitUnit && card.stampsPerVisit > 1 ? (qty > 2 && qty < 11 ? "زيارات" : "زيارة") : qty === 2 ? "ختمان" : qty > 2 && qty < 11 ? "أختام" : qty > 10 ? "ختمًا" : "ختم"}
                  {visitUnit && card.stampsPerVisit > 1 && ` = ${arCount(qty * card.stampsPerVisit, ["ختم واحد", "ختمان", "أختام", "ختمًا"])}`}
                </div>
              </div>
              <button
                onClick={() => setQty(Math.min(maxQty, qty + 1))}
                className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-white text-2xl text-navy active:bg-canvas"
                aria-label="زيادة"
              >
                ＋
              </button>
            </div>
          )}

          {showForm && mode === "redeem" && t === "reward" && card.rewards.length > 0 && (
            <div className="mt-3 space-y-2">
              {card.rewards.map((r, i) => {
                const short = r.cost - card.points;
                return (
                  <button
                    key={i}
                    onClick={() => setReward(i)}
                    aria-pressed={reward === i}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border p-3 text-start text-sm ${reward === i ? "border-navy ring-2 ring-navy/10" : "border-line"}`}
                  >
                    <span className="min-w-0">
                      <b className="block break-words text-ink">{r.name}</b>
                      <span className="block text-xs text-mut">{short > 0 ? `يحتاج ${arCount(short, POINTS_MORE)}` : "متاحة للاستبدال"}</span>
                    </span>
                    <span className="en shrink-0 text-xs font-semibold text-navy" dir="ltr">{n2(r.cost)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {mode === "redeem" && (t === "membership" || t === "multipass") && (
            <p className="mt-3 rounded-xl bg-canvas p-3 text-xs text-mut">
              {t === "membership" ? "سيتم تمديد العضوية لفترة جديدة كاملة." : `سيتم تجديد الباقة إلى ${card.visitsTotal} زيارات.`}
            </p>
          )}

          {showForm && amountMode && !inlineAmount && (amountRequired || extras) && (
            <>
              <label className="lb" htmlFor="sc-amount">{amountLabel}</label>
              <input
                id="sc-amount"
                value={purchase}
                onChange={(e) => {
                  setPurchase(e.target.value);
                  setFieldErr((f) => ({ ...f, purchase: undefined }));
                }}
                inputMode="decimal"
                dir="ltr"
                placeholder="0.00"
                aria-invalid={!!fieldErr.purchase}
                aria-describedby={fieldErr.purchase ? "sc-amount-err" : undefined}
                className={`inp en min-h-11 text-base sm:text-sm ${fieldErr.purchase ? "border-bad" : ""}`}
              />
              {fieldErr.purchase && <p id="sc-amount-err" className="mt-1 text-xs text-bad" role="alert">{fieldErr.purchase}</p>}
              {preview && <p className="mt-1 text-xs text-mut" data-testid="amount-preview">{preview}</p>}
            </>
          )}

          {showForm && mode === "add" && (commentRequired || extras) && (
            <>
              <label className="lb" htmlFor="sc-comment">{commentRequired ? "تعليق" : "تعليق (اختياري)"}</label>
              <input
                id="sc-comment"
                value={comment}
                maxLength={300}
                onChange={(e) => {
                  setComment(e.target.value);
                  setFieldErr((f) => ({ ...f, comment: undefined }));
                }}
                placeholder="مثال: رقم الفاتورة أو ملاحظة"
                aria-invalid={!!fieldErr.comment}
                aria-describedby={fieldErr.comment ? "sc-comment-err" : undefined}
                className={`inp min-h-11 text-base sm:text-sm ${fieldErr.comment ? "border-bad" : ""}`}
              />
              {fieldErr.comment && <p id="sc-comment-err" className="mt-1 text-xs text-bad" role="alert">{fieldErr.comment}</p>}
            </>
          )}

          {showForm && mode === "add" && (card.req.dailyLimit > 0 || (visitUnit && card.oncePerDay)) && (
            <p className="mt-2 text-[11px] text-mut">
              {card.req.dailyLimit > 0 && `الحد اليومي لهذه البطاقة: ${arCount(card.req.dailyLimit, ["ختم واحد", "ختمان", "أختام", "ختمًا"])} (يبدأ اليوم من منتصف الليل بتوقيت الرياض). `}
              {visitUnit && card.oncePerDay && "زيارة واحدة فقط في اليوم لهذه البطاقة."}
            </p>
          )}

          {reason && (denied || (!block && !(mode === "add" && card.daily))) && <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber-900" role="status" data-testid={denied ? "action-denied" : "action-reason"}>{reason}</p>}
          {err && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert" data-testid="action-error">{err}</p>}
          {netErr && (
            <div className="mt-3 rounded-lg bg-bad-soft px-3 py-2.5 text-sm text-bad" role="alert" data-testid="net-error">
              <p>{netErr}</p>
              <p className="mt-0.5 text-xs opacity-90">إعادة المحاولة آمنة: لن تُضاف العملية مرتين.</p>
              <button onClick={submit} disabled={busy} className="btn mt-2 min-h-14 w-full bg-bad" data-testid="retry">
                {busy ? "جاري إعادة المحاولة…" : "إعادة المحاولة"}
              </button>
            </div>
          )}

          {reason ? (
            <button disabled className="btn mt-4 min-h-16 w-full whitespace-normal py-3.5 text-[16px]" aria-describedby="sc-reason" title={reason}>
              {label} — غير متاح
              <span id="sc-reason" className="sr-only">{reason}</span>
            </button>
          ) : (
            !netErr && (
              <button
                disabled={busy}
                aria-busy={busy}
                onClick={submit}
                className="btn btn-am mt-4 min-h-16 w-full whitespace-normal py-3.5 text-lg font-bold"
                data-testid="action-submit"
              >
                {busy ? "جاري التنفيذ…" : label}
              </button>
            )
          )}
          {!reason && showForm && inlineAmount && (
            <div className="mt-2">
              <label className="sr-only" htmlFor="sc-amount">{amountLabel}</label>
              <input
                id="sc-amount"
                value={purchase}
                onChange={(e) => {
                  setPurchase(e.target.value);
                  setFieldErr((f) => ({ ...f, purchase: undefined }));
                }}
                inputMode="decimal"
                dir="ltr"
                placeholder="مبلغ الشراء (اختياري)"
                aria-invalid={!!fieldErr.purchase}
                aria-describedby={fieldErr.purchase ? "sc-amount-err" : undefined}
                className={`inp min-h-11 text-center text-base sm:text-sm ${fieldErr.purchase ? "border-bad" : ""}`}
                data-testid="inline-amount"
              />
              {fieldErr.purchase && <p id="sc-amount-err" className="mt-1 text-xs text-bad" role="alert">{fieldErr.purchase}</p>}
              {preview && <p className="mt-1 text-center text-xs text-mut" data-testid="amount-preview">{preview}</p>}
            </div>
          )}
          {!reason && showForm && ((qtyAllowed && !more) || (hasOptional && !extras)) && (
            <div className="mt-2 flex gap-2">
              {qtyAllowed && !more && (
                <button onClick={() => setMore(true)} className="min-h-12 flex-1 rounded-xl border border-line px-3 text-sm font-semibold text-navy active:bg-canvas" data-testid="more-qty">
                  كمية أخرى
                </button>
              )}
              {hasOptional && !extras && (
                <button onClick={() => setExtras(true)} className="min-h-12 flex-1 rounded-xl border border-line px-3 text-sm font-semibold text-navy active:bg-canvas" data-testid="more-details">
                  {mode === "add" ? (inlineAmount ? "تعليق" : "مبلغ أو تعليق") : "المبلغ"}
                </button>
              )}
            </div>
          )}
        </div>

        <section className="mx-4 mt-3 rounded-2xl border border-line bg-white px-4 py-2" aria-labelledby="sc-cust-info">
          <h3 id="sc-cust-info" className="pt-2 text-[13px] font-semibold text-navy">معلومات العميل</h3>
          <Row k="الاسم" v={card.customer} />
          <Row k="الجوال" v={card.phone || "—"} en={!!card.phone} />
          {card.masked ? (
            <p className="py-2.5 text-xs text-mut" data-testid="customer-masked">{deniedMessage("customers")}</p>
          ) : (
            <>
              <Row k="البريد" v={card.email || "—"} en={!!card.email} />
              <Row k="تاريخ الميلاد" v={card.birthday || "—"} en={!!card.birthday} />
            </>
          )}
        </section>

        <section className="mx-4 mt-3 rounded-2xl border border-line bg-white px-4 py-2" aria-labelledby="sc-card-info">
          <h3 id="sc-card-info" className="pt-2 text-[13px] font-semibold text-navy">معلومات البطاقة</h3>
          {t === "stamp" && <Row k="الأختام الحالية" v={`${card.grid?.filled ?? card.stamps} من ${card.grid?.total ?? "—"}`} />}
          {t === "stamp" && <Row k="المكافآت المتاحة" v={card.rewardsAvailable} />}
          {t !== "stamp" && card.fields.map((f) => <Row key={f.label} k={f.label} v={f.value} />)}
          <Row k="المكافآت المستخدمة" v={card.rewardsRedeemed} />
          <Row k="آخر مكافأة" v={when(card.lastRewardAt ?? card.lastRedeemAt)} />
          <Row k="آخر إضافة" v={when(card.lastVisitAt)} />
          {/* a pending membership's expiresAt = createdAt is a marker, not a date (review 2026-12-21C, TIME-2) */}
          <Row
            k="تاريخ الانتهاء"
            v={awaitingActivation(t, card.expiresAt, card.createdAt) ? "بانتظار التفعيل" : card.expiresAt ? <span className="en" dir="ltr">{fmtDate(card.expiresAt)}</span> : "بدون انتهاء"}
          />
          <Row k="تاريخ التثبيت" v={card.installedAt ? <span className="en" dir="ltr">{fmtDate(card.installedAt)}</span> : <>أُصدرت <span className="en" dir="ltr">{fmtDate(card.createdAt)}</span></>} />
          <Row k="رقم البطاقة" v={card.code} en />
          <Row k="نوع التثبيت" v={INSTALL[card.installedVia] ?? "غير مثبتة"} />
        </section>
      </div>
    </div>
  );
}
