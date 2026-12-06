"use client";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { runRulesNow } from "@/app/dashboard/messages/actions";

export type Res = { ok: boolean; msg: string } | null;

export function Notice({ res, onClose }: { res: Res; onClose?: () => void }) {
  if (!res) return null;
  return (
    <div role={res.ok ? "status" : "alert"} className={`mt-2.5 flex items-start justify-between gap-2 rounded-lg px-3 py-2 text-sm ${res.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
      <span>{res.msg}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="إغلاق الرسالة" className="-my-2 -me-2 grid h-9 w-9 shrink-0 place-items-center rounded-md opacity-70 hover:opacity-100 max-md:h-11 max-md:w-11">
          <Icon name="x" size={14} />
        </button>
      )}
    </div>
  );
}

/** Evaluates all enabled rules now (the background scheduler also does it every 15 min) and runs one scheduler tick. */
export function RunNowButton() {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Res>(null);
  return (
    <div className="box mt-3.5 border-dashed">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <b className="text-sm text-navy">تقييم القواعد على بياناتك الآن</b>
          <p className="sub mt-0.5">المجدول يقيّم القواعد المفعّلة تلقائيًا كل 15 دقيقة. هذا الزر يقيّمها فورًا ويرسل المستحق (مرة واحدة لكل قاعدة وبطاقة ويوم) إلى الأجهزة المفعّلة للإشعارات.</p>
        </div>
        <button type="button" className="btn btn-am" disabled={pending} onClick={() => start(async () => setRes(await runRulesNow()))}>
          <Icon name="play" size={14} /> {pending ? "جاري التقييم…" : "تقييم القواعد الآن"}
        </button>
      </div>
      <Notice res={res} onClose={() => setRes(null)} />
    </div>
  );
}
