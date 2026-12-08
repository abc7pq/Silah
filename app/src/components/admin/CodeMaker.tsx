"use client";

import { useState } from "react";
import { PLANS } from "@/config/plans";
import { createActivationCode } from "@/app/admin/(panel)/actions";

type Res = { code: string; expiresAt: string; summary: string } | { error: string } | null;

/**
 * Make a one-time activation code and show it ONCE (only its hash is stored), with a ready message to paste into
 * WhatsApp. With `merchantId` the code works only on that account.
 */
export function CodeMaker({ merchantId, requestId, plan = "start", months = 12, compact = false }: { merchantId?: string; requestId?: string; plan?: string; months?: number; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res>(null);
  const [copied, setCopied] = useState("");
  const uid = `${merchantId ?? "any"}-${requestId ?? ""}`;

  async function go(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setCopied("");
    try {
      setRes(await createActivationCode({ plan: String(fd.get("plan")), months: Number(fd.get("months")), merchantId, requestId, note: String(fd.get("note") ?? "") }));
    } catch {
      setRes({ error: "تعذّر إنشاء الرمز" });
    }
    setBusy(false);
  }
  const message = res && "code" in res ? `رمز تفعيل اشتراكك في صِلة (${res.summary}):\n${res.code}\n\nأدخله في لوحة التحكم: الإعدادات ← الباقة والاشتراك ← «لديك رمز تفعيل؟». الرمز صالح حتى ${res.expiresAt} ويُستخدم مرة واحدة.` : "";
  const copy = (what: string, text: string) => navigator.clipboard?.writeText(text).then(() => setCopied(what), () => {});

  return (
    <div>
      <form method="post" onSubmit={go} className="flex flex-wrap items-end gap-2">
        <div>
          <label className="lb" htmlFor={`cm-plan-${uid}`}>الباقة</label>
          <select id={`cm-plan-${uid}`} name="plan" defaultValue={plan} className="inp">
            {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="lb" htmlFor={`cm-months-${uid}`}>المدة (أشهر)</label>
          <input id={`cm-months-${uid}`} name="months" type="number" min={1} max={36} defaultValue={months} className="inp en w-24" />
        </div>
        {!compact && (
          <div className="min-w-40 flex-1">
            <label className="lb" htmlFor={`cm-note-${uid}`}>ملاحظة (لك فقط)</label>
            <input id={`cm-note-${uid}`} name="note" maxLength={200} className="inp" placeholder="مثلًا: تحويل 2026-12-08" />
          </div>
        )}
        <button className="btn" disabled={busy}>{busy ? "لحظة…" : "إنشاء رمز تفعيل"}</button>
      </form>
      {res && "error" in res && <p role="alert" className="mt-2 text-sm text-bad">{res.error}</p>}
      {res && "code" in res && (
        <div className="mt-3 rounded-lg border border-line bg-surface p-3" data-testid="code-made">
          <p className="text-xs text-mut">يظهر الرمز مرة واحدة فقط. {merchantId ? "يعمل على حساب هذا التاجر فقط." : "يعمل على أي حساب."} صالح حتى {res.expiresAt}.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="en rounded bg-white px-3 py-1.5 text-lg font-bold tracking-wider text-navy" dir="ltr">{res.code}</code>
            <button type="button" className="btn btn-white" onClick={() => copy("code", res.code)}>{copied === "code" ? "نُسخ" : "نسخ الرمز"}</button>
            <button type="button" className="btn btn-white" onClick={() => copy("msg", message)}>{copied === "msg" ? "نُسخت" : "نسخ رسالة واتساب"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
