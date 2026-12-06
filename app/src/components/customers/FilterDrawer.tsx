"use client";
import { useEffect, useMemo, useState } from "react";
import type { FieldDef, Op, Rule } from "@/lib/segments";
import { Modal } from "./Modal";
import { countRules, saveFilter } from "@/app/dashboard/customers/actions";
import { DateField } from "@/components/ui/DateField";
import { NumberInput } from "@/components/ui/NumberInput";
import { ACTION_FAILED, attempt } from "@/components/ui/States";
import { arCount } from "@/components/dashboard/plural";

export const OP_LABEL: Record<Op, string> = {
  eq: "يساوي",
  neq: "لا يساوي",
  contains: "يحتوي على",
  gt: "أكبر من",
  gte: "أكبر من أو يساوي",
  lt: "أقل من",
  lte: "أقل من أو يساوي",
  empty: "فارغ",
  notEmpty: "غير فارغ",
  before: "قبل",
  after: "بعد",
  inLastDays: "خلال آخر (أيام)",
  inNextDays: "خلال الأيام القادمة",
  in: "أحد القيم",
  birthdayToday: "اليوم",
  birthdayNextDays: "خلال الأيام القادمة",
  birthMonth: "في شهر",
};

const DEFAULT_OPS: Record<FieldDef["type"], Op[]> = {
  text: ["contains", "eq", "neq", "empty", "notEmpty"],
  number: ["gte", "lte", "eq", "gt", "lt"],
  date: ["inLastDays", "before", "after", "eq", "empty", "notEmpty"],
  enum: ["eq", "neq"],
  bool: ["eq"],
};
export const opsFor = (f: FieldDef) => f.ops ?? DEFAULT_OPS[f.type];
const NO_VALUE: Op[] = ["empty", "notEmpty", "birthdayToday"];
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

type Slot = { on: boolean; op: Op; value: string };

export function describeRule(r: Rule, fields: FieldDef[]) {
  const f = fields.find((x) => x.id === r.field);
  const label = f?.label ?? r.field;
  if (NO_VALUE.includes(r.op)) return `${label}: ${OP_LABEL[r.op]}`;
  let v = r.value ?? "";
  if (f?.options) v = v.split(",").map((x) => f.options!.find((o) => o.value === x)?.label ?? x).join("، ");
  if (f?.type === "bool") v = v === "true" ? "نعم" : "لا";
  if (r.op === "birthMonth") v = MONTHS[Number(v) - 1] ?? v;
  if (["inLastDays", "inNextDays", "birthdayNextDays"].includes(r.op)) v = Number.isFinite(Number(v)) && v !== "" ? arCount(Number(v), ["يوم واحد", "يومين", "أيام", "يومًا"]) : v;
  // day ranges read as a sentence: «آخر زيارة خلال آخر 5 أيام»، «تاريخ الميلاد خلال يومين من اليوم»
  if (r.op === "inLastDays") return `${label} خلال آخر ${v}`;
  if (r.op === "inNextDays" || r.op === "birthdayNextDays") return `${label} خلال ${v} من اليوم`;
  return `${label} ${OP_LABEL[r.op]} ${v}`;
}

function valueInput(f: FieldDef, s: Slot, set: (v: string) => void) {
  if (NO_VALUE.includes(s.op)) return null;
  const cls = "inp py-2";
  if (s.op === "birthMonth")
    return (
      <select className={cls} value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)}>
        <option value="">اختر الشهر</option>
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
    );
  if (["inLastDays", "inNextDays", "birthdayNextDays"].includes(s.op))
    return <NumberInput className={cls} min={0} placeholder="عدد الأيام" value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)} />;
  if (f.type === "bool")
    return (
      <select className={cls} value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)}>
        <option value="true">نعم</option>
        <option value="false">لا</option>
      </select>
    );
  if (f.options)
    return (
      <select className={cls} value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)}>
        <option value="">اختر</option>
        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  if (f.type === "date") return <DateField size="sm" label="القيمة" value={s.value} onChange={set} />;
  if (f.type === "number") return <NumberInput className={cls} decimal placeholder="القيمة" value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)} />;
  if (f.id === "birthday") return <input className={`${cls} en`} placeholder="يوم/شهر مثل 14/03" value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)} />;
  return <input className={cls} placeholder="القيمة" value={s.value} aria-label={`قيمة ${f.label}`} onChange={(e) => set(e.target.value)} />;
}

