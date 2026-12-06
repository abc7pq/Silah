"use client";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { AIcon } from "./icons";
import { minPlanFor } from "@/config/plans";
import { formatPhone } from "@/lib/phone";

/** Automations run only on the plan that includes «custom_push» (the scheduler skips them on lower plans). */
export const AUTOMATION_PLAN = minPlanFor("custom_push").name;
export const AUTOMATION_LOCK = `الأتمتة متاحة في باقة ${AUTOMATION_PLAN}. الأتمتة الحالية متوقفة ولا تُرسل شيئًا حتى الترقية، ويمكنك الاطلاع عليها أو حذفها.`;

export type CustomerOpt = { id: string; name: string; phone: string; email: string };
export type RunStepView = { nodeId: string; type: string; title: string; status: "ok" | "skip" | "fail" | "info"; message: string; at: string; branch?: string };
export type RunView = { id: string; status: string; createdAt: string; customerId: string | null; customerName?: string; steps: RunStepView[]; sent?: number; resumeAt?: string | null; updatedAt?: string; paths?: number };

/** Icon-only controls: at least 44×44 px on phones / touch screens. */
export const TAP = "max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11";

const FOCUSABLE = `a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])`;
/** Open dialogs / panels / menus, innermost last: only the top one reacts to Escape and Tab. */
const layers: symbol[] = [];

/**
 * Dialog behaviour for modals, side panels and menus: moves focus inside on open (initial = selector or the container),
 * keeps Tab / Shift+Tab inside (trap), closes on Escape (top-most layer only) and gives focus back to the element that
 * opened it when it closes.
 */
export function useDialog<T extends HTMLElement>(onClose: () => void, opts: { initial?: string; trap?: boolean } = {}) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  // captured while rendering — before a child with autoFocus takes the focus
  const openerRef = useRef<HTMLElement | null>(typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null));
  const { initial, trap = true } = opts;
  useEffect(() => {
    const me = Symbol("layer");
    layers.push(me);
    // the element that opened us: focused now (outside), else the one focused while rendering (a child took focus)
    const now = document.activeElement as HTMLElement | null;
    const opener = now && now !== document.body && !ref.current?.contains(now) ? now : openerRef.current;
    const el = ref.current;
    // a child with autoFocus may already hold focus
    if (!el?.contains(document.activeElement)) ((initial && el?.querySelector<HTMLElement>(initial)) || el)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (layers[layers.length - 1] !== me || !el) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      } else if (e.key === "Tab" && trap) {
        const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
        if (!items.length) { e.preventDefault(); el.focus(); return; }
        const a = items[0], b = items[items.length - 1];
        const inside = el.contains(document.activeElement);
        if (e.shiftKey && (document.activeElement === a || document.activeElement === el || !inside)) { e.preventDefault(); b.focus(); }
        else if (!e.shiftKey && (document.activeElement === b || !inside)) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const i = layers.indexOf(me);
      if (i >= 0) layers.splice(i, 1);
      // give focus back unless the user already moved it somewhere else on purpose
      const lost = !document.activeElement || document.activeElement === document.body || el?.contains(document.activeElement);
      if (lost && opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [initial, trap]);
  return ref;
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useDialog<HTMLDivElement>(onClose, { initial: "[data-autofocus]" });
  const hid = useId();
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-navy/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={hid} className={`max-h-[90vh] w-full overflow-auto rounded-2xl bg-white p-5 shadow-2xl outline-none ${wide ? "max-w-2xl" : "max-w-md"}`}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={hid} className="h2 text-base">{title}</h2>
          <button onClick={onClose} className={`grid h-8 w-8 place-items-center rounded-lg text-mut hover:bg-canvas ${TAP}`} aria-label="إغلاق"><Icon name="x" size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3200);
    return () => clearTimeout(t);
  }, [msg]);
  const node = msg ? (
    <div role="status" className={`fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xl ${msg.tone === "ok" ? "bg-navy" : "bg-bad"}`}>{msg.text}</div>
  ) : null;
  return { toast: (text: string, tone: "ok" | "bad" = "ok") => setMsg({ text, tone }), toastNode: node };
}

