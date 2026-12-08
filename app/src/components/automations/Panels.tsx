"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { AIcon, TONE } from "./icons";
import {
  ACTIONS, COND_FIELDS, OPS_BY_TYPE, OP_LABEL, PLACEHOLDERS, TRIGGERS, condField, defOf, unknownPlaceholders,
  type Cfg, type Def, type Field, type StepKind,
} from "./model";
import type { StepData } from "./StepNode";
import { DateField, TimeField } from "@/components/ui/DateField";
import { sourceLabel } from "@/lib/sources";
import { NumberInput } from "@/components/ui/NumberInput";
import { TAP, useDialog } from "./ui";

/* ---------------- catalog drawer (triggers / actions) ---------------- */
export function CatalogDrawer({ kind, onPick, onClose, subtitle }: { kind: StepKind; onPick: (type: string) => void; onClose: () => void; subtitle?: string }) {
  const [q, setQ] = useState("");
  const list = (kind === "trigger" ? TRIGGERS : ACTIONS).filter((d) => !q.trim() || `${d.label} ${d.desc}`.includes(q.trim()));
  // phones: no autofocus on the search box (the keyboard would cover the list)
  const ref = useDialog<HTMLDivElement>(onClose, { initial: typeof window !== "undefined" && window.innerWidth < 768 ? undefined : "input" });
  const hid = useId();
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby={hid} dir="rtl" className="absolute inset-y-0 left-0 z-20 flex w-[360px] max-w-full flex-col border-e border-line bg-white shadow-2xl outline-none" data-testid="catalog">
      <div className="flex items-start justify-between gap-2 border-b border-line p-4">
        <div>
          <h2 className="h2" id={hid}>{kind === "trigger" ? "اختر المحفز" : "أضف خطوة"}</h2>
          <p className="sub">{subtitle ?? (kind === "trigger" ? "الحدث الذي يبدأ تشغيل هذه الأتمتة" : "ما الذي يحدث في هذه المرحلة من المسار؟")}</p>
        </div>
        <button onClick={onClose} aria-label="إغلاق القائمة" className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-mut hover:bg-canvas ${TAP}`}><Icon name="x" size={16} /></button>
      </div>
      <div className="p-3 pb-0">
        <label className="flex items-center gap-2 rounded-md border border-line px-3 text-mut">
          <Icon name="search" size={15} />
          <input aria-label={kind === "trigger" ? "بحث في المحفزات" : "بحث في الخطوات"} value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث" className="w-full bg-transparent py-2 text-sm text-ink outline-none max-md:min-h-11" />
        </label>
      </div>
      <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {list.length === 0 && <p className="py-8 text-center text-xs text-mut">لا توجد نتائج</p>}
        {list.map((d) => (
          <button key={d.type} onClick={() => onPick(d.type)} className="flex w-full items-center gap-3 rounded-xl border border-line p-2.5 text-start transition hover:border-navy hover:bg-surface" data-testid={`pick-${d.type}`}>
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${kind === "trigger" ? TONE.amber : TONE[d.tone]}`}><AIcon name={d.icon} size={17} /></span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-navy">{d.label}</span>
              <span className="block text-[11.5px] leading-snug text-mut">{d.desc}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- placeholder-aware text input ---------------- */
