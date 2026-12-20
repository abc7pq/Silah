"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { NETWORK_ERROR } from "./AuthForm";

import { SMS_DOWN_TEXT, smsDown, type Challenge } from "@/lib/twoFactorText";

export type { Challenge };

/**
 * The second step of sign-in (round 19): an authenticator code, an SMS code or a backup code, and
 * «تذكّر هذا الجهاز 30 يومًا». `onRestart` goes back to the password step (challenge expired or too many tries).
 * When no SMS can be sent at all, the step says so and opens the backup-code field (round 37, L26: `smsDown`).
 */
export function TwoFactorStep({ challenge, onRestart }: { challenge: Challenge; onRestart: (msg: string) => void }) {
  const router = useRouter();
  const down = smsDown(challenge);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [backup, setBackup] = useState(down);
  const [err, setErr] = useState("");
  const [note, setNote] = useState(
    challenge.twoFactor === "sms" && challenge.sms !== "sent"
      ? down
        ? SMS_DOWN_TEXT
        : challenge.sms === "limited"
          ? "أرسلنا عدة رموز مؤخرًا. انتظر قليلًا ثم اضغط «أرسل الرمز مرة أخرى»، أو استخدم رمزًا احتياطيًا."
          : "تعذّر إرسال الرسالة الآن. استخدم رمزًا احتياطيًا، أو اضغط «أرسل الرمز مرة أخرى» بعد قليل."
      : "",
  );
  const [busy, setBusy] = useState(false);
  const sms = challenge.twoFactor === "sms";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return setErr(backup ? "أدخل أحد الرموز الاحتياطية" : "أدخل الرمز");
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/auth/login/2fa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, remember }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string; restart?: boolean; backupLeft?: number };
      if (r.ok) {
        router.push(j.backupLeft !== undefined ? `/dashboard/settings/personal?backupLeft=${j.backupLeft}#two-factor` : "/dashboard");
        router.refresh();
        return;
      }
      if (j.restart) return onRestart(j.error || "سجّل الدخول من جديد.");
      setErr(j.error || "حدث خطأ، حاول مرة أخرى");
    } catch {
      setErr(NETWORK_ERROR);
    }
    setBusy(false);
  }

  async function resend() {
    setNote("");
    setErr("");
    try {
      const r = await fetch("/api/auth/login/2fa/sms", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { error?: string; restart?: boolean };
      if (r.ok) setNote("أرسلنا رمزًا جديدًا.");
      else if (j.restart) onRestart(j.error || "سجّل الدخول من جديد.");
      else setErr(j.error || "تعذّر الإرسال.");
    } catch {
      setErr(NETWORK_ERROR);
    }
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="w-full" data-testid="two-factor-step">
      <p className="mb-3 text-sm leading-7 text-ink">
        {backup
          ? "أدخل أحد الرموز الاحتياطية العشرة التي حفظتها عند تفعيل التحقق بخطوتين. كل رمز يعمل مرة واحدة."
          : sms
            ? <>أرسلنا رمزًا من 6 أرقام إلى جوالك <bdi className="en" dir="ltr">{challenge.phoneHint}</bdi>.</>
            : "افتح تطبيق المصادقة على جوالك وأدخل الرمز المعروض لحساب صِلة."}
      </p>
      <label className="lb" htmlFor="tf-code">{backup ? "الرمز الاحتياطي" : "رمز التحقق"}</label>
      <input
        id="tf-code"
        name="code"
        value={code}
        onChange={(e) => { setCode(e.target.value); setErr(""); }}
        inputMode={backup ? "text" : "numeric"}
        autoComplete="one-time-code"
        autoFocus
        maxLength={backup ? 12 : 8}
        dir="ltr"
        placeholder={backup ? "XXXX-XXXX" : "123456"}
        className={`inp en text-center text-lg tracking-[.3em]${err ? " !border-bad" : ""}`}
        aria-invalid={!!err || undefined}
      />
      <label className="mt-3 flex items-center gap-2 text-[13.5px] text-ink">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-navy" />
        تذكّر هذا الجهاز 30 يومًا
      </label>
      {note && <p role="status" className="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm text-mut">{note}</p>}
      {err && <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{err}</p>}
      <button disabled={busy} className="btn btn-am mt-5 w-full py-3 text-[15px]">{busy ? "لحظة…" : "تأكيد الدخول"}</button>
      <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-[13px]">
        {sms && !backup && !down && <button type="button" onClick={resend} className="font-semibold text-navy underline">أرسل الرمز مرة أخرى</button>}
        {/* no way back to «رمز الرسالة» while no message can be sent */}
        {!(down && backup) && (
          <button type="button" onClick={() => { setBackup((v) => !v); setCode(""); setErr(""); }} className="font-semibold text-navy underline">
            {backup ? (sms ? "استخدم رمز الرسالة" : "استخدم تطبيق المصادقة") : "استخدم رمزًا احتياطيًا"}
          </button>
        )}
      </div>
      <p className="mt-3 text-center text-xs leading-6 text-mut">فقدت جوالك ورموزك الاحتياطية؟ تواصل مع فريق صِلة لإعادة ضبط التحقق بخطوتين بعد التأكد من هويتك.</p>
    </form>
  );
}
