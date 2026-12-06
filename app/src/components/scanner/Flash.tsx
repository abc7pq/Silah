"use client";
// Busy-counter feedback: the big green «تمت إضافة ختم — سارة · 7 من 10» confirmation (continuous scan) and the
// problem sheet for codes that are not a card of this business (what happened + what to do next).

import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import type { ScanCard } from "@/lib/scanner";
import { SIcon } from "./icons";
import { useDialog } from "./useDialog";

export type FlashInfo = {
  tone: "ok" | "pending";
  title: string;
  sub: string;
  extra?: string;
  test?: boolean;
};

const STAMP_ADDED = (n: number) => (n === 1 ? "تمت إضافة ختم" : n === 2 ? "تمت إضافة ختمين" : n <= 10 ? `تمت إضافة ${n} أختام` : `تمت إضافة ${n} ختمًا`);

/** «تمت إضافة ختم» + «سارة · 7 من 10» (stamp cards) or the generic result line for other card types. */
export function flashFor(r: { card: ScanCard; kind?: string; amount?: number; message: string; earnedReward: boolean; test?: boolean; duplicate?: boolean }): FlashInfo {
  const c = r.card;
  const count = c.grid ? `${c.grid.filled} من ${c.grid.total}` : `${c.headline.label}: ${c.headline.value}`;
  const title = r.duplicate
    ? "تمت هذه العملية مسبقًا"
    : r.kind === "stamp" && c.type === "stamp"
      ? STAMP_ADDED(Math.max(1, Math.round(r.amount ?? 1)))
      : r.kind === "redeem"
        ? "تم صرف المكافأة"
        : r.message.split(" — ")[0] || "تمت العملية";
  return {
    tone: "ok",
    title,
    sub: `${c.customer} · ${count}`,
    extra: r.earnedReward ? "اكتملت البطاقة — مكافأة جديدة متاحة للعميل" : undefined,
    test: r.test,
  };
}

/** Full-screen confirmation, auto-closes after `ms` (tap anywhere to continue sooner). */
export function SuccessFlash({ info, ms = 1500, onDone }: { info: FlashInfo; ms?: number; onDone: () => void }) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const t = setTimeout(() => done.current(), ms);
    return () => clearTimeout(t);
  }, [ms, info]);
  const ok = info.tone === "ok";
  return (
    <button
      type="button"
      onClick={() => done.current()}
      className={`fixed inset-0 z-[60] flex w-full flex-col items-center justify-center px-6 text-center text-white ${ok ? "bg-ok" : "bg-navy"}`}
      data-testid="flash"
      data-tone={info.tone}
      aria-label={`${info.title} — ${info.sub}. اضغط للمتابعة`}
    >
      <span role="status" aria-live="assertive" className="flex flex-col items-center">
        <span className="grid h-28 w-28 place-items-center rounded-full bg-white/20" aria-hidden>
          {ok ? <Icon name="check" size={64} /> : <SIcon name="timer" size={60} className="text-amber" />}
        </span>
        <span className="mt-6 text-[34px] font-bold leading-tight" data-testid="flash-title">
          {info.title}
        </span>
        <span className="mt-3 max-w-full break-words text-2xl font-semibold opacity-95 [overflow-wrap:anywhere]" data-testid="flash-sub">
          {info.sub}
        </span>
        {info.extra && <span className="mt-4 rounded-full bg-white/20 px-4 py-1.5 text-base font-semibold">{info.extra}</span>}
        {info.test && <span className="mt-3 rounded-full bg-white/20 px-4 py-1 text-sm">عملية تجريبية — لا تُحتسب في الإحصاءات</span>}
      </span>
      <span className="absolute inset-x-0 bottom-[max(2rem,env(safe-area-inset-bottom))] text-sm opacity-80">العودة إلى المسح تلقائيًا…</span>
    </button>
  );
}

export type Problem = { title: string; hint: string; reason?: string };

/** What went wrong with the scanned code + the next step: scan again (primary) or search by phone. */
export function ProblemSheet({ p, onRescan, onSearch, onClose }: { p: Problem; onRescan: () => void; onSearch: () => void; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        data-scanner-dialog
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sc-problem-title"
        aria-describedby="sc-problem-hint"
        className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="problem"
        data-reason={p.reason ?? ""}
      >
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-bad-soft text-bad" aria-hidden>
          <SIcon name="alert" size={32} />
        </span>
        <h2 id="sc-problem-title" className="mt-3 text-xl font-bold text-navy">
          {p.title}
        </h2>
        <p id="sc-problem-hint" className="mt-1.5 text-[15px] leading-relaxed text-ink">
          {p.hint}
        </p>
        <button data-autofocus onClick={onRescan} className="btn btn-am mt-5 min-h-14 w-full text-lg font-bold">
          <Icon name="cam" size={20} /> امسح مجددًا
        </button>
        <button onClick={onSearch} className="btn btn-white mt-2.5 min-h-14 w-full text-[15px]">
          <Icon name="search" size={18} /> البحث عن عميل
        </button>
      </div>
    </div>
  );
}
