"use client";
import { useId, useState, useTransition } from "react";
import { setMarketingConsent } from "./actions";

/** «الرسائل التسويقية» switch on the card details page (dark card theme). */
export function MarketingToggle({ serial, initial }: { serial: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const id = useId();
  return (
    <div className="py-2.5">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <label htmlFor={id} className="text-[14px]">
          استلام العروض والرسائل التسويقية
        </label>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={on}
          disabled={pending}
          data-testid="marketing-toggle"
          onClick={() => {
            const next = !on;
            setMsg("");
            start(async () => {
              const r = await setMarketingConsent(serial, next).catch(() => null);
              if (!r || "error" in r) return setMsg("تعذّر الحفظ، حاول مجددًا.");
              setOn(next);
              setMsg(next ? "تم تفعيل الرسائل التسويقية." : "تم إيقاف الرسائل التسويقية. يمكنك تفعيلها في أي وقت.");
            });
          }}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] ${on ? "bg-emerald-500" : "bg-white/25"} disabled:opacity-60`}
        >
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "start-[22px]" : "start-0.5"}`} />
        </button>
      </div>
      <p role="status" className="text-[11.5px] text-white/65">
        {msg || "هذا الخيار للعروض والرسائل التسويقية فقط، ولا يؤثر في بطاقتك أو رصيدها."}
      </p>
    </div>
  );
}
