"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { redeemActivationCode } from "@/app/billing/actions";

/** «لديك رمز تفعيل؟»: the one-time code the platform owner sends after payment (SLH-XXXX-XXXX). */
export function CodeForm({ after = "refresh" }: { after?: "refresh" | "dashboard" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "");
    if (!code.trim()) return setRes({ ok: false, text: "أدخل رمز التفعيل" });
    setBusy(true);
    setRes(null);
    try {
      const r = await redeemActivationCode(code);
      setRes(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      if (r.ok) {
        if (after === "dashboard") setTimeout(() => router.replace("/dashboard"), 1500);
        else router.refresh();
      }
    } catch {
      setRes({ ok: false, text: "تعذّر التحقق من الرمز. أعد المحاولة." });
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="box" aria-labelledby="code-title" data-testid="code-form">
      <h2 id="code-title" className="h2">لديك رمز تفعيل؟</h2>
      <p className="sub">أدخل الرمز الذي وصلك منا بعد الاشتراك، وسيُفعَّل حسابك فورًا.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label className="lb" htmlFor="act-code">رمز التفعيل</label>
          <input id="act-code" name="code" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} placeholder="SLH-XXXX-XXXX" className="inp en tracking-wider" />
        </div>
        <button className="btn" disabled={busy} data-testid="code-send">{busy ? "لحظة…" : "تفعيل"}</button>
      </div>
      {res && (
        <p role={res.ok ? "status" : "alert"} className={`mt-2 rounded-lg px-3 py-2 text-sm ${res.ok ? "bg-ok-soft text-ok" : "text-bad"}`}>
          {res.text}
        </p>
      )}
    </form>
  );
}
