"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminLoginForm() {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(fd)),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      setErr(j.error || "حدث خطأ، حاول مرة أخرى");
    } catch {
      setErr("تعذّر الاتصال، تحقق من الإنترنت وحاول مرة أخرى");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="mt-2" noValidate>
      <label className="lb" htmlFor="ad-email">البريد الإلكتروني</label>
      <input id="ad-email" name="email" type="email" autoComplete="username" dir="ltr" required className="inp en" />
      <label className="lb" htmlFor="ad-pw">كلمة المرور</label>
      <input id="ad-pw" name="password" type="password" autoComplete="current-password" dir="ltr" lang="en" required className="inp en" />
      <label className="lb" htmlFor="ad-code">رمز التحقق (6 أرقام من تطبيق المصادقة)</label>
      {/* no pattern: Arabic-Indic digits from an Arabic keyboard are accepted and normalised by the server (round 37, L30) */}
      <input id="ad-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" required className="inp en tracking-[0.3em]" />
      {err && (
        <p role="alert" className="mt-3 text-[13px] text-bad">
          {err}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn mt-5 w-full">
        {busy ? "لحظة…" : "دخول"}
      </button>
    </form>
  );
}
