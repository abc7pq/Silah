"use client";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { NumberInput } from "@/components/ui/NumberInput";
import { saveCustomRule, toggleRule, deleteRule } from "@/app/dashboard/messages/actions";
import { CUSTOM_TRIGGERS, RFM_SEGMENTS, describeDelay, triggerLabel, type RuleConfig } from "@/lib/pushRules";
import { MessageField } from "./MessageField";
import { Notice, type Res } from "./RunNow";
import { PreviewSeed, usePreview } from "./Preview";
import { useConfirm } from "@/components/ui/Dialog";

export type CustomRuleRow = { id: string; name: string; trigger: string; message: string; enabled: boolean; config: RuleConfig };
type CardLite = { id: string; name: string; status: string };

type Draft = { id?: string; name: string; trigger: string; message: string; amount: string; unit: "hours" | "days"; direction: "after" | "before"; threshold: string; segment: string; cardIds: string[] };

const blank = (cards: CardLite[]): Draft => ({
  name: "", trigger: "", message: "", amount: "1", unit: "hours", direction: "after", threshold: "", segment: RFM_SEGMENTS[0],
  cardIds: cards.filter((c) => c.status === "active").map((c) => c.id).slice(0, 1),
});

export function CustomRules({ cards, rules }: { cards: CardLite[]; rules: CustomRuleRow[] }) {
  const [d, setD] = useState<Draft>(() => blank(cards));
  const [res, setRes] = useState<Res>(null);
  const [listRes, setListRes] = useState<Res>(null);
  const [pending, start] = useTransition();
  const [confirm, confirmNode] = useConfirm();
  const { setPreview } = usePreview();
  const t = CUSTOM_TRIGGERS.find((x) => x.id === d.trigger);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const cardName = (id: string) => cards.find((c) => c.id === id)?.name ?? "بطاقة محذوفة";

  const reason = !d.trigger
    ? "اختر الحدث الذي يبدأ الإشعار."
    : !d.name.trim()
      ? "اكتب اسمًا للقاعدة."
      : t?.threshold && !(Number(d.threshold) >= 1)
        ? `حدد ${t.threshold}.`
        : d.cardIds.length === 0
          ? "اختر بطاقة واحدة على الأقل."
          : !d.message.trim()
            ? "اكتب نص الرسالة."
            : "";

  const submit = () =>
    start(async () => {
      const r = await saveCustomRule({
        id: d.id, name: d.name, trigger: d.trigger, message: d.message, amount: Number(d.amount), unit: d.unit, direction: d.direction,
        threshold: t?.threshold ? Number(d.threshold) : null, segment: t?.segment ? d.segment : undefined, cardIds: d.cardIds,
      });
      setRes(r);
      if (r.ok) {
        setD(blank(cards));
        setPreview("", "");
      }
    });

  const edit = (r: CustomRuleRow) => {
    setD({
      id: r.id, name: r.name, trigger: r.trigger, message: r.message, amount: String(r.config.amount), unit: r.config.unit, direction: r.config.direction ?? "after",
      threshold: r.config.threshold ? String(r.config.threshold) : "", segment: r.config.segment ?? RFM_SEGMENTS[0], cardIds: r.config.cardIds ?? [],
    });
    setPreview(r.message, r.name);
    setRes(null);
    document.getElementById("rule-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <PreviewSeed text={rules[0]?.message ?? ""} title={rules[0]?.name ?? ""} />
      <section id="rule-form" className="box scroll-mt-4" data-testid="custom-rule-form">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="h2">{d.id ? "تعديل القاعدة" : "إضافة إشعار تلقائي"}</h2>
            <p className="sub mt-0.5">اختر الحدث وموعد الإرسال والبطاقات، ثم اكتب الرسالة.</p>
          </div>
          {d.id && (
            <button type="button" className="btn btn-white py-1.5 text-xs" onClick={() => { setD(blank(cards)); setRes(null); }}>
              إلغاء التعديل
            </button>
          )}
        </div>

        <label className="lb" htmlFor="rule-trigger">الحدث الذي يبدأ الإشعار *</label>
        <select id="rule-trigger" value={d.trigger} onChange={(e) => {
          const nt = CUSTOM_TRIGGERS.find((x) => x.id === e.target.value);
          set({ trigger: e.target.value, direction: nt?.before ? d.direction : "after", name: d.name || nt?.label || "" });
        }} className={`inp ${d.trigger ? "" : "border-navy"}`}>
          <option value="">اختر الحدث…</option>
          {CUSTOM_TRIGGERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
        {t?.hint && <p className="sub">{t.hint}</p>}

        {d.trigger && (
          <>
            <label className="lb" htmlFor="rule-name">اسم القاعدة *</label>
            <input id="rule-name" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} className="inp" placeholder="مثال: تهنئة عند 5 أختام" />

            {t?.segment && (
              <>
                <label className="lb" htmlFor="rule-seg">الشريحة *</label>
                <select id="rule-seg" value={d.segment} onChange={(e) => set({ segment: e.target.value })} className="inp">
                  {RFM_SEGMENTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </>
            )}
            {t?.threshold && (
              <>
                <label className="lb" htmlFor="rule-th">{t.threshold} *</label>
                <NumberInput id="rule-th" min={1} value={d.threshold} onChange={(e) => set({ threshold: e.target.value })} className="inp max-w-[160px]" placeholder="مثال: 5" />
                <p className="sub">{t.id === "stamps_reached" ? "يُرسل مرة في كل دورة أختام عندما يصل العميل إلى هذا العدد." : t.id === "bonuses_reached" ? "يُرسل في كل مرة يتجاوز فيها رصيد النقاط هذا العدد (قد يتكرر بعد الصرف)." : "يُرسل مرة واحدة عندما يصل العميل إلى هذا العدد."}</p>
              </>
            )}

            <label className="lb">متى يُرسل</label>
            <div className="flex flex-wrap items-center gap-2">
              <NumberInput min={0} aria-label="المدة" value={d.amount} onChange={(e) => set({ amount: e.target.value })} className="inp w-24" />
              <select aria-label="الوحدة" value={d.unit} onChange={(e) => set({ unit: e.target.value as Draft["unit"] })} className="inp w-28">
                <option value="hours">ساعات</option>
                <option value="days">أيام</option>
              </select>
              <select aria-label="قبل أو بعد" value={d.direction} onChange={(e) => set({ direction: e.target.value as Draft["direction"] })} className="inp w-32" disabled={!t?.before} title={t?.before ? "" : "هذا الحدث يقع لحظة حدوثه، فالإرسال يكون بعده فقط"}>
                <option value="after">بعد الحدث</option>
                <option value="before">قبل الحدث</option>
              </select>
              <span className="text-xs text-mut">({Number(d.amount) >= 0 ? describeDelay({ unit: d.unit, amount: Number(d.amount), direction: d.direction }) : "مدة غير صالحة"})</span>
            </div>
            {!t?.before && <p className="sub">«قبل» متاحة فقط للأحداث ذات الموعد المسبق (انتهاء الصلاحية واقتراب انتهاء الأختام أو النقاط).</p>}

            <label className="lb">البطاقات *</label>
            <div className="flex flex-wrap gap-2">
              {cards.map((c) => {
                const on = d.cardIds.includes(c.id);
                return (
                  <button key={c.id} type="button" aria-pressed={on} onClick={() => set({ cardIds: on ? d.cardIds.filter((x) => x !== c.id) : [...d.cardIds, c.id] })} className={`chip ${on ? "chip-on" : ""}`}>
                    {on && <Icon name="check" size={12} />}
                    {c.name}
                    {c.status !== "active" && <span className={on ? "text-amber" : "text-amber-700"}>(تجريبية)</span>}
                  </button>
                );
              })}
            </div>

            <MessageField id="rule-msg" value={d.message} onChange={(v) => set({ message: v })} title={d.name} />

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-am" disabled={pending || !!reason} onClick={submit}>
                {pending ? "جاري الحفظ…" : d.id ? "حفظ التعديلات" : "حفظ القاعدة"}
              </button>
              {reason && <span className="text-xs text-mut">{reason}</span>}
            </div>
          </>
        )}
        {!d.trigger && <p className="sub">اختر حدثًا لتظهر بقية الإعدادات.</p>}
        <Notice res={res} onClose={() => setRes(null)} />
      </section>

      <section className="box mt-3.5" data-testid="custom-rules-list">
        {confirmNode}
        <h2 className="h2 mb-2">القواعد المحفوظة ({rules.length})</h2>
        <Notice res={listRes} onClose={() => setListRes(null)} />
        {rules.length === 0 && <p className="py-8 text-center text-sm text-mut">لا توجد قواعد مخصصة بعد — أضف أول قاعدة من الأعلى.</p>}
        <ul className="divide-y divide-line">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-navy">{r.name || triggerLabel(r.trigger)}</b>
                  <span className={`bd ${r.enabled ? "bd-ok" : "bd-gr"}`}>{r.enabled ? "مفعّلة" : "متوقفة"}</span>
                </div>
                <div className="mt-0.5 text-xs text-mut">
                  {triggerLabel(r.trigger)}
                  {r.config.segment ? ` «${r.config.segment}»` : ""}
                  {r.config.threshold ? ` (${r.config.threshold})` : ""} · {describeDelay(r.config)} · {(r.config.cardIds ?? []).map(cardName).join("، ") || "—"}
                </div>
                <p className="mt-1 line-clamp-2 text-[13px] text-ink">{r.message}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" role="switch" aria-checked={r.enabled} aria-label={`تفعيل ${r.name}`} disabled={pending} onClick={() => start(async () => setListRes(await toggleRule(r.id)))} className="grid h-8 w-11 place-items-center rounded-md max-md:h-11">
                  <span className={`tg ${r.enabled ? "on" : ""}`} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => edit(r)} className="grid h-8 w-8 place-items-center rounded-lg max-md:h-11 max-md:w-11 text-mut hover:bg-canvas hover:text-navy" aria-label={`تعديل ${r.name}`}>
                  <Icon name="edit" size={15} />
                </button>
                <button type="button" onClick={async () => { if (await confirm({ title: "حذف القاعدة", body: `ستُحذف القاعدة «${r.name}» ولن تُرسل إشعاراتها بعد الآن.`, confirmLabel: "حذف", tone: "danger" })) start(async () => setListRes(await deleteRule(r.id))); }} className="grid h-8 w-8 place-items-center rounded-lg max-md:h-11 max-md:w-11 text-mut hover:bg-bad-soft hover:text-bad" aria-label={`حذف ${r.name}`}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
