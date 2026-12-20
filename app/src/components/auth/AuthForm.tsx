"use client";
import { useState } from "react";
import { passwordProblem } from "@/lib/passwordPolicy";
import { EMAIL_LATIN_MSG, PASSWORD_HINT, PASSWORD_LATIN_MSG, emailProblem, hasNonLatin } from "@/lib/latin";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/Brand";
import { BUSINESS_TYPES } from "@/config/cardTypes";
import { TRIAL_DAYS } from "@/config/plans";
import { storedPhone } from "@/lib/phone";
import { TwoFactorStep, type Challenge } from "./TwoFactorStep";

type Field = "name" | "companyName" | "phone" | "email" | "password" | "acceptTerms";
type Errors = Partial<Record<Field, string>>;
const ORDER: Field[] = ["name", "companyName", "phone", "email", "password", "acceptTerms"];
const IDS: Record<Field, string> = { name: "su-name", companyName: "su-company", phone: "su-phone", email: "au-email", password: "au-password", acceptTerms: "su-terms" };
/** Network failure (offline, dropped mobile signal): shown instead of leaving the button on «لحظة…». */
export const NETWORK_ERROR = "تعذّر الاتصال، تحقق من الإنترنت وحاول مرة أخرى";

/** Arabic inline validation (the browser's own bubbles follow the browser language, so the form uses noValidate). */
function validate(mode: "login" | "signup", v: Record<string, FormDataEntryValue>, terms: boolean): Errors {
  const e: Errors = {};
  const email = String(v.email ?? "").trim();
  const pw = String(v.password ?? "");
  if (mode === "signup") {
    if (!String(v.name ?? "").trim()) e.name = "أدخل اسمك";
    if (!String(v.companyName ?? "").trim()) e.companyName = "أدخل اسم النشاط التجاري";
    if (storedPhone(String(v.phone ?? "")) === null) e.phone = "رقم الجوال غير صحيح، مثل 05X XXX XXXX";
  }
  // login: presence only (an account made before the Latin rule must still be able to sign in; the API decides)
  const emailBad = mode === "signup" ? emailProblem(email) : email ? null : "أدخل البريد الإلكتروني";
  if (emailBad) e.email = emailBad;
  if (!pw) e.password = "أدخل كلمة المرور";
  else if (mode === "signup" && passwordProblem(pw, email)) e.password = passwordProblem(pw, email)!;
  if (mode === "signup" && !terms) e.acceptTerms = "يجب الموافقة على شروط الاستخدام وسياسة الخصوصية";
  return e;
}