function PlaceholderInput({ value, onChange, multiline, id, invalid }: { value: string; onChange: (v: string) => void; multiline?: boolean; id: string; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const bad = unknownPlaceholders(value);
  const insert = (key: string) => {
    const el = ref.current;
    const token = `{${key}}`;
    const s = el?.selectionStart ?? value.length;
    const e = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, s) + token + value.slice(e));
    setOpen(false);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(s + token.length, s + token.length); });
  };
  const cls = `inp ${invalid || bad.length ? "border-bad focus:border-bad focus:ring-bad/10" : ""}`;
  return (
    <div>
      {multiline ? (
        <textarea id={id} ref={ref} rows={6} className={`${cls} leading-relaxed`} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} ref={ref} className={cls} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      <div className="relative mt-1 flex items-start justify-between gap-2">
        <div className="min-w-0 text-[11px]">
          {bad.length > 0 && <span className="text-bad">متغير غير معروف: {bad.map((b) => `{${b}}`).join("، ")}</span>}
        </div>
        <button type="button" className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-info hover:bg-canvas ${TAP}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
          + إدراج متغير
        </button>
        {open && (
          <div className="absolute end-0 top-6 z-30 w-60 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-xl" role="menu" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setOpen(false); ref.current?.focus(); } }}>
            {PLACEHOLDERS.map((p) => (
              <button key={p.key} type="button" role="menuitem" onClick={() => insert(p.key)} className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-start text-xs hover:bg-canvas max-md:min-h-11">
                <span>{p.label}</span>
                <code className="en text-[10.5px] text-mut">{`{${p.key}}`}</code>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- step side panel ---------------- */
export type PanelProps = {
  id: string;
  data: StepData;
  issues: string[];
  cards: { id: string; name: string; type: string }[];
  segments: string[];
  webhookUrl: string;
  onChange: (patch: Cfg, key: string) => void;
  onToggle: () => void;
  onDelete: () => void;
  onAddAfter: () => void;
  /** start tap-to-connect from this step (conditions: one side) */
  onLink: (branch?: "yes" | "no") => void;
  onClose: () => void;
};

export function StepPanel({ id, data, issues, cards, segments, webhookUrl, onChange, onToggle, onDelete, onAddAfter, onLink, onClose }: PanelProps) {
  const def = defOf(data) as Def | undefined;
  const ref = useDialog<HTMLDivElement>(onClose);
  const hid = useId();
  const c = data.config;
  const [copied, setCopied] = useState(false);
  const cf = condField(c.field);
  const fields = useMemo(() => (def?.fields ?? []).filter((f) => !f.show || f.show(c)), [def, c]);
  if (!def) return null; // (hooks above run on every render)
  const set = (key: string, v: string | number | boolean | undefined) => onChange({ [key]: v }, key);
  const fid = (f: Field) => `f-${id}-${f.key}`;
  const missing = (f: Field) => f.required && (c[f.key] === undefined || String(c[f.key]).trim() === "");

  const renderField = (f: Field) => {
    const v = c[f.key];
    const sv = v === undefined || v === null ? "" : String(v);
    const invalid = missing(f);
    const inpCls = `inp ${invalid ? "border-amber" : ""}`;
    switch (f.type) {
      case "text":
      case "textarea":
        return f.placeholders ? (
          <PlaceholderInput id={fid(f)} value={sv} multiline={f.type === "textarea"} invalid={invalid} onChange={(x) => set(f.key, x)} />
        ) : f.type === "textarea" ? (
          <textarea id={fid(f)} rows={5} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)} />
        ) : (
          <input id={fid(f)} className={inpCls} dir={f.url ? "ltr" : undefined} value={sv} onChange={(e) => set(f.key, e.target.value)} />
        );
      case "number":
        return <NumberInput id={fid(f)} min={f.min} className={inpCls} value={sv ?? ""} onChange={(e) => set(f.key, e.target.value === "" ? undefined : Number(e.target.value))} />;
      case "time":
        return <TimeField label={f.label} invalid={invalid} value={String(sv ?? "")} onChange={(v) => set(f.key, v)} />;
      case "date":
        return <DateField id={fid(f)} label={f.label} invalid={invalid} value={String(sv ?? "")} onChange={(v) => set(f.key, v)} />;
      case "select":
        return (
          <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)}>
            {!sv && <option value="">— اختر —</option>}
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        );
      case "card":
        return (
          <select id={fid(f)} className="inp" value={sv} onChange={(e) => set(f.key, e.target.value || undefined)}>
            <option value="">كل البطاقات</option>
            {cards.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        );
      case "segment":
        return (
          <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)}>
            <option value="">— اختر الشريحة —</option>
            {segments.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        );
      case "webhook":
        return (
          <div>
            <div className="flex gap-1.5">
              <input id={fid(f)} readOnly dir="ltr" className="inp font-mono text-[11.5px]" value={webhookUrl} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="btn btn-white shrink-0 px-3" onClick={async () => { try { await navigator.clipboard.writeText(webhookUrl); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* manual copy */ } }}>
                {copied ? "نُسخ" : "نسخ"}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-mut">
              أرسل طلب POST بصيغة JSON يحدد العميل بأحد الحقول: <code className="en">customerId</code> أو <code className="en">serial</code> أو <code className="en">phone</code> أو <code className="en">email</code>. يبدأ التشغيل فورًا إذا كانت الأتمتة مفعّلة.
            </p>
            <pre dir="ltr" className="mt-1.5 overflow-x-auto rounded-lg bg-navy p-2.5 text-[10.5px] leading-relaxed text-slate-200">{`curl -X POST ${webhookUrl} \\\n  -H "content-type: application/json" \\\n  -d '{"phone":"05XXXXXXXX"}'`}</pre>
          </div>
        );
      case "condField":
        return (
          <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => {
            const nf = condField(e.target.value);
            const op = nf ? OPS_BY_TYPE[nf.type][0] : undefined;
            onChange({ field: e.target.value, op, value: nf?.type === "bool" ? "true" : nf?.type === "enum" ? nf.options?.[0]?.value : undefined }, "field");
          }}>
            {!sv && <option value="">— اختر الحقل —</option>}
            {COND_FIELDS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        );
      case "condOp":
        return (
          <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)} disabled={!cf}>
            {!cf && <option value="">اختر الحقل أولا</option>}
            {cf && !sv && <option value="">— اختر —</option>}
            {cf && OPS_BY_TYPE[cf.type].map((o) => <option key={o} value={o}>{cf.type === "bool" ? "هو" : OP_LABEL[o]}</option>)}
          </select>
        );
      case "condValue": {
        if (!cf) return <input id={fid(f)} className="inp" disabled value="" placeholder="اختر الحقل أولا" />;
        if (cf.type === "bool")
          return (
            <select id={fid(f)} className={inpCls} value={sv || "true"} onChange={(e) => set(f.key, e.target.value)}>
              <option value="true">نعم — {cf.label}</option>
              <option value="false">لا — {cf.no ?? `ليس: ${cf.label}`}</option>
            </select>
          );
        if (cf.type === "enum")
          return (
            <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)}>
              {cf.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          );
        if (cf.id === "rfm")
          return (
            <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)}>
              <option value="">— اختر الشريحة —</option>
              {segments.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          );
        if (cf.options)
          return (
            <select id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)}>
              <option value="">— اختر —</option>
              {sv && !cf.options.some((o) => o.value === sv) && <option value={sv}>{cf.id === "utmSource" ? sourceLabel(sv) : sv}</option>}
              {cf.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          );
        if (cf.type === "date" && c.op !== "inLastDays") return <DateField id={fid(f)} label={f.label} invalid={invalid} value={String(sv ?? "")} onChange={(v) => set(f.key, v)} />;
        if (cf.type === "number" || c.op === "inLastDays") return <NumberInput id={fid(f)} decimal={c.op !== "inLastDays"} className={inpCls} value={sv ?? ""} onChange={(e) => set(f.key, e.target.value)} />;
        return <input id={fid(f)} className={inpCls} value={sv} onChange={(e) => set(f.key, e.target.value)} />;
      }
    }
  };

  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby={hid} dir="rtl" className="absolute inset-y-0 right-0 z-20 flex w-[380px] max-w-full flex-col border-s border-line bg-white shadow-2xl outline-none" data-testid="step-panel">
      <div className="flex items-start gap-3 border-b border-line p-4">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${data.kind === "trigger" ? TONE.amber : TONE[def.tone]}`}><AIcon name={def.icon} size={18} /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold text-mut">{data.kind === "trigger" ? "محفز" : "خطوة"}</div>
          <h2 className="h2" id={hid}>{def.label}</h2>
          <p className="sub">{def.desc}</p>
        </div>
        <button onClick={onClose} aria-label="إغلاق اللوحة" className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-mut hover:bg-canvas ${TAP}`}><Icon name="x" size={16} /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 pt-1">
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2.5 text-sm">
          <span>{data.enabled ? "الخطوة مفعّلة" : "الخطوة معطّلة — سيتم تجاوزها"}</span>
          <button type="button" role="switch" aria-checked={data.enabled} aria-label="تفعيل الخطوة" className={`grid place-items-center ${TAP}`} onClick={onToggle}><span className={`tg ${data.enabled ? "on" : ""}`} /></button>
        </div>
        {issues.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber/40 bg-amber-soft p-3 text-xs text-amber-800">
            <div className="mb-1 flex items-center gap-1.5 font-semibold"><AIcon name="warn" size={13} strokeWidth={2} />حقول مطلوبة</div>
            <ul className="list-disc space-y-0.5 ps-4">{issues.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
        {fields.length === 0 && <p className="mt-4 rounded-xl bg-surface p-3 text-xs text-mut">لا توجد إعدادات إضافية لهذا المحفز.</p>}
        {fields.map((f) => (
          <div key={f.key}>
            <label className="lb" htmlFor={fid(f)}>
              {f.label}
              {f.required && <span className="text-bad"> *</span>}
            </label>
            {renderField(f)}
            {f.hint && <p className="mt-1 text-[11px] text-mut">{f.hint}</p>}
          </div>
        ))}
        {data.kind === "action" && (data.type === "email" || data.type === "sms" || data.type === "push") && (
          <p className="mt-4 rounded-xl bg-surface p-3 text-[11px] leading-relaxed text-mut">{data.type === "push" ? "يصل الإشعار إلى أجهزة العملاء الذين فعّلوا الإشعارات من بطاقتهم، ويظهر في سجل الإرسال." : "تُسجَّل الرسالة في سجل الإرسال، ولا تُرسل إلى العميل قبل ربط مزوّد الإرسال من «الحملات»."}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line p-3">
        <button className={`btn btn-white flex-1 ${TAP}`} onClick={onAddAfter}><Icon name="plus" size={15} />إضافة خطوة بعدها</button>
        {data.type === "condition" ? (
          <>
            <button className={`btn btn-white ${TAP}`} onClick={() => onLink("yes")} title="اضغط بعدها على الخطوة الهدف">ربط «نعم»</button>
            <button className={`btn btn-white ${TAP}`} onClick={() => onLink("no")} title="اضغط بعدها على الخطوة الهدف">ربط «لا»</button>
          </>
        ) : (
          <button className={`btn btn-white ${TAP}`} onClick={() => onLink()} title="اضغط بعدها على الخطوة الهدف" data-testid="panel-link">ربط بخطوة</button>
        )}
        <button className={`btn btn-danger ${TAP}`} onClick={onDelete}><Icon name="trash" size={15} />حذف</button>
      </div>
    </div>
  );
}