export function FilterDrawer({
  open,
  onClose,
  fields,
  initial,
  onApply,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  fields: FieldDef[];
  initial: Rule[];
  onApply: (rules: Rule[]) => void;
  onSaved: (id: string, kind: "filter" | "segment") => void;
}) {
  const fresh = () =>
    Object.fromEntries(
      fields.map((f) => {
        const r = initial.find((x) => x.field === f.id);
        const op = r?.op ?? opsFor(f)[0];
        return [f.id, { on: !!r, op, value: r?.value ?? (f.type === "bool" ? "true" : "") }];
      }),
    ) as Record<string, Slot>;
  const [slots, setSlots] = useState<Record<string, Slot>>(fresh);
  const [count, setCount] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // reset the form each time the drawer opens (state adjusted during render, not in an effect)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSlots(fresh());
      setErr("");
    }
  }

  const rules = useMemo<Rule[]>(
    () =>
      fields
        .filter((f) => slots[f.id]?.on && (NO_VALUE.includes(slots[f.id].op) || slots[f.id].value !== ""))
        .map((f) => ({ field: f.id, op: slots[f.id].op, ...(NO_VALUE.includes(slots[f.id].op) ? {} : { value: slots[f.id].value }) })),
    [slots, fields],
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => countRules(rules).then((n) => alive && setCount(n)).catch(() => alive && setCount(null)), 250);
    return () => { alive = false; clearTimeout(t); };
  }, [rules, open]);

  const upd = (id: string, p: Partial<Slot>) => setSlots((s) => ({ ...s, [id]: { ...s[id], ...p } }));
  const incomplete = fields.filter((f) => slots[f.id]?.on && !NO_VALUE.includes(slots[f.id].op) && slots[f.id].value === "").map((f) => f.label);

  async function save(kind: "filter" | "segment") {
    setErr("");
    if (!name.trim()) return setErr("أدخل اسمًا للفلتر أو الشريحة");
    if (!rules.length) return setErr("فعّل شرطًا واحدًا على الأقل وأدخل قيمته");
    setBusy(true);
    const r = await attempt(saveFilter(name, kind, rules));
    setBusy(false);
    if (!r) return setErr(ACTION_FAILED);
    if ("error" in r && r.error) return setErr(r.error);
    if ("id" in r && r.id) { setName(""); onSaved(r.id, kind); }
  }

  return (
    <Modal open={open} onClose={onClose} title="تصفية العملاء" side="drawer" width={460}>
      <p className="sub mb-3">فعّل الشروط التي تريدها؛ يجب أن تنطبق كلها على العميل.</p>
      <div className="space-y-2" data-testid="drawer-fields">
        {fields.map((f) => {
          const s = slots[f.id];
          if (!s) return null;
          return (
            <div key={f.id} className={`rounded-xl border px-3 py-2 transition ${s.on ? "border-navy bg-surface" : "border-line"}`}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm md:min-h-7">
                <input type="checkbox" checked={s.on} onChange={(e) => upd(f.id, { on: e.target.checked })} className="h-4 w-4 accent-[#0E3B43]" />
                <span className={s.on ? "font-semibold text-navy" : ""}>{f.label}</span>
              </label>
              {s.on && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <select className="inp py-2" value={s.op} onChange={(e) => upd(f.id, { op: e.target.value as Op })} aria-label={`شرط ${f.label}`}>
                    {opsFor(f).map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
                  </select>
                  {valueInput(f, s, (v) => upd(f.id, { value: v }))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="sticky bottom-0 -mx-5 mt-4 border-t border-line bg-white px-5 pb-[max(4px,env(safe-area-inset-bottom))] pt-3">
        <div className="mb-2 text-sm">
          <span aria-live="polite">{count === null ? <span className="text-mut">جاري العدّ…</span> : <span>يطابق <b className="text-navy">{count}</b> عميل</span>}</span>
          {incomplete.length > 0 && <span className="ms-2 text-xs text-amber-700">أدخل قيمة: {incomplete.join("، ")}</span>}
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn flex-1" onClick={() => onApply(rules)}>تطبيق</button>
          <button type="button" className="btn btn-gh" onClick={() => { setSlots(Object.fromEntries(fields.map((f) => [f.id, { on: false, op: opsFor(f)[0], value: f.type === "bool" ? "true" : "" }]))); onApply([]); }}>مسح</button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <input className="inp col-span-2 py-2" placeholder="اسم الفلتر أو الشريحة" aria-label="اسم الفلتر أو الشريحة" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="button" disabled={busy} className="btn btn-white" onClick={() => save("filter")}>حفظ كفلتر</button>
          <button type="button" disabled={busy} className="btn btn-white" onClick={() => save("segment")}>حفظ كشريحة</button>
        </div>
        {err && <p className="mt-2 text-xs text-bad" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}
