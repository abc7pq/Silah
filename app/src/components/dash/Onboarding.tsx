"use client";
import { useRef, useState } from "react";
import { useDialog } from "@/components/ui/useDialog";
import { useRouter } from "next/navigation";
import { BUSINESS_TYPES } from "@/config/cardTypes";
import { MapPicker, AddressSearch } from "@/components/locations/MapPicker";

const noop = () => {};

export function OnboardingModal({ defaultCompany, defaultType = "" }: { defaultCompany: string; defaultType?: string }) {
  const router = useRouter();
  // which action is in flight ("" = none); both buttons wait for it and say so, they are never disabled silently
  const [busy, setBusy] = useState<"" | "next" | "skip">("");
  const [err, setErr] = useState("");
  const [company, setCompany] = useState(defaultCompany);
  const [type, setType] = useState(defaultType);
  const [address, setAddress] = useState("");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  // a type stored at sign-up that is not in today's list still shows as selected
  const types: readonly string[] = defaultType && !(BUSINESS_TYPES as readonly string[]).includes(defaultType) ? [defaultType, ...BUSINESS_TYPES] : BUSINESS_TYPES;
  // round 22: what sign-up already asked is not asked again (the name always is there; the type only when chosen)
  const askCompany = !defaultCompany.trim();
  const askType = !defaultType;
  const panel = useRef<HTMLFormElement>(null);
  useDialog(true, noop, panel);

  async function send(body: object) {
    setBusy("skip" in body ? "skip" : "next");
    setErr("");
    const r = await fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r || !r.ok) {
      setBusy("");
      setErr("تعذّر الحفظ، حاول مرة أخرى.");
      return;
    }
    const j = await r.json().catch(() => ({}));
    // an owner with no cards yet goes straight to the templates of their business type
    if (typeof j.next === "string" && j.next.startsWith("/")) router.push(j.next);
    router.refresh();
  }

  const reason = !company.trim() ? "أدخل اسم النشاط التجاري للمتابعة." : !type ? "اختر نوع النشاط للمتابعة." : "";

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-navy/55 p-3 sm:p-4">
      <form method="post"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onb-title"
        aria-describedby="onb-desc"
        className="my-4 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl outline-none sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) return setErr(reason);
          send({ companyName: company, businessType: type, address, lat: pos?.lat ?? null, lng: pos?.lng ?? null });
        }}
      >
        <h2 id="onb-title" className="h1 text-xl">{askCompany || askType ? "عرّفنا على نشاطك" : "أين يقع نشاطك؟"}</h2>
        <p id="onb-desc" className="sub mb-1 text-sm">{askCompany || askType ? "نستخدم هذه البيانات لتجهيز بطاقتك الأولى، وموقعك الأول للإشعارات الجغرافية." : "موقعك الأول يُستخدم للإشعار حين يمرّ عميلك بقربك. يمكنك إضافته لاحقًا من «المواقع»."}</p>

        {(askCompany || askType) && (
        <div className="grid gap-x-4 sm:grid-cols-2">
          {askCompany && (
          <div>
            <label className="lb" htmlFor="onb-company">اسم النشاط التجاري *</label>
            <input id="onb-company" value={company} onChange={(e) => setCompany(e.target.value)} className="inp" placeholder="مثال: قهوة الرُّكن" maxLength={120} />
          </div>
          )}
          {askType && (
          <div>
            <label className="lb" htmlFor="onb-type">نوع النشاط *</label>
            <select id="onb-type" value={type} onChange={(e) => setType(e.target.value)} className="inp">
              <option value="">اختر نوع النشاط</option>
              {types.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          )}
        </div>
        )}

        <label className="lb">موقع النشاط (اختياري)</label>
        <AddressSearch value={address} onChange={setAddress} onPick={(h) => { setAddress(h.label); setPos({ lat: h.lat, lng: h.lng }); }} />
        <div className="mt-2">
          <MapPicker lat={pos?.lat ?? null} lng={pos?.lng ?? null} onPick={(lat, lng) => setPos({ lat, lng })} height={240} />
        </div>
        <p className="mt-1.5 text-xs text-mut">
          {pos ? <>تم التحديد: <span className="en">{pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}</span> — اسحب العلامة لضبطها.</> : "ابحث عن عنوانك أو اضغط على الخريطة لوضع العلامة."}
        </p>

        {err && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{err}</p>}
        <div className="mt-5 flex items-center justify-between gap-2">
          <button type="button" disabled={!!busy} onClick={() => send({ skip: true })} className="btn btn-gh min-h-11 whitespace-nowrap md:min-h-9" aria-busy={busy === "skip"}>
            {busy === "skip" ? "جاري التخطي…" : "تخطي"}
          </button>
          <button disabled={!!busy} className="btn min-h-11 whitespace-nowrap md:min-h-9" aria-busy={busy === "next"}>{busy === "next" ? "جاري الحفظ…" : "التالي"}</button>
        </div>
      </form>
    </div>
  );
}
