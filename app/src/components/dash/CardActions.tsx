"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { publicOrigin } from "@/lib/publicUrl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { PreviewModal } from "@/components/builder/Modals";
import { arCount } from "@/components/dashboard/plural";
import { useDialog } from "@/components/ui/useDialog";


const OPS: [string, string, string, string] = ["عملية واحدة", "عمليتان", "عمليات", "عملية"];
/** Genitive forms: used after «بطاقات …». */
const CUSTOMERS: [string, string, string, string] = ["عميل واحد", "عميلين", "عملاء", "عميلا"];

/* ------------------------------------------------------------------ dialogs */

/** Accessible modal shell (shared useDialog): Escape / backdrop close, focus moves in, Tab stays inside, focus goes back to the opener. */
export function Dialog({ title, onClose, children, danger }: { title: string; onClose: () => void; children: React.ReactNode; danger?: boolean }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useDialog(true, onClose, ref);
  // dialogs only open after hydration (a click, or the ?activate deep link handled in an effect), so document exists
  return createPortal(
    <div className="hc-fade fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-navy/55 p-4" onMouseDown={onClose}>
      {/* .hc on a wrapper (not the backdrop): app tokens / 4px corners without the canvas background */}
      <div className="hc hc-rise my-4 w-full max-w-[440px] !bg-transparent">
      <div
        ref={ref}
        role={danger ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className="box bg-white p-5 text-start outline-none sm:p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2 id={id} className="h2 text-lg">{title}</h2>
          <button type="button" onClick={onClose} className="-m-2 grid h-11 w-11 shrink-0 place-items-center text-mut hover:text-ink" aria-label="إغلاق">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
      </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * "تفعيل البطاقة" confirmation shown when the card has test transactions.
 * The checkbox (default ON) maps to `wipeTest` of POST /api/cards/{id}/status.
 */
export function ActivateDialog({
  name,
  testTx,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  name: string;
  testTx: number;
  busy: boolean;
  error?: string;
  onConfirm: (wipeTest: boolean) => void;
  onClose: () => void;
}) {
  const [wipe, setWipe] = useState(true);
  return (
    <Dialog title="تفعيل البطاقة" onClose={onClose}>
      <p className="text-sm text-ink">
        بعد التفعيل تصبح «<span className="break-words">{name}</span>» متاحة لعملائك بلا حد تجريبي، وتُحتسب عملياتها في الإحصاءات والإيرادات.
      </p>
      {testTx > 0 ? (
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-canvas p-3 text-sm">
          <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-navy" data-testid="wipe-test" />
          <span>
            <b className="block text-navy">احذف العمليات التجريبية ({arCount(testTx, OPS)})</b>
            <span className="text-xs text-mut">تُحذف الأختام والنقاط التي أضفتها أثناء التجربة، وتعود أرصدة البطاقات التجريبية إلى الصفر. تبقى البطاقات نفسها على الجوالات.</span>
          </span>
        </label>
      ) : (
        <p className="mt-3 text-sm text-mut">لا توجد عمليات تجريبية على هذه البطاقة.</p>
      )}
      {error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className="btn btn-gh min-h-11">إلغاء</button>
        <button type="button" disabled={busy} onClick={() => onConfirm(testTx > 0 && wipe)} className="btn btn-am min-h-11" data-autofocus data-testid="confirm-activate">
          {busy ? "جاري التفعيل…" : "تفعيل البطاقة"}
        </button>
      </div>
    </Dialog>
  );
}

type StatusResult = { ok: true; status: string } | { ok: false; error: string; incomplete?: boolean };

/** POST /api/cards/{id}/status; returns a friendly Arabic error on failure. */
export async function postStatus(id: string, status: "active" | "paused", wipeTest?: boolean): Promise<StatusResult> {
  const r = await fetch(`/api/cards/${id}/status`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, ...(wipeTest !== undefined ? { wipeTest } : {}) }) }).catch(() => null);
  if (!r) return { ok: false, error: "تعذّر الاتصال بالخادم، حاول مرة أخرى." };
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, error: j.error || "تعذّر تغيير حالة البطاقة", incomplete: !!j.incomplete };
  return { ok: true, status: j.status };
}

/** Number of test transactions on a card (for the activation dialog); null when the read failed (the caller decides). */
export async function fetchTestTx(id: string): Promise<number | null> {
  const r = await fetch(`/api/cards/${id}/status`).catch(() => null);
  if (!r || !r.ok) return null;
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== "object") return null;
  return Number((j as { testTx?: unknown }).testTx) || 0;
}

/* ------------------------------------------------------------------ card tile actions */

