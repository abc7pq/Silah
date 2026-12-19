"use client";
import { useState } from "react";

type Report = { ok?: boolean; error?: string; serial?: string; installedVia?: string; appleDevices?: number; logged?: string; report?: { apple?: { sent: number; failed: number; removed: number; error?: string }; google?: { ok: boolean; status: number; detail: string }[]; skipped?: string } };

/** Runs a wallet sync for one customer card (APNs push + Google patch) and shows what each provider answered. */
export function WalletTester({ serials }: { serials: { serial: string; label: string }[] }) {
  const [serial, setSerial] = useState(serials[0]?.serial ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Report | null>(null);
  async function run() {
    setBusy(true);
    setOut(null);
    const r = await fetch("/api/wallet/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ serial, message }) }).catch(() => null);
    setOut(r ? ((await r.json().catch(() => ({ error: "استجابة غير مفهومة" }))) as Report) : { error: "تعذّر الاتصال بالخادم" });
    setBusy(false);
  }
  return (
    <div className="space-y-2.5" data-wallet-tester>
      <label className="block text-[13px]">
        <span className="kl">البطاقة</span>
        <select value={serial} onChange={(e) => setSerial(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-[13.5px]">
          {serials.map((s) => (
            <option key={s.serial} value={s.serial}>
              {s.label} — {s.serial}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-[13px]">
        <span className="kl">رسالة اختيارية: تُرسل كإشعار تسويقي (تحتاج موافقة العميل وتُسجَّل في سجل الإرسال)</span>
        <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="مثال: مكافأتك جاهزة ☕" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-[13.5px]" />
      </label>
      <button type="button" onClick={run} disabled={busy || !serial} className="btn">
        {busy ? (message.trim() ? "جاري الإرسال…" : "جاري المزامنة…") : message.trim() ? "أرسل الرسالة" : "مزامنة البطاقة الآن"}
      </button>
      {out && (
        <div className="rounded-lg bg-slate-50 p-3 text-[12.5px] leading-6 ring-1 ring-line" role="status">
          {out.error && <div className="text-bad">{out.error}</div>}
          {out.report?.skipped && <div>تم تخطي المزامنة: {out.report.skipped}</div>}
          {out.ok && out.logged && (
            <div>
              {out.logged === "sent"
                ? "أُرسلت الرسالة إلى الجوال وسُجّلت في «سجل الإرسال»."
                : out.logged === "no_subscription"
                  ? "سُجّلت الرسالة في «سجل الإرسال»، لكن العميل لم يفعّل الإشعارات على الجوال (تصل إلى بطاقة المحفظة إن كانت مضافة)."
                  : "سُجّلت الرسالة في «سجل الإرسال»، ولم يُتمّ الإرسال."}
            </div>
          )}
          {out.ok && !out.logged && !out.report?.apple && !out.report?.google && !out.report?.skipped && (
            <div>
              حُدِّث إصدار البطاقة. لا توجد أجهزة Apple مسجّلة ولم تُحفظ في Google Wallet بعد (installedVia: <span className="en">{out.installedVia || "—"}</span>)، فلا يوجد ما يُرسل.
            </div>
          )}
          {out.report?.apple && (
            <div>
              <b>Apple:</b> أُرسل {out.report.apple.sent} · فشل {out.report.apple.failed} · أُزيل {out.report.apple.removed} {out.report.apple.error && <span className="text-bad">— {out.report.apple.error}</span>}
            </div>
          )}
          {out.report?.google?.map((g, i) => (
            <div key={i} className={g.ok ? "" : "text-bad"}>
              <b>Google:</b> <span className="en">{g.status || "—"}</span> {g.detail}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
