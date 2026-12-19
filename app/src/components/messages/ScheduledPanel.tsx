import { listScheduled, schedulerStatus, type ScheduledItem } from "@/lib/scheduler";
import { relTime, fmtDateTime } from "./time";
import { FastForwardButton } from "./FastForward";
import { DEV_TOOLS } from "@/components/ui/devTools";
import { SKIPPED_PREFIX } from "@/lib/sendGuard";

const STATUS: Record<string, [string, string]> = {
  pending: ["بانتظار موعدها", "bd-am"],
  scheduled: ["مجدول", "bd-am"],
  waiting: ["في الانتظار", "bd-am"],
  running: ["قيد التنفيذ", "bd-bl"],
  sending: ["قيد الإرسال", "bd-bl"],
  done: ["تم", "bd-ok"],
  sent: ["أُرسل", "bd-ok"],
  failed: ["فشل", "bd-red"],
  cancelled: ["أُلغي", "bd-gr"],
  skipped: ["لم تُرسل", "bd-gr"], // round 34: consent withdrawn, card removed / test, or paused for more than 48 h
};
const OPEN = ["pending", "scheduled", "waiting"];

function target(i: ScheduledItem) {
  return i.type === "run" ? { runId: i.id } : i.type === "job" ? { jobId: i.id } : { pushId: i.id };
}

/** «المهام المجدولة»: pending / waiting jobs, automation runs and scheduled pushes + recent done / failed ones. */
export async function ScheduledPanel({ merchantId, take = 12 }: { merchantId: string; take?: number }) {
  const items = (await listScheduled(merchantId)).slice(0, take);
  const st = schedulerStatus();
  const now = new Date();
  const open = items.filter((i) => OPEN.includes(i.status)).length;
  return (
    <section className="box mt-3.5" data-testid="scheduled-panel">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="h2">المهام المجدولة</h2>
          <p className="sub mt-0.5">
            {!DEV_TOOLS
              ? "تُرسل الإشعارات المجدولة تلقائيًا في موعدها."
              : st.disabled
              ? "المجدول متوقف (SCHEDULER_DISABLED=1) — شغّل الدورة يدويًا."
              : st.running
                ? `المجدول يعمل في الخلفية كل ${Math.round((st.intervalMs ?? 60000) / 1000)} ثانية${st.lastTick ? ` · آخر دورة ${relTime(st.lastTick.at, now)}` : ""}، وتُقيَّم القواعد التلقائية كل 15 دقيقة.`
                : "المجدول لم يبدأ بعد في هذه الجلسة — يبدأ تلقائيًا مع الخادم."}
          </p>
        </div>
        {DEV_TOOLS && (
        <span className="flex flex-wrap items-start gap-2">
          {open > 0 && <FastForwardButton target={{ all: true }} label="تقديم كل المواعيد ⏩" />}
          <FastForwardButton label="تشغيل دورة الآن" />
        </span>
        )}
      </div>
      {items.length === 0 ? (
        <div className="py-8 text-center text-sm text-mut">لا توجد مهام مجدولة حاليًا. الإشعارات المجدولة وإشعارات العروض تظهر هنا.</div>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((i) => {
            const [label, tone] = STATUS[i.status] ?? [i.status, "bd-gr"];
            const isOpen = OPEN.includes(i.status);
            const when = isOpen ? i.dueAt : i.doneAt ?? i.dueAt;
            return (
              <li key={`${i.type}:${i.id}`} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3" data-status={i.status}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`bd ${tone}`}>{label}</span>
                    <b className="text-ink">{i.label}</b>
                    {i.detail && <span className="truncate text-xs text-mut">{i.detail}</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-mut">
                    {when ? (
                      <time dateTime={when} title={fmtDateTime(when)}>
                        {isOpen ? "الموعد: " : "نُفّذ: "}
                        {relTime(when, now)}
                      </time>
                    ) : (
                      "بدون موعد"
                    )}
                    {i.attempts > 1 && <span> · المحاولات {i.attempts}</span>}
                    {/* a waiting or skipped job's reason is information, not a failure: only a failed job's error is red (rule 16);
                        the badge already says «لم تُرسل», so a skipped job shows only its reason */}
                    {i.error && <span className={i.status === "failed" ? "text-bad" : ""}> · {i.status === "skipped" ? i.error.replace(SKIPPED_PREFIX, "") : i.error}</span>}
                  </div>
                </div>
                {isOpen && DEV_TOOLS && <FastForwardButton target={target(i)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
