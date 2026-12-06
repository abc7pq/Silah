"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { NotificationPreview, PhoneFrame } from "@/components/WalletPass";
import type { PromotionConfig } from "@/lib/cardApi";
import { fixTanween, fmtDate } from "@/lib/cardModel";
import { fmtHijri, isoDay, nextOccurrence, OCCASIONS, type Occasion } from "@/lib/hijri";
import { EText, Err, ImageUpload, Num, Tg, errCls } from "./ui";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";

export type PromotionRow = {
  id: string;
  name: string;
  description: string;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  usages: number;
  config: Partial<PromotionConfig>;
};

const FIELD_TYPES: [PromotionConfig["customFields"][number]["type"], string][] = [
  ["text", "نص"],
  ["number", "رقم"],
  ["date", "تاريخ"],
  ["url", "رابط"],
];

export function PromotionModal({
  cardId,
  brand,
  cardName,
  onClose,
  onSaved,
}: {
  cardId: string;
  brand: string;
  cardName: string;
  onClose: () => void;
  onSaved: (p: PromotionRow) => void;
}) {
  const [tab, setTab] = useState<"setup" | "preview">("setup");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [customFields, setCustomFields] = useState<PromotionConfig["customFields"]>([]);
  const [pushStart, setPushStart] = useState({ at: "", text: "", active: false });
  const [pushEnd, setPushEnd] = useState({ at: "", text: "", active: false });
  const [image, setImage] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [limitPerMember, setLimit] = useState(0);
  const [maxUsages, setMax] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [occasion, setOccasion] = useState<Occasion["key"] | null>(null);

  /** Saudi occasion preset: name, wording, banner, the next Umm al-Qura / calendar window and both notifications. */
  function applyOccasion(o: Occasion) {
    const w = nextOccurrence(o);
    const from = isoDay(w.start);
    const to = isoDay(w.end);
    setOccasion(o.key);
    setName(o.title);
    setDescription(o.description);
    setImage(o.image);
    setStartsAt(from);
    setEndsAt(to);
    setPushStart({ active: true, at: `${from}T09:00`, text: o.pushStart });
    setPushEnd({ active: true, at: `${to}T17:00`, text: o.pushEnd });
    setErrors({});
    setMsg("");
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "اسم العرض مطلوب";
    if (!image) e.image = "صورة العرض مطلوبة (960×252)";
    if (!startsAt) e.startsAt = "تاريخ البداية مطلوب";
    if (!endsAt) e.endsAt = "تاريخ النهاية مطلوب";
    if (startsAt && endsAt && endsAt < startsAt) e.endsAt = "تاريخ النهاية قبل البداية";
    if (pushStart.active && !pushStart.text.trim()) e.pushStart = "اكتب نص إشعار البداية أو أوقفه";
    if (pushEnd.active && !pushEnd.text.trim()) e.pushEnd = "اكتب نص إشعار النهاية أو أوقفه";
    setErrors(e);
    if (Object.keys(e).length) {
      setTab("setup");
      setMsg("أكمل الحقول المطلوبة: " + Object.values(e).join("، "));
      return;
    }
    setBusy(true);
    setMsg("");
    const r = await fetch(`/api/cards/${cardId}/promotions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: fixTanween(JSON.stringify({ name, description, customFields, pushStart, pushEnd, image, startsAt, endsAt: endsAt ? `${endsAt}T23:59:59` : "", limitPerMember, maxUsages })),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setErrors(j.errors ?? {});
      setMsg(j.error || "تعذّر حفظ العرض");
      return;
    }
    onSaved(j.promotion);
  }

  return (
    <Dialog open onClose={onClose} label="إنشاء عرض" z="z-[70]" overlayClassName="bg-navy/50" className="box my-6 w-full max-w-[720px] p-0">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="h2 text-base">إنشاء عرض</h2>
          <button type="button" onClick={onClose} className="-m-2 grid h-11 w-11 place-items-center rounded-lg text-mut hover:bg-canvas hover:text-ink" aria-label="إغلاق"><Icon name="x" size={18} /></button>
        </div>
        <div className="flex gap-1.5 border-b border-line px-5 py-2.5">
          {(
            [
              ["setup", "الإعداد"],
              ["preview", "المعاينة"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`chip ${tab === k ? "chip-on" : ""}`}>{l}</button>
          ))}
        </div>

        {tab === "setup" ? (
          <div className="max-h-[62vh] space-y-3 overflow-y-auto px-5 py-4">
            <div>
              <div className="kl mb-1.5">مناسبة سعودية جاهزة: تملأ الاسم والصورة والتواريخ القادمة (بتقويم أم القرى) وإشعاري البداية والنهاية، وتعدّل ما تشاء بعدها.</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="مناسبات جاهزة">
                {OCCASIONS.map((o) => {
                  const w = nextOccurrence(o);
                  return (
                    <button key={o.key} type="button" onClick={() => applyOccasion(o)} className={`chip ${occasion === o.key ? "chip-on" : ""}`} title={`${fmtDate(w.start)} – ${fmtDate(w.end)}`} data-testid={`occasion-${o.key}`}>
                      {o.name} <span className="en text-[10px] opacity-70">{isoDay(w.start).slice(5).replace("-", "/")}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="lb mt-0" htmlFor="promo-name">اسم العرض <span className="text-bad">*</span></label>
              <input id="promo-name" className={`inp ${errCls(errors.name)}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أختام مضاعفة نهاية الأسبوع" data-testid="promo-name" />
              <Err msg={errors.name} />
            </div>
            <div>
              <label className="lb mt-0">الوصف</label>
              <EText multiline rows={2} value={description} onChange={setDescription} label="الوصف" />
            </div>
            <div>
              <label className="lb mt-0">حقول مخصصة</label>
              <div className="space-y-2">
                {customFields.map((f, i) => (
                  <div key={i} className="grid grid-cols-[100px_1fr_1fr_auto] gap-2">
                    <select className="inp" value={f.type} onChange={(e) => setCustomFields(customFields.map((x, j) => (j === i ? { ...x, type: e.target.value as typeof f.type } : x)))} aria-label="نوع الحقل">
                      {FIELD_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <input className="inp" placeholder="الاسم" aria-label="اسم الحقل" value={f.name} onChange={(e) => setCustomFields(customFields.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <input className="inp" placeholder="القيمة" aria-label={`قيمة ${f.name || "الحقل"}`} type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "url" ? "url" : "text"} value={f.value} onChange={(e) => setCustomFields(customFields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                    <button type="button" className="chip p-2.5 text-bad" aria-label="حذف" onClick={() => setCustomFields(customFields.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
                  </div>
                ))}
                <button type="button" className="btn btn-gh" onClick={() => setCustomFields([...customFields, { type: "text", name: "", value: "" }])}><Icon name="plus" size={14} /> إضافة حقل</button>
              </div>
            </div>
            {(
              [
                ["pushStart", "إشعار عند بداية العرض", pushStart, setPushStart],
                ["pushEnd", "إشعار عند نهاية العرض", pushEnd, setPushEnd],
              ] as const
            ).map(([k, l, v, set]) => (
              <div key={k} className="rounded-lg border border-line p-3">
                <div className="flex items-center justify-between text-sm font-semibold text-navy">
                  {l}
                  <Tg on={v.active} onChange={(a) => set({ ...v, active: a })} label={l} />
                </div>
                {v.active && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-[200px_1fr]">
                    <DateField withTime label="موعد الإرسال" value={v.at} onChange={(at) => set({ ...v, at })} />
                    <EText value={v.text} onChange={(t) => set({ ...v, text: t })} placeholder="نص الإشعار" err={errors[k]} label="نص الإشعار" />
                  </div>
                )}
              </div>
            ))}
            <div>
              <label className="lb mt-0">صورة العرض <span className="text-bad">*</span></label>
              <ImageUpload label="ارفع صورة" hint="960×252 · PNG/JPG حتى 3MB" value={image} onChange={setImage} spec={{ maxW: 960, maxH: 252, fit: "cover", format: "jpeg" }} h={96} err={errors.image} testId="promo-image" />
              {image && !image.startsWith("data:") && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className="mt-2 aspect-[960/252] w-full rounded-lg object-cover" />
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="lb mt-0">من <span className="text-bad">*</span></label>
                <DateField label="تاريخ بداية العرض" invalid={!!errors.startsAt} value={startsAt} onChange={setStartsAt} testId="promo-from" />
                <Err msg={errors.startsAt} />
              </div>
              <div>
                <label className="lb mt-0">إلى <span className="text-bad">*</span></label>
                <DateField label="تاريخ نهاية العرض" invalid={!!errors.endsAt} min={startsAt || undefined} value={endsAt} onChange={setEndsAt} testId="promo-to" />
                <Err msg={errors.endsAt} />
              </div>
              <div>
                <label className="lb mt-0">حد الاستخدام لكل عميل (0 = بلا حد)</label>
                <Num value={limitPerMember} onChange={setLimit} />
              </div>
              <div>
                <label className="lb mt-0">أقصى عدد استخدامات إجمالا (0 = بلا حد)</label>
                <Num value={maxUsages} onChange={setMax} />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid max-h-[62vh] gap-5 overflow-y-auto px-5 py-4 md:grid-cols-[1fr_250px]">
            <div className="overflow-hidden rounded-xl border border-line">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className="aspect-[960/252] w-full object-cover" />
              ) : (
                <div className="grid aspect-[960/252] place-items-center bg-canvas text-xs text-mut">صورة العرض</div>
              )}
              <div className="p-3.5">
                <div className="kl">{cardName}</div>
                <b className="text-navy">{name || "اسم العرض"}</b>
                {description && <p className="mt-1 whitespace-pre-line text-sm text-ink">{description}</p>}
                <p className="kl en mt-1.5">{startsAt ? fmtDate(startsAt) : "—"} – {endsAt ? fmtDate(endsAt) : "—"}</p>
                {startsAt && endsAt && <p className="kl">{fmtHijri(startsAt)} – {fmtHijri(endsAt)}</p>}
                {customFields.filter((f) => f.name).length > 0 && (
                  <dl className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
                    {customFields.filter((f) => f.name).map((f, i) => (
                      <div key={i}><dt className="text-mut">{f.name}</dt><dd className="font-semibold">{f.value || "—"}</dd></div>
                    ))}
                  </dl>
                )}
                <p className="kl mt-2">{limitPerMember ? `${limitPerMember} مرة لكل عميل` : "بلا حد لكل عميل"} · {maxUsages ? `حتى ${maxUsages} استخدام` : "بلا حد إجمالي"}</p>
              </div>
            </div>
            <div className="mx-auto">
              <PhoneFrame width={230} wallet={false} bg="linear-gradient(170deg,#1F5A63,#0E3B43)">
                <NotificationPreview brand={brand} text={(pushStart.active && pushStart.text) || "لن يُرسل إشعار عند بداية العرض"} />
              </PhoneFrame>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3.5">
          <button type="button" disabled={busy} onClick={save} className="btn" data-testid="promo-save">{busy ? "جاري الحفظ…" : "حفظ العرض"}</button>
          <button type="button" onClick={onClose} className="btn btn-gh">إلغاء</button>
          {msg && <span className="text-xs text-bad">{msg}</span>}
          <span className="ms-auto text-[11px] text-mut">تُحفظ نصوص الإشعارات ومواعيدها مع العرض.</span>
        </div>
    </Dialog>
  );
}