export function CardActions({
  id,
  slug,
  name,
  status,
  customers,
  testTx,
  incomplete = [],
  autoActivate = false,
}: {
  id: string;
  slug: string;
  name: string;
  status: string;
  customers: number;
  testTx: number;
  incomplete?: string[];
  /** /dashboard/cards?activate={id} (e.g. from a "test-card limit reached" message): open the activation dialog. */
  autoActivate?: boolean;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string; edit?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"activate" | "delete" | "preview" | null>(null);
  const [dlgErr, setDlgErr] = useState("");
  // the test-operation count the dialog shows: read when «تفعيل» is tapped or the deep link opens the dialog, not at
  // render (the list can be older than the scanner; QA 2026-12-20 SIL-06); the render-time prop is the fallback
  const [testCount, setTestCount] = useState(testTx);
  const [copied, setCopied] = useState(false);
  const auto = useRef(false);
  useEffect(() => {
    if (!autoActivate || auto.current || status === "active") return;
    const raf = requestAnimationFrame(() => {
      auto.current = true; // set here, not before: a StrictMode remount cancels the first frame
      document.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ block: "center" });
      if (incomplete.length) setMsg({ tone: "bad", text: `لا يمكن التفعيل قبل إكمال الإعداد: ${incomplete.slice(0, 2).join("، ")}`, edit: true });
      else
        // always confirm a deep-linked activation, with the wipe option from a count read now (not the render's)
        void fetchTestTx(id).then((n) => {
          setTestCount(n ?? testTx);
          setDlgErr("");
          setDialog("activate");
        });
    });
    return () => cancelAnimationFrame(raf);
  }, [autoActivate, id, status, incomplete, testTx]);
  const origin = () => publicOrigin(); // event handlers / client-only dialogs only; NEXT_PUBLIC_APP_URL first, never "localhost" on a phone
  const short = `/c/${slug}`;
  const active = status === "active";

  async function activate(wipeTest?: boolean) {
    if (incomplete.length) {
      setDialog(null);
      setMsg({ tone: "bad", text: `لا يمكن التفعيل قبل إكمال الإعداد: ${incomplete.slice(0, 2).join("، ")}${incomplete.length > 2 ? "…" : ""}`, edit: true });
      return;
    }
    // the wipe is offered only on the first activation (a paused card resumes without it); the count is read now
    if (wipeTest === undefined && status === "inactive") {
      setBusy(true);
      const fresh = (await fetchTestTx(id)) ?? testTx; // a failed read falls back to the count the page rendered with
      setBusy(false);
      setTestCount(fresh);
      if (fresh > 0) {
        setDlgErr("");
        setDialog("activate");
        return;
      }
    }
    setBusy(true);
    const r = await postStatus(id, "active", wipeTest);
    setBusy(false);
    if (!r.ok) {
      if (dialog === "activate") setDlgErr(r.error);
      else setMsg({ tone: "bad", text: r.error, edit: r.incomplete });
      return;
    }
    setDialog(null);
    setMsg({ tone: "ok", text: wipeTest ? "تم تفعيل البطاقة وحذف العمليات التجريبية." : "تم تفعيل البطاقة." });
    router.refresh();
  }

  async function pause() {
    setBusy(true);
    const r = await postStatus(id, "paused");
    setBusy(false);
    setMsg(r.ok ? { tone: "ok", text: "تم إيقاف البطاقة مؤقتًا. لن يُقبل مسحها حتى تعيد تفعيلها." } : { tone: "bad", text: r.error });
    router.refresh();
  }

  async function duplicate() {
    setBusy(true);
    const r = await fetch(`/api/cards/${id}/duplicate`, { method: "POST" }).catch(() => null);
    setBusy(false);
    setMsg(r?.ok ? { tone: "ok", text: "أُنشئت نسخة تجريبية من البطاقة." } : { tone: "bad", text: "تعذّر نسخ البطاقة، حاول مرة أخرى." });
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    const r = await fetch(`/api/cards/${id}?confirm=${customers}`, { method: "DELETE" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setDlgErr(j.error || "تعذّر حذف البطاقة، حاول مرة أخرى.");
    setDialog(null);
    router.refresh();
  }

  const btn = "btn min-h-11 md:min-h-9 w-full px-2";
  return (
    <div className="mt-3">
      <div className="flex items-center gap-1.5 rounded-lg border border-line bg-canvas ps-3">
        <Icon name="link" size={14} className="shrink-0 text-mut" />
        <code dir="ltr" className="en min-w-0 flex-1 truncate text-start text-[13px] text-ink" title={short}>/c/{slug}</code>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(origin() + short).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
          className="flex min-h-11 shrink-0 items-center gap-1 rounded-e-lg px-3 text-xs font-semibold text-navy hover:bg-white md:min-h-9"
          aria-label="نسخ رابط الإصدار"
        >
          <Icon name={copied ? "check" : "copy"} size={14} /> {copied ? "تم النسخ" : "نسخ الرابط"}
        </button>
      </div>
      <span className="sr-only" aria-live="polite">{copied ? "تم نسخ الرابط" : ""}</span>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link href={`/dashboard/cards/${id}/edit`} className={btn}>
          <Icon name="edit" size={14} /> تعديل
        </Link>
        {active ? (
          <button type="button" disabled={busy} onClick={pause} className={`${btn} btn-gh`}>
            <Icon name="clock" size={14} /> إيقاف
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => activate()} className={`${btn} btn-am`} data-testid="list-activate">
            <Icon name="check" size={14} /> {busy ? "جاري التفعيل…" : status === "paused" ? "إعادة التفعيل" : "تفعيل"}
          </button>
        )}
      </div>
      <div className="mt-2 grid grid-cols-[1.45fr_1fr_1fr] gap-2">
        <button type="button" onClick={() => setDialog("preview")} className={`${btn} btn-white`}>
          <Icon name="qr" size={14} /> معاينة/QR
        </button>
        <button type="button" disabled={busy} onClick={duplicate} className={`${btn} btn-white`}>
          <Icon name="copy" size={14} /> نسخ
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setDlgErr("");
            setDialog("delete");
          }}
          className={`${btn} btn-danger`}
          data-testid="list-delete"
        >
          <Icon name="trash" size={14} /> حذف
        </button>
      </div>
      {msg && (
        <p className={`mt-2 rounded-lg px-3 py-2 text-xs ${msg.tone === "ok" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`} role={msg.tone === "bad" ? "alert" : "status"}>
          {msg.text}
          {msg.edit && (
            <>
              {" "}
              <Link href={`/dashboard/cards/${id}/edit`} className="font-semibold underline">إكمال الإعداد</Link>
            </>
          )}
        </p>
      )}

      {dialog === "activate" && <ActivateDialog name={name} testTx={status === "inactive" ? testCount : 0} busy={busy} error={dlgErr} onConfirm={(w) => activate(w)} onClose={() => setDialog(null)} />}
      {dialog === "delete" && (
        <DeleteDialog name={name} status={status} customers={customers} busy={busy} error={dlgErr} onPause={async () => { setDialog(null); await pause(); }} onConfirm={remove} onClose={() => setDialog(null)} />
      )}
      {dialog === "preview" && (
        <PreviewModal cardId={id} slug={slug} origin={origin()} status={status} busy={busy} msg={msg?.tone === "bad" ? msg.text : ""} onActivate={() => { setDialog(null); activate(); }} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function DeleteDialog({
  name,
  status,
  customers,
  busy,
  error,
  onPause,
  onConfirm,
  onClose,
}: {
  name: string;
  status: string;
  customers: number;
  busy: boolean;
  error: string;
  onPause: () => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [ack, setAck] = useState(false);
  // An active card with customers is never deleted from here: pausing keeps every pass and its history.
  if (customers > 0 && status === "active")
    return (
      <Dialog title="لا يمكن حذف بطاقة مفعّلة لديها عملاء" onClose={onClose} danger>
        <p className="text-sm text-ink">
          «<span className="break-words">{name}</span>» مفعّلة، وعدد العملاء الذين يحملون بطاقاتها: <b className="en">{customers}</b>. حذفها يُلغي بطاقاتهم وسجل أختامهم ومكافآتهم نهائيًا.
        </p>
        <p className="mt-2 text-sm text-mut">بدلا من ذلك أوقفها مؤقتًا: تبقى بطاقات العملاء وسجلّها، ولا يُقبل مسحها حتى تعيد تفعيلها. يمكنك حذفها بعد الإيقاف إن أردت.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-gh min-h-11">إلغاء</button>
          <button type="button" disabled={busy} onClick={onPause} className="btn min-h-11" data-autofocus data-testid="delete-pause-instead">إيقاف البطاقة</button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="حذف البطاقة" onClose={onClose} danger>
      {customers > 0 ? (
        <>
          <p className="text-sm text-ink">
            سيُحذف «<span className="break-words">{name}</span>» نهائيًا مع بطاقات <b>{arCount(customers, CUSTOMERS)}</b> صدرت منه:
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-mut">
            <li>تتوقف بطاقاتهم عن العمل: لا تُقبل في الماسح ولا تفتح صفحة البطاقة، ولن تصلهم إشعارات منها.</li>
            <li>يُحذف سجل أختامهم ونقاطهم ومكافآتهم في هذه البطاقة.</li>
            <li>يبقى العملاء أنفسهم في قائمة العملاء مع بطاقاتهم الأخرى.</li>
          </ul>
          <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-navy" data-testid="delete-ack" />
            <span>فهمت أن حذف بطاقات {arCount(customers, CUSTOMERS)} لا يمكن التراجع عنه.</span>
          </label>
        </>
      ) : (
        <p className="text-sm text-ink">
          سيُحذف «<span className="break-words">{name}</span>» نهائيًا. لم يصدر منه أي بطاقة لعميل بعد، لذلك لن يتأثر أحد.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{error}</p>}
      {customers > 0 && !ack && <p className="mt-3 text-xs text-mut">حدّد مربع التأكيد أعلاه لتفعيل زر الحذف.</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className="btn btn-gh min-h-11" data-autofocus>إلغاء</button>
        <button type="button" disabled={busy || (customers > 0 && !ack)} onClick={onConfirm} className="btn min-h-11 bg-bad text-white" data-testid="delete-confirm">
          {busy ? "جاري الحذف…" : "حذف نهائيًا"}
        </button>
      </div>
    </Dialog>
  );
}
