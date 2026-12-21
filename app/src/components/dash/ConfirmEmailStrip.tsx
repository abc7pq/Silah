"use client";
import { GRACE_DAYS } from "@/lib/access";
import { useState } from "react";

/** The nightly prune of unconfirmed, cardless sign-ups (round 40): said here and in the confirmation e-mail. */
const UNCONFIRMED_DELETE_TEXT = `يُحذف الحساب تلقائيًا بعد انتهاء التجربة بـ ${GRACE_DAYS} أيام إن لم يُؤكَّد البريد وبقي بلا بطاقات ولا عملاء.`;

/**
 * Dashboard strip while the e-mail is not confirmed (round 18): cards cannot go live until it is. `failed`: the latest
 * confirmation e-mail did not leave the provider, so the strip says so instead of «أرسلنا» (review 2026-12-21, ONB-2).
 */
export function ConfirmEmailStrip({ email, failed = false }: { email: string; failed?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");
  async function resend() {
    setState("busy");
    try {
      const r = await fetch("/api/auth/verify/resend", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { error?: string; already?: boolean };
      if (r.ok) {
        if (j.already) location.reload();
        setState("sent");
      } else {
        setState("error");
        setMsg(j.error || "تعذّر الإرسال، حاول مرة أخرى.");
      }
    } catch {
      setState("error");
      setMsg("تعذّر الاتصال، حاول مرة أخرى.");
    }
  }
  return (
    <div className="bg-amber px-4 py-2 text-center text-[13px] font-semibold leading-relaxed text-navy" data-testid="confirm-email-strip" role="status">
      <span>
        أكّد بريدك الإلكتروني لتستطيع تفعيل بطاقاتك: {failed && state !== "sent" ? "تعذّر إرسال الرابط إلى" : "أرسلنا الرابط إلى"}{" "}
        <span dir="ltr" className="en">{email}</span>.{" "}
      </span>
      {state === "sent" ? (
        <span>أرسلنا رابطًا جديدًا، وابحث في مجلد الرسائل غير المرغوب فيها إن لم تجده.</span>
      ) : state === "error" ? (
        <span>{msg}</span>
      ) : (
        <button type="button" onClick={resend} disabled={state === "busy"} className="underline">
          {state === "busy" ? "لحظة…" : "أعد إرسال الرابط"}
        </button>
      )}
      {state !== "sent" && <span className="block font-normal">{UNCONFIRMED_DELETE_TEXT}</span>}
    </div>
  );
}