export function relTime(iso: string | Date) {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "—";
  if (diff < -30e3) return untilTime(iso);
  const s = Math.max(0, Math.round(diff / 1000));
  if (s < 45) return "الآن";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "منذ دقيقة" : m === 2 ? "منذ دقيقتين" : m <= 10 ? `منذ ${m} دقائق` : `منذ ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "منذ ساعة" : h === 2 ? "منذ ساعتين" : h <= 10 ? `منذ ${h} ساعات` : `منذ ${h} ساعة`;
  const d = Math.round(h / 24);
  if (d < 30) return d === 1 ? "منذ يوم" : d === 2 ? "منذ يومين" : d <= 10 ? `منذ ${d} أيام` : `منذ ${d} يومًا`;
  return new Date(iso).toLocaleDateString("ar-SA-u-nu-latn-ca-gregory");
}

/** Future time: "خلال لحظات" / "بعد 5 دقائق" / "بعد يومين". */
export function untilTime(iso: string | Date) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (!Number.isFinite(s)) return "—";
  if (s < 45) return "خلال لحظات";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "بعد دقيقة" : m === 2 ? "بعد دقيقتين" : m <= 10 ? `بعد ${m} دقائق` : `بعد ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "بعد ساعة" : h === 2 ? "بعد ساعتين" : h <= 10 ? `بعد ${h} ساعات` : `بعد ${h} ساعة`;
  const d = Math.round(h / 24);
  return d === 1 ? "بعد يوم" : d === 2 ? "بعد يومين" : d <= 10 ? `بعد ${d} أيام` : `بعد ${d} يومًا`;
}

const STEP_TONE: Record<string, string> = { ok: "bg-ok", skip: "bg-slate-400", fail: "bg-bad", info: "bg-info" };
const STEP_LABEL: Record<string, string> = { ok: "تم", skip: "تجاوز", fail: "فشل", info: "معلومة" };

