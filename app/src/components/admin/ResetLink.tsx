"use client";
import { useState } from "react";

/** Creates a one-time reset link on demand and shows it once, to copy into WhatsApp. */
export function ResetLink({ create }: { create: () => Promise<{ url: string; minutes: number } | { error: string }> }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ url: string; minutes: number } | { error: string } | null>(null);
  const [copied, setCopied] = useState(false);
  async function go() {
    setBusy(true);
    setCopied(false);
    try {
      setRes(await create());
    } catch {
      setRes({ error: "تعذّر إنشاء الرابط" });
    }
    setBusy(false);
  }
  return (
    <div>
      <button type="button" onClick={go} disabled={busy} className="btn btn-white">
        {busy ? "لحظة…" : res && "url" in res ? "إنشاء رابط جديد" : "إنشاء رابط إعادة تعيين كلمة المرور"}
      </button>
      {res && "error" in res && <p role="alert" className="mt-2 text-sm text-bad">{res.error}</p>}
      {res && "url" in res && (
        <div className="mt-3 rounded-lg border border-line bg-surface p-3">
          <p className="text-xs text-mut">رابط لمرة واحدة، صالح {res.minutes} دقيقة. أرسله للتاجر بنفسك؛ أي رابط سابق لم يُستخدم توقف.</p>
          <div className="mt-2 flex items-center gap-2">
            <input readOnly value={res.url} dir="ltr" className="inp en text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="رابط إعادة التعيين" />
            <button
              type="button"
              className="btn"
              onClick={() => navigator.clipboard?.writeText(res.url).then(() => setCopied(true), () => {})}
            >
              {copied ? "نُسخ" : "نسخ"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
