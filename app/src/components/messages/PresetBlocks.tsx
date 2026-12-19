"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { NumberInput } from "@/components/ui/NumberInput";
import { savePreset, disableAllPresets } from "@/app/dashboard/messages/actions";
import { BASE_PRESETS, RFM_PRESETS, describeDelay, type PresetDef } from "@/lib/pushRules";
import { MessageField } from "./MessageField";
import { Notice, type Res } from "./RunNow";
import { PreviewSeed, usePreview } from "./Preview";
import { useConfirm } from "@/components/ui/Dialog";

export type PresetState = { key: string; enabled: boolean; message: string; amount: number; saved: boolean };

export function CardPicker({ cards, value }: { cards: { id: string; name: string; status: string }[]; value: string }) {
  const router = useRouter();
  return (
    <select aria-label="البطاقة" value={value} onChange={(e) => router.push(`?card=${e.target.value}`)} className="inp max-w-sm">
      {cards.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
          {c.status !== "active" ? " (تجريبية)" : ""}
        </option>
      ))}
    </select>
  );
}

export function DisableAll({ cardId, anyOn }: { cardId: string; anyOn: boolean }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Res>(null);
  const [confirm, confirmNode] = useConfirm();
  return (
    <div className="flex flex-col items-end">
      {confirmNode}
      <button
        type="button"
        className="btn btn-danger"
        disabled={pending || !anyOn}
        title={anyOn ? "" : "لا توجد إشعارات مفعّلة لهذه البطاقة"}
        onClick={async () => {
          if (await confirm({ title: "تعطيل كل الإشعارات التلقائية", body: "ستتوقف كل الإشعارات التلقائية لهذه البطاقة. يمكنك تفعيل كل إشعار من جديد لاحقًا.", confirmLabel: "تعطيل الكل", tone: "danger" })) start(async () => setRes(await disableAllPresets(cardId)));
        }}
      >
        تعطيل الكل
      </button>
      {!anyOn && <span className="mt-1 text-[11px] text-mut">لا توجد إشعارات مفعّلة حاليًا.</span>}
      <Notice res={res} onClose={() => setRes(null)} />
    </div>
  );
}

function Block({ def, init, cardId, warn, locked = false }: { def: PresetDef; init: PresetState; cardId: string; warn?: string; locked?: boolean }) {
  const [enabled, setEnabled] = useState(init.enabled);
  const [message, setMessage] = useState(init.message);
  const [amount, setAmount] = useState(String(init.amount));
  const [res, setRes] = useState<Res>(null);
  const [pending, start] = useTransition();
  const { setPreview } = usePreview();
  const dirty = message !== init.message || Number(amount) !== init.amount;
  const save = (en: boolean) =>
    start(async () => {
      const r = await savePreset({ cardId, key: def.key, enabled: en, message, amount: Number(amount) });
      setRes(r);
      if (!r.ok) setEnabled(init.enabled);
    });
  const n = Number(amount);
  return (
    <div className={`box mb-2.5 ${enabled ? "border-navy/40" : ""}`} data-testid={`preset-${def.key}`} onFocusCapture={() => setPreview(message, def.title)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <b className="text-[14px] text-navy">{def.title}</b>
          <p className="sub mt-0.5">{def.desc}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`تفعيل ${def.title}`}
          disabled={pending}
          title={locked && !enabled ? "التفعيل يحتاج إلى اشتراك ساري" : undefined}
          onClick={() => {
            setEnabled(!enabled);
            save(!enabled);
          }}
          className="-m-2.5 grid h-11 w-14 shrink-0 place-items-center disabled:opacity-50"
        >
          <span className={`tg ${enabled ? "on" : ""}`} aria-hidden="true" />
        </button>
      </div>
      {warn && <p className="mt-2 rounded-md bg-amber-soft px-2.5 py-1.5 text-xs text-amber-800">{warn}</p>}
      <MessageField value={message} onChange={setMessage} title={def.title} rows={2} label="الرسالة" />
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs text-mut">
          <span className="mb-1 block">{def.direction === "before" ? "قبل الموعد بـ" : "بعد الحدث بـ"}</span>
          <span className="flex items-center gap-1.5">
            <NumberInput min={0} max={def.unit === "days" ? 365 : 720} value={amount} onChange={(e) => setAmount(e.target.value)} className="inp w-24 py-2" aria-label={`المدة ب${def.unit === "days" ? "الأيام" : "الساعات"}`} />
            <span className="text-sm text-ink">{def.unit === "days" ? "أيام" : "ساعات"}</span>
          </span>
        </label>
        <span className="pb-2.5 text-xs text-mut">
          ({Number.isFinite(n) && n >= 0 ? describeDelay({ unit: def.unit, amount: n, direction: def.direction }) : "مدة غير صالحة"})
        </span>
        <span className="flex-1" />
        {dirty && <span className="pb-2.5 text-[11px] text-amber-800">تغييرات غير محفوظة</span>}
        <button type="button" className="btn" disabled={pending} onClick={() => save(enabled)}>
          {pending ? "جاري الحفظ…" : locked ? "حفظ النص · يعمل بعد الاشتراك" : "حفظ"}
        </button>
      </div>
      <Notice res={res} onClose={() => setRes(null)} />
    </div>
  );
}

export function PresetBlocks({ cardId, states, hasBirthday, locked = false }: { cardId: string; states: PresetState[]; hasBirthday: boolean; locked?: boolean }) {
  const st = (k: string) => states.find((s) => s.key === k)!;
  const rfmOn = RFM_PRESETS.filter((d) => st(d.key).enabled).length;
  return (
    <div key={cardId}>
      <PreviewSeed text={st(BASE_PRESETS[0].key).message} title={BASE_PRESETS[0].title} />
      {BASE_PRESETS.map((d) => (
        <Block
          key={d.key}
          def={d}
          init={st(d.key)}
          cardId={cardId}
          locked={locked}
          warn={d.needsBirthday && !hasBirthday ? "نموذج التسجيل في هذه البطاقة لا يحتوي على حقل تاريخ الميلاد: يصل هذا الإشعار فقط لمن سُجّل تاريخ ميلاده من لوحة التحكم أو الاستيراد أو من نموذج بطاقة أخرى. أضف الحقل من محرر البطاقة ← المعلومات ليسجّله العملاء بأنفسهم." : undefined}
        />
      ))}
      <details className="mt-4 rounded-xl border border-line bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4">
          <span>
            <b className="text-[14px] text-navy">تغيّر شريحة RFM</b>
            <span className="sub mt-0.5 block">رسالة عند انتقال العميل إلى كل شريحة من الشرائح التسع (حسب تكرار الزيارة وحداثتها).</span>
          </span>
          <span className="flex items-center gap-2 text-xs text-mut">
            <span className="bd bd-gr">{rfmOn} / {RFM_PRESETS.length} مفعّلة</span>
            <Icon name="chev" size={16} />
          </span>
        </summary>
        <div className="border-t border-line p-3">
          {RFM_PRESETS.map((d) => <Block key={d.key} def={d} init={st(d.key)} cardId={cardId} locked={locked} />)}
        </div>
      </details>
    </div>
  );
}
