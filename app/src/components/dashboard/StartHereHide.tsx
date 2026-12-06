"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/** "إخفاء" for the start-here checklist (stored in Merchant.settings via /api/onboarding). */
export function StartHereHide() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          const r = await fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hideStartHere: true }) }).catch(() => null);
          setBusy(false);
          if (!r?.ok) return setErr("تعذّر الإخفاء، حاول مرة أخرى.");
          router.refresh();
        }}
        className="chip min-h-11 md:min-h-8"
        data-testid="start-hide"
      >
        {busy ? "جاري الإخفاء…" : "إخفاء"}
      </button>
      {err && <span className="mt-1 text-xs text-bad" role="alert">{err}</span>}
    </div>
  );
}
