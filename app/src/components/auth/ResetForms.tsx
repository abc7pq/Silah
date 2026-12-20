"use client";
import { useState } from "react";
import { passwordProblem } from "@/lib/passwordPolicy";
import { EMAIL_BAD_MSG, PASSWORD_HINT, PASSWORD_LATIN_MSG, hasNonLatin } from "@/lib/latin";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FieldError, NETWORK_ERROR } from "./AuthForm";


/** /forgot-password: asks for the e-mail; the answer is the same whether or not an account exists. */
export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [fieldErr, setFieldErr] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = email.trim();
    // a lookup, not a creation: the lenient shape check (an account made before the Latin rule can still ask for a reset)
    const fe = !v ? "أدخل البريد الإلكتروني" : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? EMAIL_BAD_MSG : "";
    setFieldErr(fe);
    setErr("");
    if (fe) {
      e.currentTarget.querySelector<HTMLElement>("#fp-email")?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/forgot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: v }) });
      const j = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
      if (r.ok) setDone(j.message || "إذا كان هذا البريد مسجّلا لدينا فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة.");
      else setErr(j.error || "حدث خطأ، حاول مرة أخرى");
    } catch {
      setErr(NETWORK_ERROR);
    }
    setBusy(false);
  }

  if (done)
    return (
      <div className="w-full">
        <p role="status" className="rounded-lg bg-ok-soft px-3 py-3 text-sm leading-7 text-ok" data-testid="forgot-done">{done}</p>
        <p className="mt-5 text-center text-sm text-mut">
          <Link href="/login" className="font-semibold text-navy underline">العودة إلى تسجيل الدخول</Link>
        </p>
      </div>
    );
  return (
    <form method="post" onSubmit={submit} noValidate className="w-full">
      <label className="lb" htmlFor="fp-email">البريد الإلكتروني</label>
      <input
        id="fp-email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        className={`inp en text-end${fieldErr ? " !border-bad" : ""}`}
        value={email}
        lang="en"
        onChange={(e) => { setEmail(e.target.value); setFieldErr(""); }}
        aria-invalid={!!fieldErr || undefined}
        aria-describedby={fieldErr ? "fp-email-err" : undefined}
      />
      <FieldError id="fp-email" msg={fieldErr} />
      {err && <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{err}</p>}
      <button disabled={busy} className="btn btn-am mt-5 w-full py-3 text-[15px]">{busy ? "لحظة…" : "أرسل رابط إعادة التعيين"}</button>
      <p className="mt-4 text-center text-sm text-mut">
        تذكرت كلمة المرور؟ <Link href="/login" className="font-semibold text-navy underline">سجّل الدخول</Link>
      </p>
    </form>
  );
}

/** /reset-password?token=…: sets a new password with a valid single-use token, then opens the dashboard. */
export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [fieldErr, setFieldErr] = useState<{ password?: string; password2?: string }>({});
  const [err, setErr] = useState("");
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const password = String(fd.get("password") ?? "");
    const password2 = String(fd.get("password2") ?? "");
    const fe: typeof fieldErr = {};
    if (!password) fe.password = "أدخل كلمة المرور الجديدة";
    else if (passwordProblem(password)) fe.password = passwordProblem(password)!;
    if (!fe.password && password2 !== password) fe.password2 = "كلمتا المرور غير متطابقتين";
    setFieldErr(fe);
    setErr("");
    const first = fe.password ? "#rp-password" : fe.password2 ? "#rp-password2" : "";
    if (first) {
      form.querySelector<HTMLElement>(first)?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password, password2 }) });
      if (r.ok) {
        // round 19: with two-step sign-in on, the new password is used on the sign-in page (then the code)
        const j = (await r.json().catch(() => ({}))) as { signIn?: boolean };
        if (j.signIn) {
          router.push("/login?reset=1");
          return;
        }
        router.push("/dashboard");
        router.refresh();
        return;
      }
      const j = (await r.json().catch(() => ({}))) as { error?: string; expired?: boolean };
      setExpired(!!j.expired);
      setErr(j.error || "حدث خطأ، حاول مرة أخرى");
    } catch {
      setErr(NETWORK_ERROR);
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="w-full">
      <label className="lb" htmlFor="rp-password">كلمة المرور الجديدة</label>
      <input
        id="rp-password"
        name="password"
        type="password"
        autoComplete="new-password"
        lang="en"
        className={`inp en text-end${fieldErr.password ? " !border-bad" : ""}`}
        aria-invalid={!!fieldErr.password || undefined}
        aria-describedby={fieldErr.password ? "rp-password-err" : undefined}
        onChange={(e) => setFieldErr((f) => ({ ...f, password: hasNonLatin(e.target.value) ? PASSWORD_LATIN_MSG : undefined }))}
      />
      {fieldErr.password ? <FieldError id="rp-password" msg={fieldErr.password} /> : <p className="mt-1 text-[12.5px] text-mut">{PASSWORD_HINT}</p>}
      <label className="lb" htmlFor="rp-password2">تأكيد كلمة المرور</label>
      <input
        id="rp-password2"
        name="password2"
        type="password"
        autoComplete="new-password"
        lang="en"
        className={`inp en text-end${fieldErr.password2 ? " !border-bad" : ""}`}
        aria-invalid={!!fieldErr.password2 || undefined}
        aria-describedby={fieldErr.password2 ? "rp-password2-err" : undefined}
        onChange={() => setFieldErr((f) => ({ ...f, password2: undefined }))}
      />
      <FieldError id="rp-password2" msg={fieldErr.password2} />
      {err && (
        <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">
          {err}
          {expired && <> <Link href="/forgot-password" className="font-semibold underline">اطلب رابطًا جديدًا</Link></>}
        </p>
      )}
      <button disabled={busy} className="btn btn-am mt-5 w-full py-3 text-[15px]">{busy ? "لحظة…" : "حفظ كلمة المرور الجديدة"}</button>
    </form>
  );
}