export function RunSteps({ steps }: { steps: RunStepView[] }) {
  if (!steps.length) return <p className="py-3 text-center text-xs text-mut">لا توجد خطوات مسجلة لهذا التشغيل</p>;
  return (
    <ol className="relative space-y-2 border-s border-line ps-4">
      {steps.map((s, i) => (
        <li key={i} className="relative">
          <span className={`absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${STEP_TONE[s.status] ?? "bg-slate-400"}`} />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-semibold text-navy">
            {s.branch && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-bold text-violet-800" title="مسار متواز">المسار {s.branch}</span>}
            {s.title}
            <span className={`bd ${s.status === "ok" ? "bd-ok" : s.status === "fail" ? "bd-red" : "bd-gr"}`}>{STEP_LABEL[s.status] ?? s.status}</span>
          </div>
          <p className="mt-0.5 whitespace-pre-line break-words text-xs text-mut">{s.message}</p>
        </li>
      ))}
    </ol>
  );
}

/** Pick a customer and start a test run. */
export function RunDialog({ automationId, customers, onClose, onDone, beforeRun }: { automationId: string; customers: CustomerOpt[]; onClose: () => void; onDone?: (r: RunView) => void; beforeRun?: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(customers.find((c) => c.email)?.id ?? customers[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<RunView | null>(null);
  const [realWaits, setRealWaits] = useState(false);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (s ? customers.filter((c) => `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(s)) : customers).slice(0, 60);
  }, [q, customers]);
  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      if (beforeRun) await beforeRun();
      const r = await fetch(`/api/automations/${automationId}/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customerId: sel || undefined, realWaits }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "تعذّر التشغيل");
      const view: RunView = { id: j.id, status: j.status, createdAt: j.createdAt, resumeAt: j.resumeAt, customerId: j.customerId, steps: j.steps, sent: j.sent, customerName: customers.find((c) => c.id === j.customerId)?.name };
      setRes(view);
      onDone?.(view);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "تعذّر التشغيل");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="تشغيل تجريبي" onClose={onClose} wide={!!res}>
      {!res ? (
        <>
          <p className="mb-3 text-xs leading-relaxed text-mut">
            يُنفَّذ المسار فورًا لعميل واحد: تُتخطى فترات الانتظار، وتُقيَّم الشروط على بياناته الحقيقية. الإشعارات تصل فعليًا إن كان العميل قد فعّلها، ورسائل البريد و SMS تُسجَّل في سجل الإرسال فقط. خطوات إضافة الرصيد والصرف أو الخصم وتغيير الانتهاء تُطبَّق فعلا على بطاقته.
          </p>
          {customers.length === 0 ? (
            <p className="rounded-lg bg-amber-soft p-3 text-xs text-amber-800">لا يوجد عملاء بعد. أضف عميلا أولا لتجربة الأتمتة عليه.</p>
          ) : (
            <>
              <label className="lb mt-0">العميل</label>
              <input className="inp mb-2" placeholder="ابحث بالاسم أو الجوال أو البريد" value={q} onChange={(e) => setQ(e.target.value)} />
              <select className="inp" value={sel} onChange={(e) => setSel(e.target.value)} aria-label="العميل" size={Math.min(6, Math.max(2, list.length))}>
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — <bdi dir="ltr">{formatPhone(c.phone)}</bdi>{c.email ? ` — ${c.email}` : " — بدون بريد"}
                  </option>
                ))}
              </select>
              {list.length === 0 && <p className="mt-1 text-xs text-mut">لا توجد نتائج مطابقة</p>}
            </>
          )}
          <label className="mt-3 flex items-start gap-2 text-xs text-ink">
            <input type="checkbox" className="mt-0.5" checked={realWaits} onChange={(e) => setRealWaits(e.target.checked)} data-testid="real-waits" />
            <span>انتظار فعلي: يتوقف التشغيل عند كل خطوة «انتظار» ويستأنفه المجدول في موعده (يمكنك تقديم الوقت من «السجل»).</span>
          </label>
          {err && <p className="mt-2 text-xs text-bad">{err}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn max-md:min-h-11 pointer-coarse:min-h-11 btn-white" onClick={onClose}>إلغاء</button>
            <button className="btn max-md:min-h-11 pointer-coarse:min-h-11" onClick={run} disabled={busy || !sel} title={!sel ? "اختر عميلا أولا" : undefined}>
              <AIcon name="bolt" size={15} />
              {busy ? "جاري التشغيل…" : "تشغيل الآن"}
            </button>
          </div>
          {!sel && customers.length > 0 && <p className="mt-2 text-end text-xs text-mut">اختر عميلا لتفعيل زر التشغيل</p>}
        </>
      ) : (
        <>
          <div className={`mb-3 rounded-lg p-3 text-sm ${res.status === "failed" ? "bg-bad-soft text-bad" : res.status === "waiting" ? "bg-amber-soft text-amber-800" : "bg-ok-soft text-ok"}`}>
            {res.status === "failed" ? "انتهى التشغيل مع أخطاء" : res.status === "waiting" ? `التشغيل في الانتظار — يُستأنف ${res.resumeAt ? untilTime(res.resumeAt) : "لاحقًا"}` : "اكتمل التشغيل التجريبي"} — الرسائل المرسلة حتى الآن: {res.sent ?? 0}
          </div>
          <RunSteps steps={res.steps} />
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn max-md:min-h-11 pointer-coarse:min-h-11 btn-white" onClick={() => setRes(null)}>تشغيل آخر</button>
            <button className="btn max-md:min-h-11 pointer-coarse:min-h-11" onClick={onClose}>تم</button>
          </div>
        </>
      )}
    </Modal>
  );
}