export function FieldError({ id, msg }: { id: string; msg?: string }) {
  return msg ? (
    <p id={`${id}-err`} role="alert" className="mt-1 text-[12.5px] leading-5 text-bad">
      {msg}
    </p>
  ) : null;
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [fieldErr, setFieldErr] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [exists, setExists] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const clear = (k: Field) => setFieldErr((f) => (f[k] ? { ...f, [k]: undefined } : f));
  const a11y = (k: Field) => ({ "aria-invalid": !!fieldErr[k] || undefined, "aria-describedby": fieldErr[k] ? `${IDS[k]}-err` : undefined, onChange: () => clear(k) });
  // Latin only (owner, 2026-12-20): an Arabic letter in the password or the e-mail is flagged while typing, not after submit
  const latin = (k: "email" | "password", msg: string) => ({
    ...a11y(k),
    onChange: (ev: React.ChangeEvent<HTMLInputElement>) => (hasNonLatin(ev.target.value) ? setFieldErr((f) => ({ ...f, [k]: msg })) : clear(k)),
  });
  const bad = (k: Field) => (fieldErr[k] ? " !border-bad" : "");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const terms = fd.get("acceptTerms") === "on";
    fd.delete("acceptTerms");
    const values = Object.fromEntries(fd);
    const errs = validate(mode, values, terms);
    setFieldErr(errs);
    setErr("");
    setExists(false);
    const first = ORDER.find((k) => errs[k]);
    if (first) {
      form.querySelector<HTMLElement>(`#${IDS[first]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const body = mode === "signup" ? { ...values, acceptTerms: terms } : values;
      const r = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (r.ok) {
        const ok = (await r.json().catch(() => ({}))) as Partial<Challenge>;
        // round 19: two-step sign-in on: the code step comes next (no session yet)
        if (mode === "login" && (ok.twoFactor === "totp" || ok.twoFactor === "sms")) {
          setChallenge(ok as Challenge);
          setBusy(false);
          return;
        }
        router.push("/dashboard");
        router.refresh();
        return; // the button keeps «لحظة…» while the dashboard loads
      }
      const j = (await r.json().catch(() => ({}))) as { error?: string; field?: Field };
      if (j.field && IDS[j.field]) {
        setFieldErr({ [j.field]: j.error || "تحقق من هذا الحقل" });
        form.querySelector<HTMLElement>(`#${IDS[j.field]}`)?.focus();
      } else {
        setExists(mode === "signup" && r.status === 409);
        setErr(j.error || "حدث خطأ، حاول مرة أخرى");
      }
    } catch {
      setErr(NETWORK_ERROR);
    }
    setBusy(false);
  }
  if (challenge) return <TwoFactorStep challenge={challenge} onRestart={(msg) => { setChallenge(null); setErr(msg); }} />;
  return (
    <form method="post" onSubmit={submit} noValidate className="w-full">
      {mode === "signup" && (
        <>
          <label className="lb" htmlFor="su-name">اسمك</label>
          <input id="su-name" name="name" required className={`inp${bad("name")}`} autoComplete="name" {...a11y("name")} />
          <FieldError id="su-name" msg={fieldErr.name} />
          <label className="lb" htmlFor="su-company">اسم النشاط التجاري</label>
          <input id="su-company" name="companyName" required maxLength={120} className={`inp${bad("companyName")}`} autoComplete="organization" placeholder="مثال: قهوة الرُّكن" {...a11y("companyName")} />
          <FieldError id="su-company" msg={fieldErr.companyName} />
          <label className="lb" htmlFor="su-type">نوع النشاط <span className="font-normal text-mut">(اختياري)</span></label>
          <select id="su-type" name="businessType" defaultValue="" className="inp">
            <option value="">اختر نوع النشاط</option>
            {BUSINESS_TYPES.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <label className="lb" htmlFor="su-phone">رقم الجوال <span className="font-normal text-mut">(اختياري، لنساعدك في الإعداد)</span></label>
          <input id="su-phone" name="phone" type="tel" inputMode="tel" maxLength={20} dir="ltr" className={`inp en text-end${bad("phone")}`} autoComplete="tel" placeholder="05X XXX XXXX" {...a11y("phone")} />
          <FieldError id="su-phone" msg={fieldErr.phone} />
        </>
      )}
      <label className="lb" htmlFor="au-email">البريد الإلكتروني</label>
      <input id="au-email" name="email" type="email" inputMode="email" required className={`inp en text-end${bad("email")}`} autoComplete="email" lang="en" {...(mode === "signup" ? latin("email", EMAIL_LATIN_MSG) : a11y("email"))} />
      <FieldError id="au-email" msg={fieldErr.email} />
      <div className="flex items-end justify-between gap-3">
        <label className="lb" htmlFor="au-password">كلمة المرور</label>
        {mode === "login" && (
          <Link href="/forgot-password" className="mb-1.5 text-[13px] font-medium text-navy underline">نسيت كلمة المرور؟</Link>
        )}
      </div>
      <div className="relative">
        <input id="au-password" name="password" type={showPw ? "text" : "password"} required minLength={mode === "signup" ? 8 : 1} className={`inp en text-end pl-12${bad("password")}`} autoComplete={mode === "signup" ? "new-password" : "current-password"} lang="en" {...(mode === "signup" ? latin("password", PASSWORD_LATIN_MSG) : a11y("password"))} />
        <button type="button" onClick={() => setShowPw((v) => !v)} aria-pressed={showPw} aria-label="إظهار كلمة المرور" aria-controls="au-password" className="absolute inset-y-0 left-0 grid w-11 place-items-center rounded-l-lg text-mut hover:text-navy focus-visible:outline-2 focus-visible:outline-navy">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />{showPw && <path d="M3 3l18 18" />}</svg>
        </button>
      </div>
      {fieldErr.password ? <FieldError id="au-password" msg={fieldErr.password} /> : mode === "signup" && <p className="mt-1 text-[12.5px] text-mut">{PASSWORD_HINT}</p>}
      {mode === "signup" && (
        <>
          <label htmlFor="su-terms" className="mt-4 flex items-start gap-2.5 text-[13.5px] leading-6 text-ink">
            <input id="su-terms" name="acceptTerms" type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-navy" {...a11y("acceptTerms")} />
            <span>
              أوافق على{" "}
              <Link href="/terms" target="_blank" rel="noopener" className="font-semibold text-navy underline">شروط الاستخدام</Link>
              {" "}و<Link href="/privacy" target="_blank" rel="noopener" className="font-semibold text-navy underline">سياسة الخصوصية</Link>
            </span>
          </label>
          <FieldError id="su-terms" msg={fieldErr.acceptTerms} />
        </>
      )}
      {err && (
        <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">
          {exists ? (
            <>
              هذا البريد مسجّل مسبقًا. <Link href="/login" className="font-semibold underline">سجّل الدخول</Link> أو استخدم «نسيت كلمة المرور؟».
            </>
          ) : (
            err
          )}
        </p>
      )}
      <button disabled={busy} className="btn btn-am mt-5 w-full py-3 text-[15px]">
        {busy ? "لحظة…" : mode === "signup" ? "ابدأ تجربتك المجانية" : "تسجيل الدخول"}
      </button>
      <p className="mt-4 text-center text-sm text-mut">
        {mode === "signup" ? (
          <>لديك حساب؟ <Link href="/login" className="font-semibold text-navy underline">سجّل الدخول</Link></>
        ) : (
          <>ليس لديك حساب؟ <Link href="/signup" className="font-semibold text-navy underline">ابدأ مجانًا</Link></>
        )}
      </p>
      {mode !== "signup" && (
        // staff accounts sign in on the scanner, not here (review 2026-12-12: cashiers got only «كلمة المرور غير صحيحة»)
        <p className="mt-2 text-center text-xs text-mut">
          للموظفين: سجّلوا الدخول من <Link href="/scanner" className="font-semibold text-navy underline">صفحة الماسح</Link>.
        </p>
      )}
    </form>
  );
}

