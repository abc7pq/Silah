"use client";
// «آخر العمليات» on the scanner home: this device's last 10 operations (+ adds still waiting for the network), with
// «تراجع» for 2 minutes after each one. Undo is a reverse operation on the server (history is never deleted).

import { useEffect, useState } from "react";
import { arCount } from "@/components/dashboard/plural";
import type { Queued } from "./queue";
import { relTime } from "./prefs";
import { SIcon } from "./icons";
import { useDialog } from "./useDialog";

export type RecentItem = {
  id: string;
  customer: string;
  cardName: string;
  type: string;
  kind: string;
  label: string;
  at: string;
  test: boolean;
  undone: boolean;
  undoUntil: string | null;
};

const hhmm = (d: string) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? "" : `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`;
};
const left = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function RecentOps({
  items,
  pending,
  rejected,
  skew,
  onUndo,
  onDismiss,
  onRetry,
}: {
  items: RecentItem[];
  pending: Queued[];
  rejected: Queued[];
  /** server clock − device clock (ms), so the 2-minute window follows the server */
  skew: number;
  onUndo: (it: RecentItem) => void;
  onDismiss: (requestId: string) => void;
  onRetry: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const ticking = items.some((i) => i.undoUntil);
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);
  const serverNow = now + skew;

  return (
    <section className="mt-6" aria-labelledby="sc-recent-title" data-testid="recent">
      <div className="flex items-baseline justify-between">
        <h2 id="sc-recent-title" className="text-[15px] font-bold text-navy">آخر العمليات</h2>
        <span className="text-[11px] text-mut">من هذا الجهاز</span>
      </div>

      {pending.length > 0 && (
        <div className="mt-2 rounded-2xl border border-amber/50 bg-amber-soft p-3 text-amber-900" role="status" data-testid="outbox">
          <div className="flex items-center gap-2.5">
            <SIcon name="timer" size={20} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <b className="block text-sm">سيُرسل عند عودة الاتصال</b>
              <span className="block text-xs" data-testid="outbox-count">
                {arCount(pending.length, ["عملية واحدة معلّقة", "عمليتان معلّقتان", "عمليات معلّقة", "عملية معلّقة"])} — لن تتكرر عند الإرسال
              </span>
            </div>
          </div>
          <button onClick={onRetry} className="btn mt-2.5 min-h-12 w-full text-sm" data-testid="outbox-retry">
            أعد المحاولة الآن
          </button>
        </div>
      )}

      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
        {rejected.map((q) => (
          <li key={q.requestId} className="flex items-start gap-3 bg-bad-soft/60 px-3 py-3" data-testid="recent-rejected">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bad-soft text-bad" aria-hidden>
              <SIcon name="alert" size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-sm leading-[1.6] text-ink">{q.customer}</b>
              <span className="block text-xs text-bad">لم تُقبل العملية المعلّقة «{q.label}»: {q.error}</span>
            </div>
            <button onClick={() => onDismiss(q.requestId)} className="min-h-11 shrink-0 rounded-xl px-3 text-xs font-semibold text-navy">
              إخفاء
            </button>
          </li>
        ))}
        {pending.map((q) => (
          <li key={q.requestId} className="flex items-center gap-3 px-3 py-3" data-testid="recent-pending">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-soft text-amber-900" aria-hidden>
              <SIcon name="timer" size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-sm leading-[1.6] text-ink">{q.customer}</b>
              <span className="block truncate text-xs text-mut">
                {q.label} · {q.cardName}
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-900">بانتظار الاتصال</span>
          </li>
        ))}
        {items.map((it) => {
          const remain = it.undoUntil ? new Date(it.undoUntil).getTime() - serverNow : 0;
          const canUndo = !it.undone && remain > 0;
          return (
            <li key={it.id} className="flex items-center gap-3 px-3 py-2.5" data-testid="recent-item" data-undone={it.undone ? "1" : "0"}>
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${it.undone ? "bg-canvas text-mut" : "bg-ok-soft text-ok"}`}
                aria-hidden
              >
                {it.customer.trim().charAt(0) || "؟"}
              </span>
              <div className="min-w-0 flex-1">
                <b className={`block truncate text-sm ${it.undone ? "text-mut line-through" : "text-ink"}`} dir="auto">
                  {it.customer}
                </b>
                <span className="block truncate text-xs text-mut">
                  {it.label} · <span className="en" dir="ltr">{hhmm(it.at)}</span> · {relTime(it.at, serverNow)}
                  {it.test && " · تجريبية"}
                </span>
              </div>
              {it.undone ? (
                <span className="shrink-0 rounded-full bg-canvas px-2.5 py-1 text-[11px] font-semibold text-mut">تم التراجع</span>
              ) : canUndo ? (
                <button
                  onClick={() => onUndo(it)}
                  className="flex min-h-12 shrink-0 flex-col items-center justify-center rounded-xl border border-bad/40 px-3.5 text-bad active:bg-bad-soft"
                  aria-label={`تراجع عن «${it.label}» لـ ${it.customer} — متاح لمدة ${left(remain)}`}
                  data-testid="undo"
                >
                  <span className="text-sm font-bold">تراجع</span>
                  <span className="en text-[10px] opacity-80" dir="ltr" aria-hidden>
                    {left(remain)}
                  </span>
                </button>
              ) : null}
            </li>
          );
        })}
        {!items.length && !pending.length && !rejected.length && (
          <li className="px-4 py-5 text-center text-xs text-mut">لا توجد عمليات من هذا الجهاز بعد. امسح بطاقة عميل لتبدأ.</li>
        )}
      </ul>
    </section>
  );
}

/** Confirm step before undoing: says exactly what is reversed and that history is kept. */
export function UndoDialog({ it, busy, error, onOk, onClose }: { it: RecentItem; busy: boolean; error: string; onOk: () => void; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        data-scanner-dialog
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sc-undo-title"
        aria-describedby="sc-undo-body"
        className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="undo-dialog"
      >
        <h2 id="sc-undo-title" className="text-xl font-bold text-navy">
          التراجع عن العملية؟
        </h2>
        <p id="sc-undo-body" className="mt-2 text-[15px] leading-relaxed text-ink">
          سيُلغى «{it.label}» لـ <b dir="auto">{it.customer}</b> ويعود رصيد البطاقة كما كان قبلها. تبقى العملية في السجل مع عملية عكسية.
        </p>
        {error && (
          <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert" data-testid="undo-error">
            {error}
          </p>
        )}
        <button onClick={onOk} disabled={busy} className="btn mt-5 min-h-14 w-full bg-bad text-lg font-bold" data-testid="undo-confirm">
          {busy ? "جاري التراجع…" : "تأكيد التراجع"}
        </button>
        <button data-autofocus onClick={onClose} className="btn btn-white mt-2.5 min-h-14 w-full text-[15px]">
          إلغاء
        </button>
      </div>
    </div>
  );
}
