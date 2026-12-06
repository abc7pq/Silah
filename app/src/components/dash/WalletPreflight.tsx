"use client";
import { useEffect, useState } from "react";

type Item = { id: string; group: "apple" | "google" | "origin"; label: string; state: "ok" | "warn" | "fail" | "skip"; detail?: string; fix?: string };
type Result = { items: Item[]; ready: { apple: boolean; google: boolean; origin: boolean }; live: boolean; ranAt: string; ms: number; error?: string };

const GROUP: Record<Item["group"], string> = { apple: "Apple Wallet", google: "Google Wallet", origin: "الرابط العام" };
const MARK: Record<Item["state"], { cls: string; txt: string }> = {
  ok: { cls: "bg-ok-soft text-ok", txt: "✓" },
  warn: { cls: "bg-amber/15 text-[#6E4F12]", txt: "!" },
  fail: { cls: "bg-bad-soft text-bad", txt: "✗" },
  skip: { cls: "bg-slate-100 text-mut", txt: "–" },
};

async function fetchPreflight(live: boolean): Promise<Result> {
  const r = await fetch("/api/wallet/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "preflight", live }) }).catch(() => null);
  if (!r) return { error: "تعذّر الاتصال بالخادم" } as Result;
  return (await r.json().catch(() => ({ error: "استجابة غير مفهومة" }))) as Result;
}

/**
 * Readiness checklist for the wallet credentials. Runs the offline checks on load (certificate / key / chain /
 * origin) and, on request, the live ones: Apple's push gateway, Google's OAuth + issuer access, callback keys,
 * public origin. Same list as `npm run wallet:preflight`.
 */
export function WalletPreflight() {
  const [out, setOut] = useState<Result | null>(null);
  const [busy, setBusy] = useState<false | "offline" | "live">("offline");
  async function run(live: boolean) {
    setBusy(live ? "live" : "offline");
    setOut(await fetchPreflight(live));
    setBusy(false);
  }
  useEffect(() => {
    let alive = true;
    void fetchPreflight(false).then((res) => {
      if (!alive) return;
      setOut(res);
      setBusy(false);
    });
    return () => {
      alive = false;
    };
  }, []);
  const groups: Item["group"][] = ["apple", "google", "origin"];
  return (
    <div data-wallet-preflight>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="sub">
          {out?.live ? "فحص شامل مع الاتصال بـ Apple وGoogle" : "فحص الملفات والمتغيرات محليًا"}
          {out?.ranAt ? <span className="en text-mut"> · {out.ms} ms</span> : null}
        </p>
        <button type="button" className="btn btn-gh text-xs" onClick={() => run(true)} disabled={!!busy}>
          {busy === "live" ? "جاري الاتصال بـ Apple وGoogle…" : "فحص الاتصال الحقيقي"}
        </button>
      </div>
      {out?.error && <p className="mt-2 text-[12.5px] text-bad">{out.error}</p>}
      {!out && busy && <p className="sub mt-2">جاري الفحص…</p>}
      {out?.items && (
        <div className="mt-3 grid gap-3 md:grid-cols-3 [&>*]:min-w-0">
          {(out as { restricted?: boolean }).restricted && (
            <p className="text-[12.5px] text-mut md:col-span-3">تظهر هنا حالة كل بند فقط؛ تفاصيل الشهادات والحسابات تُعرض لمشغّل المنصة (WALLET_ADMIN_EMAILS).</p>
          )}
          {groups.map((g) => {
            const items = out.items.filter((i) => i.group === g);
            const ready = out.ready[g];
            return (
              <div key={g} className="rounded-lg bg-slate-50 p-3 ring-1 ring-line" data-preflight-group={g} data-ready={ready ? "1" : "0"}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <b className="text-[13px]">{GROUP[g]}</b>
                  <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${ready ? "bg-ok-soft text-ok" : "bg-amber/15 text-[#6E4F12]"}`}>{ready ? "جاهز" : "غير جاهز"}</span>
                </div>
                <ul className="space-y-1.5 text-[12.5px] leading-5">
                  {items.map((i) => (
                    <li key={i.id} className="flex gap-2">
                      <span className={`mt-0.5 inline-flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-bold ${MARK[i.state].cls}`}>{MARK[i.state].txt}</span>
                      <span className="min-w-0">
                        <span className="font-medium">{i.label}</span>
                        {i.detail && <span className="text-mut"> — {i.detail}</span>}
                        {i.fix && i.state !== "ok" && <div className="mt-0.5 text-[12px] text-[#6E4F12]">{i.fix}</div>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
