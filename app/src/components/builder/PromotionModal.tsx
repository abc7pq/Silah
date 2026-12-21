"use client";
import { TEAL_PANEL } from "@/lib/easeGradient";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { NotificationPreview, PhoneFrame } from "@/components/WalletPass";
import type { PromotionConfig } from "@/lib/cardApi";
import { fixTanween, fmtDate, promoPushAt } from "@/lib/cardModel";
import { fmtHijri, isoDay, nextOccurrence, OCCASIONS, type Occasion } from "@/lib/hijri";
import { EText, Err, Tg, errA11y, errCls } from "./ui";
import { DateField, formatIsoDmy } from "@/components/ui/DateField";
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
  const [pushStart, setPushStart] = useState({ at: "", text: "", active: false });
  const [pushEnd, setPushEnd] = useState({ at: "", text: "", active: false });
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [occasion, setOccasion] = useState<Occasion["key"] | null>(null);

  /** Saudi occasion preset: name, wording, the next Umm al-Qura / calendar window and both notifications. */
  function applyOccasion(o: Occasion) {
    const w = nextOccurrence(o);
    const from = isoDay(w.start);
    const to = isoDay(w.end);
    setOccasion(o.key);
    setName(o.title);
    setDescription(o.description);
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
    // a push left without a time goes out at 09:00 of the first day / 17:00 of the last (round 34, L10); the server
    // applies the same default, so the stored time never depends on this client
    const start = { ...pushStart, at: promoPushAt("start", pushStart.at, startsAt) };
    const end = { ...pushEnd, at: promoPushAt("end", pushEnd.at, endsAt) };
    setPushStart(start);
    setPushEnd(end);
    const r = await fetch(`/api/cards/${cardId}/promotions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: fixTanween(JSON.stringify({ name, description, pushStart: start, pushEnd: end, startsAt, endsAt: endsAt ? `${endsAt}T23:59:59` : "" })),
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
          <div className="max-h-[62svh] space-y-3 overflow-y-auto px-5 py-4">
            <div>
              <div className="kl mb-1.5">مناسبة سعودية جاهزة: تملأ الاسم والتواريخ القادمة (بتقويم أم القرى) وإشعاري البداية والنهاية، وتعدّل ما تشاء بعدها.</div>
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
              <label className="lb mt-0" htmlFor="promo-name">اسم العرض <span className="text-bad" aria-hidden="true">*</span><span className="sr-only">(إلزامي)</span></label>
              <input id="promo-name" className={`inp ${errCls(errors.name)}`} {...errA11y(errors.name, "promo-name-err")} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أختام مضاعفة نهاية الأسبوع" data-testid="promo-name" />
              <Err msg={errors.name} id="promo-name-err" />
            </div>
            <div>
              <label className="lb mt-0">الوصف (لك فقط، لا يظهر للعميل)</label>
              <EText multiline rows={2} value={description} onChange={setDescription} label="الوصف" />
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
                    <div>
                      <DateField withTime label="موعد الإرسال" value={v.at} onChange={(at) => set({ ...v, at })} />
                      {/* an empty time follows the promotion's dates until save, when 09:00 / 17:00 of that day is stored (round 34, L10) */}
                      {!v.at && <p className="kl mt-1">إن تركته فارغًا يُرسل الساعة <span className="en">{k === "pushStart" ? "09:00" : "17:00"}</span> من {k === "pushStart" ? "أول يوم في العرض" : "آخر يوم في العرض"}.</p>}
                    </div>
                    <EText value={v.text} onChange={(t) => set({ ...v, text: t })} placeholder="نص الإشعار" err={errors[k]} label="نص الإشعار" />
                  </div>
                )}
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="lb mt-0">من <span className="text-bad" aria-hidden="true">*</span><span className="sr-only">(إلزامي)</span></label>
                <DateField label="تاريخ بداية العرض" invalid={!!errors.startsAt} value={startsAt} onChange={setStartsAt} testId="promo-from" />
                <Err msg={errors.startsAt} />
              </div>
              <div>
                <label className="lb mt-0">إلى <span className="text-bad" aria-hidden="true">*</span><span className="sr-only">(إلزامي)</span></label>
                <DateField label="تاريخ نهاية العرض" invalid={!!errors.endsAt} min={startsAt || undefined} value={endsAt} onChange={setEndsAt} testId="promo-to" />
                <Err msg={errors.endsAt} />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid max-h-[62svh] gap-5 overflow-y-auto px-5 py-4 md:grid-cols-[1fr_250px]">
            <div className="rounded-xl border border-line p-3.5" data-testid="promo-summary">
              <div className="kl">{cardName}</div>
              <b className="text-navy">{name || "اسم العرض"}</b>
              <p className="kl en mt-1.5">{startsAt ? fmtDate(startsAt) : "—"} – {endsAt ? fmtDate(endsAt) : "—"}</p>
              {startsAt && endsAt && <p className="kl">{fmtHijri(startsAt)} – {fmtHijri(endsAt)}</p>}
              {/* the send times as they will be stored: the typed time, else 09:00 of the first day / 17:00 of the last (L10) */}
              {(pushStart.active || pushEnd.active) && (
                <ul className="mt-2 grid gap-0.5 text-xs text-mut" data-testid="promo-push-times">
                  {pushStart.active && <li>إشعار البداية: <span className="en">{formatIsoDmy(promoPushAt("start", pushStart.at, startsAt)) || "—"}</span></li>}
                  {pushEnd.active && <li>إشعار النهاية: <span className="en">{formatIsoDmy(promoPushAt("end", pushEnd.at, endsAt)) || "—"}</span></li>}
                </ul>
              )}
              <p className="mt-3 text-sm leading-7 text-ink">
                ما يصل إلى العميل: إشعار البداية وإشعار النهاية على شاشة قفله فقط، ولا يظهر العرض على البطاقة نفسها. طبّق العرض عند الكاشير
                (مثلا أضف الختم الإضافي من الماسح).
              </p>
            </div>
            <div className="mx-auto">
              <PhoneFrame width={230} wallet={false} bg={TEAL_PANEL}>
                <NotificationPreview
                  brand={brand}
                  when="بداية العرض"
                  text={(pushStart.active && pushStart.text) || "لن يُرسل إشعار عند بداية العرض"}
                  also={[{ when: "نهاية العرض", text: (pushEnd.active && pushEnd.text) || "لن يُرسل إشعار عند نهاية العرض" }]}
                />
              </PhoneFrame>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3.5">
          <button type="button" disabled={busy} onClick={save} className="btn" data-testid="promo-save">{busy ? "جاري الحفظ…" : "حفظ العرض"}</button>
          <button type="button" onClick={onClose} className="btn btn-gh">إلغاء</button>
          {msg && <span className="text-xs text-bad" role="alert">{msg}</span>}
          <span className="ms-auto text-[11px] text-mut">تُحفظ نصوص الإشعارات ومواعيدها مع العرض.</span>
        </div>
    </Dialog>
  );
}