/** `perks`: one line under the subtitle on phones (round 22): the side panel that sells Silah is desktop-only. */
export function AuthShell({ title, sub, perks, children }: { title: string; sub: string; perks?: string; children: React.ReactNode }) {
  return (
    <div className="hc grid min-h-svh lg:grid-cols-2">
      <main id="main" className="flex flex-col justify-center bg-white px-6 py-10 sm:px-16">
        <Link href="/" className="mb-10 flex w-fit items-center" aria-label="صِلة — الصفحة الرئيسية">
          <Logo />
        </Link>
        <div className="mx-auto w-full max-w-sm">
          <h1 className="h1 text-[28px]">{title}</h1>
          <p className="sub mb-4 text-sm">{sub}</p>
          {perks && <p className="-mt-2 mb-4 text-[13px] font-medium leading-6 text-navy lg:hidden" data-testid="auth-perks">{perks}</p>}
          {children}
        </div>
      </main>
      <aside aria-label="عن صِلة" className="relative hidden overflow-hidden bg-navy lg:block">
        <div className="absolute -left-20 -top-20 h-80 w-80 rounded-full bg-amber/20 blur-3xl" />
        <div className="relative flex h-full flex-col justify-center px-16 text-white">
          <div className="text-3xl font-bold leading-[1.5]">صِلة — ولاء يقرّبك من عميلك.</div>
          <p className="mt-4 max-w-md leading-8 text-white/70">بطاقة ولاء داخل جوال عميلك، بلا كروت ورقية ولا تطبيقات زائدة. مسح سريع وقت الدفع، وإشعارات ذكية تعيد عميلك إليك وتزيد زياراته.</p>
          <ul className="mt-8 space-y-3 text-white/85">
            {[`تجربة مجانية ${TRIAL_DAYS} يومًا بدون بطاقة ائتمان`, "8 أنواع من البطاقات", "تطبيق ماسح لموظفيك على أي جوال"].map((t) => (
              <li key={t} className="flex items-center gap-3"><span className="grid h-6 w-6 place-items-center rounded-full bg-amber text-xs text-navy">✓</span>{t}</li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
