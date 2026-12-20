"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  phone: string;
  saudi: boolean;
  phoneVerified: boolean;
  smsOn: boolean;
  twoFactor: "" | "totp" | "sms";
  backupLeft: number;
};

type CallResult = { ok: true; qr?: string; secret?: string; backupCodes?: string[] } | { ok: false; error: string };

async function call(action: string, body: object = {}): Promise<CallResult> {
  try {
    const r = await fetch(`/api/account/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { error?: string; qr?: string; secret?: string; backupCodes?: string[] };
    return r.ok ? { ok: true as const, ...j } : { ok: false as const, error: j.error || "حدث خطأ، حاول مرة أخرى" };
  } catch {
    return { ok: false as const, error: "تعذّر الاتصال، حاول مرة أخرى" };
  }
}

/** «الأمان» on the personal settings page (round 19): confirm the phone by SMS, two-step sign-in, backup codes. */
export function SecuritySection(p: Props) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // phone confirmation
  const [codeSent, setCodeSent] = useState(false);
  const [phoneCode, setPhoneCode] = useState("");
  // two-step setup
  const [mode, setMode] = useState<"" | "totp" | "sms" | "disable" | "codes">("");
  const [qr, setQr] = useState<{ svg: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    await fn();
    setBusy(false);
  };
  const reset = () => { setMode(""); setQr(null); setCode(""); setPassword(""); };

  const sendPhone = () => run(async () => {
    const r = await call("phone-send");
    if (r.ok) setCodeSent(true);
    setMsg(r.ok ? { ok: true, text: "أرسلنا رمزًا من 6 أرقام إلى جوالك." } : { ok: false, text: r.error });
  });
  const confirmPhone = () => run(async () => {
    const r = await call("phone-confirm", { code: phoneCode });
    if (r.ok) {
      setMsg({ ok: true, text: "تم تأكيد رقم الجوال." });
      setCodeSent(false);
      router.refresh();
    } else setMsg({ ok: false, text: r.error });
  });
  const startTotp = () => run(async () => {
    const r = await call("totp-start");
    if (r.ok) {
      setQr({ svg: String(r.qr), secret: String(r.secret) });
      setMode("totp");
    } else setMsg({ ok: false, text: r.error });
  });
  const confirm = (action: string, body: object) => run(async () => {
    const r = await call(action, body);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    reset();
    if (Array.isArray(r.backupCodes)) setCodes(r.backupCodes as string[]);
    else setMsg({ ok: true, text: "تم إيقاف التحقق بخطوتين، وسُجّل خروجك من الأجهزة الأخرى." });
    router.refresh();
  });

  const pw = (
    <div className="mt-3">
      <label className="lb" htmlFor="sec-pw">كلمة المرور الحالية</label>
      <input id="sec-pw" type="password" autoComplete="current-password" lang="en" value={password} onChange={(e) => setPassword(e.target.value)} className="inp en text-end md:max-w-xs" />
    </div>
  );

  return (
    <section id="two-factor" className="box mt-3.5" data-testid="security-section">
      <h2 className="h2">الأمان</h2>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-2 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{msg.text}</p>}

      {codes && (
        <div className="mt-3 rounded-lg border border-amber/50 bg-amber-soft/50 p-3" data-testid="backup-codes">
          <b className="text-sm">رموزك الاحتياطية: احفظها الآن في مكان آمن</b>
          <p className="mt-1 text-xs leading-6 text-mut">كل رمز يُدخلك مرة واحدة إذا فقدت جوالك. لن نعرضها مرة أخرى.</p>
          <ul className="en mt-2 grid grid-cols-2 gap-1.5 text-center font-mono text-[15px] md:grid-cols-5" dir="ltr">
            {codes.map((c) => <li key={c} className="rounded bg-white px-2 py-1">{c}</li>)}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-white" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>نسخ الرموز</button>
            <button type="button" className="btn" onClick={() => setCodes(null)}>حفظتها</button>
          </div>
        </div>
      )}

      {/* phone confirmation */}
      <div className="mt-3 border-b border-line pb-3">
        <b className="text-sm">رقم الجوال</b>
        {!p.phone ? (
          <p className="sub mt-1">لم تضف رقم جوال. أضفه في الحقل أعلاه واحفظه.</p>
        ) : p.phoneVerified ? (
          <p className="sub mt-1"><bdi className="en" dir="ltr">{p.phone}</bdi> <span className="bd bd-ok ms-1">مؤكَّد</span></p>
        ) : !p.smsOn ? (
          <p className="sub mt-1"><bdi className="en" dir="ltr">{p.phone}</bdi> — تأكيد الرقم برسالة نصية غير متاح بعد.</p>
        ) : !p.saudi ? (
          <p className="sub mt-1"><bdi className="en" dir="ltr">{p.phone}</bdi> — نؤكّد أرقام الجوال السعودية فقط (05X XXX XXXX).</p>
        ) : (
          <div className="mt-1">
            <p className="sub"><bdi className="en" dir="ltr">{p.phone}</bdi> <span className="bd bd-gr ms-1">غير مؤكَّد</span></p>
            {!codeSent ? (
              <button type="button" disabled={busy} onClick={sendPhone} className="btn btn-white mt-2">أرسل رمز التأكيد</button>
            ) : (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <div>
                  <label className="lb" htmlFor="ph-code">الرمز</label>
                  <input id="ph-code" value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={8} dir="ltr" className="inp en w-36 text-center" />
                </div>
                <button type="button" disabled={busy} onClick={confirmPhone} className="btn">تأكيد</button>
                <button type="button" disabled={busy} onClick={sendPhone} className="text-[13px] text-navy underline">أرسل مرة أخرى</button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* two-step sign-in */}
      <div className="mt-3">
        <b className="text-sm">التحقق بخطوتين</b>{" "}
        {p.twoFactor ? <span className="bd bd-ok ms-1">مفعّل</span> : <span className="bd bd-gr ms-1">غير مفعّل</span>}
        <p className="sub mt-1 leading-6">
          {p.twoFactor === "totp"
            ? "عند الدخول نطلب بعد كلمة المرور رمزًا من تطبيق المصادقة على جوالك."
            : p.twoFactor === "sms"
              ? "عند الدخول نطلب بعد كلمة المرور رمزًا نرسله إلى جوالك المؤكَّد."
              : "يحمي حسابك حتى لو عرف أحد كلمة مرورك: بعد كلمة المرور نطلب رمزًا من جوالك. ننصح بتطبيق المصادقة (مجاني)."}
          {p.twoFactor && ` الرموز الاحتياطية المتبقية: ${p.backupLeft} من 10.`}
        </p>
        {p.twoFactor && p.backupLeft <= 3 && <p className="mt-1 text-sm text-bad">بقيت لديك رموز احتياطية قليلة: أنشئ رموزًا جديدة.</p>}

        {!p.twoFactor && mode === "" && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={startTotp} className="btn">تفعيل بتطبيق المصادقة</button>
            {p.smsOn && p.phoneVerified && p.saudi && <button type="button" disabled={busy} onClick={() => setMode("sms")} className="btn btn-white">تفعيل برسالة نصية</button>}
          </div>
        )}

        {mode === "totp" && qr && (
          <div className="mt-3 rounded-lg bg-canvas p-3">
            <ol className="list-decimal space-y-1 ps-5 text-sm leading-7">
              <li>ثبّت تطبيق مصادقة على جوالك، مثل Google Authenticator أو Microsoft Authenticator.</li>
              <li>امسح هذا الرمز من التطبيق، أو أدخل المفتاح يدويًا.</li>
              <li>أدخل الرمز المكوّن من 6 أرقام الذي يظهر في التطبيق، ثم كلمة مرورك.</li>
            </ol>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <div className="h-40 w-40 rounded bg-white p-1" aria-label="رمز QR لتطبيق المصادقة" role="img" dangerouslySetInnerHTML={{ __html: qr.svg }} />
              <p className="text-xs text-mut">المفتاح: <bdi className="en font-mono text-[13px] text-ink" dir="ltr" data-testid="totp-secret">{qr.secret}</bdi></p>
            </div>
            <label className="lb mt-3" htmlFor="sec-code">الرمز من التطبيق</label>
            <input id="sec-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={8} dir="ltr" className="inp en w-40 text-center" />
            {pw}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => confirm("totp-confirm", { code, password })} className="btn">تفعيل</button>
              <button type="button" onClick={reset} className="btn btn-gh">إلغاء</button>
            </div>
          </div>
        )}

        {mode === "sms" && (
          <div className="mt-3 rounded-lg bg-canvas p-3">
            <p className="text-sm leading-7">سنرسل رمز الدخول إلى <bdi className="en" dir="ltr">{p.phone}</bdi> في كل دخول من جهاز جديد. أكّد بكلمة مرورك.</p>
            {pw}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => confirm("sms-enable", { password })} className="btn">تفعيل</button>
              <button type="button" onClick={reset} className="btn btn-gh">إلغاء</button>
            </div>
          </div>
        )}

        {p.twoFactor && mode === "" && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => setMode("codes")} className="btn btn-white">رموز احتياطية جديدة</button>
            <button type="button" onClick={() => setMode("disable")} className="btn btn-gh">إيقاف التحقق بخطوتين</button>
          </div>
        )}

        {(mode === "codes" || mode === "disable") && (
          <div className="mt-3 rounded-lg bg-canvas p-3">
            <p className="text-sm leading-7">
              {mode === "codes" ? "تتوقف الرموز الاحتياطية الحالية وتظهر لك 10 رموز جديدة." : "بعد الإيقاف يكفي البريد وكلمة المرور للدخول، ونسجّل خروجك من الأجهزة الأخرى."}
            </p>
            {pw}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => confirm(mode === "codes" ? "backup-codes" : "disable", { password })} className={mode === "disable" ? "btn btn-danger" : "btn"}>
                {mode === "codes" ? "أنشئ رموزًا جديدة" : "إيقاف"}
              </button>
              <button type="button" onClick={reset} className="btn btn-gh">إلغاء</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
