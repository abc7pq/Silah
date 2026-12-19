"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { pl } from "./time";

export type FFTarget = { runId?: string; jobId?: string; pushId?: string; automationId?: string; all?: boolean };

/** Calls POST /api/scheduler/tick (optionally fast-forwarding a target first), then refreshes the page. */
export async function schedulerTick(fastForward?: FFTarget, evalRules = false) {
  const r = await fetch("/api/scheduler/tick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fastForward, evalRules }) });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; advanced?: number; error?: string; result?: { error?: string; jobs: { done: number; failed: number; retried: number; skipped: number }; runsResumed: number; scheduledPushes: number; ruleJobs: number } };
  if (!r.ok || !j.result) throw new Error(j.error || "تعذّر تشغيل المجدول");
  if (j.result.error) throw new Error(j.result.error);
  return j;
}

export function tickSummary(j: Awaited<ReturnType<typeof schedulerTick>>) {
  const x = j.result!;
  const parts = [
    x.jobs.done ? `نُفّذت ${pl(x.jobs.done, "مهمة واحدة", "مهمتان", "مهام", "مهمة")}` : "",
    x.runsResumed ? `استُؤنفت ${pl(x.runsResumed, "أتمتة واحدة", "أتمتتان", "أتمتات", "أتمتة")} متوقفة` : "",
    x.scheduledPushes ? `أُرسل ${pl(x.scheduledPushes, "إشعار مجدول واحد", "إشعاران مجدولان", "إشعارات مجدولة", "إشعارًا مجدولا")}` : "",
    x.ruleJobs ? `جُدولت ${pl(x.ruleJobs, "رسالة واحدة", "رسالتان", "رسائل", "رسالة")} من القواعد` : "",
    x.jobs.failed + x.jobs.retried ? `تعذّر تنفيذ ${pl(x.jobs.failed + x.jobs.retried, "مهمة واحدة", "مهمتين", "مهام", "مهمة")}` : "",
    x.jobs.skipped ? `لم تُرسل ${pl(x.jobs.skipped, "مهمة واحدة", "مهمتان", "مهام", "مهمة")} (راجع السبب في المهام المجدولة)` : "",
  ].filter(Boolean);
  return parts.length ? parts.join("، ") : "لا توجد مهام مستحقة الآن";
}

export function FastForwardButton({ target, label = "تقديم الوقت ⏩", small = true, onDone }: { target?: FFTarget; label?: string; small?: boolean; onDone?: (msg: string, ok: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={busy}
        data-testid={target ? "fast-forward" : "scheduler-tick"}
        title={target ? "يجعل الموعد الآن ويشغّل دورة المجدول فورًا" : "يشغّل دورة المجدول الآن"}
        className={`btn ${small ? "btn-white px-2.5 py-1 text-xs" : "btn-am"}`}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const j = await schedulerTick(target);
            const text = tickSummary(j);
            setMsg({ ok: true, text });
            onDone?.(text, true);
            router.refresh();
          } catch (e) {
            const text = e instanceof Error ? e.message : "تعذّر تشغيل المجدول";
            setMsg({ ok: false, text });
            onDone?.(text, false);
          } finally {
            setBusy(false);
          }
        }}
      >
        {!target && <Icon name="play" size={13} />}
        {busy ? "لحظة…" : label}
      </button>
      {msg && !onDone && <span role="status" className={`text-[11px] ${msg.ok ? "text-ok" : "text-bad"}`}>{msg.text}</span>}
    </span>
  );
}
