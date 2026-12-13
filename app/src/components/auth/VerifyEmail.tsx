"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NETWORK_ERROR } from "./AuthForm";

/**
 * /verify-email?token=…: posts the token once the page runs in a browser (a mail scanner that only fetches the link
 * confirms nothing), then says what happened.
 */
export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<"busy" | "ok" | "already" | "error">(token ? "busy" : "error");
  const [msg, setMsg] = useState(token ? "" : "الرابط ناقص. افتح الرابط كما وصلك في الرسالة.");
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as { already?: boolean; error?: string };
        if (r.ok) setState(j.already ? "already" : "ok");
        else {
          setState("error");
          setMsg(j.error || "تعذّر تأكيد البريد، حاول مرة أخرى.");
        }
      })
      .catch(() => {
        setState("error");
        setMsg(NETWORK_ERROR);
      });
  }, [token]);

  if (state === "busy") return <p role="status" className="w-full rounded-lg bg-canvas px-3 py-3 text-center text-sm leading-7 text-mut">لحظة، نؤكّد بريدك…</p>;
  return (
    <div className="w-full" data-testid={`verify-${state}`}>
      {state === "error" ? (
        <p role="alert" className="rounded-lg bg-bad-soft px-3 py-3 text-sm leading-7 text-bad">{msg}</p>
      ) : (
        <p role="status" className="rounded-lg bg-ok-soft px-3 py-3 text-sm leading-7 text-ok">
          {state === "ok" ? "تم تأكيد بريدك الإلكتروني. تستطيع الآن تفعيل بطاقاتك وإصدارها لعملائك." : "بريدك مؤكَّد من قبل، لا حاجة لشيء آخر."}
        </p>
      )}
      <Link href="/dashboard" className="btn btn-am mt-5 w-full justify-center py-3 text-[15px]">إلى لوحة التحكم</Link>
    </div>
  );
}
