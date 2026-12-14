"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { NumberInput } from "@/components/ui/NumberInput";
import { OPS_BY_TYPE, OP_LABEL, NO_VALUE, isComplete, type FieldLite, type RuleLite } from "./ops";
import { DateField } from "@/components/ui/DateField";
import { sourceLabel } from "@/lib/sources";

export type ExtraOptions = Record<string, { value: string; label: string }[]>;

/** Segment rule builder: field (from segments FIELDS) + operator + value; all rules are combined with AND. */
export function RuleBuilder({
  fields,
  rules,
  onChange,
  extra = {},
}: {
  fields: FieldLite[];
  rules: RuleLite[];
  onChange: (r: RuleLite[]) => void;
  extra?: ExtraOptions;
}) {
  const upd = (i: number, patch: Partial<RuleLite>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => onChange([...rules, { field: "visits", op: "gte", value: "" }]);
  const setField = (i: number, id: string) => {
    const f = fields.find((x) => x.id === id);
    if (!f) return;
    const opts = extra[id] ?? f.options;
    const op = OPS_BY_TYPE[f.type][0];
    upd(i, { field: id, op, value: f.type === "bool" ? "true" : opts?.length ? opts[0].value : "" });
  };
  return (
    <div className="mt-2 rounded-md border border-line bg-surface p-2.5">
      {rules.length === 0 && <p className="py-2 text-center text-xs text-mut">لا توجد شروط بعد — أضف شرطًا لتحديد الشريحة.</p>}
      {rules.map((r, i) => {
        const f = fields.find((x) => x.id === r.field) ?? fields[0];
        const opts = extra[f.id] ?? f.options;
        const ops = OPS_BY_TYPE[f.type];
        const done = isComplete(r, fields);
        return (
          <div key={i} className="mb-2 last:mb-0">
            {i > 0 && <div className="mb-1.5 text-center text-[11px] font-semibold text-mut">و</div>}
            <div className={`grid gap-1.5 rounded-lg border bg-white p-1.5 sm:grid-cols-[1.3fr_1fr_1.2fr_auto] ${done ? "border-line" : "border-amber"}`}>
              <select aria-label="الحقل" value={f.id} onChange={(e) => setField(i, e.target.value)} className="inp py-2 text-[13px]">
                {fields.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
              <select aria-label="الشرط" value={r.op} onChange={(e) => upd(i, { op: e.target.value, ...(NO_VALUE.includes(e.target.value) ? { value: undefined } : {}) })} className="inp py-2 text-[13px]">
                {ops.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
              </select>
              {NO_VALUE.includes(r.op) ? (
                <span className="hidden sm:block" />
              ) : f.type === "bool" ? (
                <select aria-label="القيمة" value={r.value ?? "true"} onChange={(e) => upd(i, { value: e.target.value })} className="inp py-2 text-[13px]">
                  <option value="true">نعم</option>
                  <option value="false">لا</option>
                </select>
              ) : opts ? (
                <select aria-label="القيمة" value={r.value ?? ""} onChange={(e) => upd(i, { value: e.target.value })} className="inp py-2 text-[13px]">
                  {/* a saved value that is not in the list (e.g. a merchant's own source) stays selectable */}
                  {r.value && !opts.some((o) => o.value === r.value) && <option value={r.value}>{f.id === "utmSource" ? sourceLabel(r.value) : r.value}</option>}
                  {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : f.type === "number" || (f.type === "date" && r.op === "inLastDays") ? (
                <NumberInput aria-label="القيمة" min={0} decimal={f.type === "number"} value={r.value ?? ""} onChange={(e) => upd(i, { value: e.target.value })} placeholder={f.type === "date" ? "عدد الأيام" : "القيمة"} className="inp py-2 text-[13px]" />
              ) : f.type === "date" ? (
                <DateField size="sm" label="القيمة" value={r.value ?? ""} onChange={(v) => upd(i, { value: v })} />
              ) : (
                <input aria-label="القيمة" value={r.value ?? ""} onChange={(e) => upd(i, { value: e.target.value })} placeholder="القيمة" className="inp py-2 text-[13px]" />
              )}
              <button type="button" onClick={() => onChange(rules.filter((_, j) => j !== i))} className="grid h-9 w-9 place-items-center self-center rounded-lg text-mut hover:bg-bad-soft hover:text-bad max-md:h-11 max-md:w-11" aria-label="حذف الشرط">
                <Icon name="trash" size={15} />
              </button>
            </div>
            {!done && <p className="mt-1 text-[11px] text-amber-800">أكمل قيمة هذا الشرط ليُحتسب.</p>}
          </div>
        );
      })}
      <button type="button" onClick={add} className="btn btn-white mt-2 w-full py-2">
        <Icon name="plus" size={14} /> إضافة شرط
      </button>
    </div>
  );
}

/** Debounced live audience count via /api/messages/segment-count (only complete rules are sent). */
export function useSegmentCount({ cardId, rules, channel = "push", fields, skip = false }: { cardId?: string; rules: RuleLite[]; channel?: "push" | "sms" | "email"; fields: FieldLite[]; skip?: boolean }) {
  // the last settled request: its key, the count it produced (kept on error) and whether it failed
  const [res, setRes] = useState<{ key: string | null; count: number | null; noConsent: number; error: boolean }>({ key: null, count: null, noConsent: 0, error: false });
  const complete = rules.filter((r) => isComplete(r, fields));
  const key = JSON.stringify([cardId ?? "", complete, channel]);
  // loading while the current key has no settled result yet (derived, so no setState is needed when the key changes)
  const loading = !skip && res.key !== key;
  useEffect(() => {
    if (skip) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/messages/segment-count", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ cardId, rules: complete, channel }),
          signal: ctl.signal,
        });
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as { count: number; noConsent?: number };
        setRes({ key, count: j.count, noConsent: j.noConsent ?? 0, error: false });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setRes((p) => ({ key, count: p.count, noConsent: p.noConsent, error: true }));
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, skip]);
  return { count: res.count, noConsent: res.noConsent, loading, error: res.error, incomplete: rules.length - complete.length };
}

export function AudienceCount({ count, loading, error, verb = "سيستلم", noConsent = 0 }: { count: number | null; loading: boolean; error: boolean; verb?: string; noConsent?: number }) {
  return (
    <>
    <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[13px] text-mut" aria-live="polite" data-testid="audience-count">
      <Icon name="users" size={15} />
      {error ? (
        <span className="text-bad">تعذّر حساب عدد المستلمين، حاول مجددًا.</span>
      ) : count === null ? (
        <span>جاري حساب عدد المستلمين…</span>
      ) : (
        <span className={loading ? "opacity-60" : ""}>
          {count === 0 ? "لا يوجد مستلمون مطابقون حاليًا." : count === 1 ? `${verb} رسالتك عميل واحد.` : count === 2 ? `${verb} رسالتك عميلان.` : <>{verb} رسالتك <b className="en text-navy">{count.toLocaleString("en-US")}</b> {count % 100 >= 3 && count % 100 <= 10 ? "عملاء" : "عميلا"}.</>}
        </span>
      )}
    </p>
    {!error && count !== null && noConsent > 0 && (
      <p className="mt-1 text-center text-[12px] text-mut" data-testid="audience-no-consent">
        {noConsent === 1 ? "عميل واحد مستبعد" : noConsent === 2 ? "عميلان مستبعدان" : <><b className="en">{noConsent.toLocaleString("en-US")}</b> {noConsent % 100 >= 3 && noConsent % 100 <= 10 ? "عملاء مستبعدون" : "عميلًا مستبعدًا"}</>}{" "}
        {/* the reason agrees with the count (live test 2026-12-14: «عميل واحد مستبعد لأنهم لم يوافقوا») */}
        {noConsent === 1 ? "لأنه لم يوافق" : noConsent === 2 ? "لأنهما لم يوافقا" : "لأنهم لم يوافقوا"} على الرسائل التسويقية.
      </p>
    )}
    </>
  );
}
