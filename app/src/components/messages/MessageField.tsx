"use client";
import { useRef } from "react";
import { PLACEHOLDERS, PLACEHOLDER_KEYS, MAX_PUSH } from "@/lib/pushRules";
import { usePreview } from "./Preview";

const unknownKeys = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !PLACEHOLDER_KEYS.includes(k));

/** Message textarea with {placeholder} chips, character counter, unknown-placeholder warning and live preview sync. */
export function MessageField({
  value,
  onChange,
  max = MAX_PUSH,
  label = "نص الرسالة",
  title,
  rows = 4,
  id,
  sync = true,
}: {
  value: string;
  onChange: (v: string) => void;
  max?: number;
  label?: string;
  title?: string;
  rows?: number;
  id?: string;
  sync?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { setPreview } = usePreview();
  const set = (v: string) => {
    onChange(v);
    if (sync) setPreview(v, title);
  };
  const insert = (k: string) => {
    const el = ref.current;
    const tag = `{${k}}`;
    const s = el?.selectionStart ?? value.length;
    const e = el?.selectionEnd ?? value.length;
    const next = (value.slice(0, s) + tag + value.slice(e)).slice(0, max);
    set(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(s + tag.length, s + tag.length);
    });
  };
  const bad = unknownKeys(value);
  const over = value.length > max;
  return (
    <div>
      <label className="lb" htmlFor={id}>{label} *</label>
      <textarea
        id={id}
        ref={ref}
        value={value}
        rows={rows}
        maxLength={max}
        onChange={(e) => set(e.target.value)}
        onFocus={() => sync && setPreview(value, title)}
        placeholder="مثال: أهلًا نورة، عرض خاص لك اليوم ☕"
        className="inp resize-y leading-relaxed"
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-mut">إدراج متغير:</span>
          {PLACEHOLDERS.map((p) => (
            <button key={p.key} type="button" onClick={() => insert(p.key)} className="rounded-md border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-ink hover:border-navy max-md:min-h-11 max-md:px-2.5 max-md:text-xs" title={`يُدرج ${p.label} في مكان المؤشر`}>
              {p.label}
            </button>
          ))}
        </div>
        <span className={`en text-[11px] ${over ? "text-bad" : value.length > max * 0.9 ? "text-amber-700" : "text-mut"}`}>
          {value.length}/{max}
        </span>
      </div>
      {bad.length > 0 && (
        <p className="mt-1 rounded-md bg-bad-soft px-2 py-1 text-[11px] text-bad" role="alert">
          متغيرات غير معروفة، ولن تُرسل الرسالة قبل حذفها أو تصحيحها: <span className="en">{bad.map((b) => `{${b}}`).join(" ")}</span>
        </p>
      )}
    </div>
  );
}
