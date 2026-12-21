"use client";
// Small form primitives used by the card builder steps.
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { NumberField } from "@/components/ui/NumberInput";

export function Sec({
  title,
  children,
  right,
  hint,
  req,
  id,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  right?: React.ReactNode;
  hint?: React.ReactNode;
  req?: boolean;
  id?: string;
}) {
  return (
    <div className="sec scroll-mt-28" id={id}>
      <div className="sec-h">
        <span>
          {title}
          {req && <><span className="ms-0.5 text-bad" aria-hidden="true">*</span><span className="sr-only">(إلزامي)</span></>}
        </span>
        {right}
      </div>
      {hint && <p className="mb-2">{hint}</p>}
      {children}
    </div>
  );
}

/**
 * A field's error line. `id` ties it to its input (aria-describedby). Not an alert by default: «متابعة» / «إنهاء» list
 * the errors in the toast and move focus to the first invalid field, and every Err of the step mounting as an alert at
 * once was read as one burst (review 2026-12-21C, A11Y-5). `live` for an error that appears with no focus move (an
 * image upload refused).
 */
export function Err({ msg, id, live }: { msg?: string; id?: string; live?: boolean }) {
  if (!msg) return null;
  return (
    <p id={id} className="mt-1 flex items-center gap-1 text-[11.5px] text-bad" role={live ? "alert" : undefined}>
      <Icon name="info" size={12} /> {msg}
    </p>
  );
}

export const errCls = (msg?: string) => (msg ? "!border-bad focus:!ring-bad/15" : "");
/** The id of a field's error line, from its error key (round 41, A11Y-5). */
export const errId = (key: string) => `e-${key.replace(/[^\w]/g, "-")}`;
/** aria-invalid + aria-describedby for an input whose error line is <Err id={errId(key)} /> (round 41, A11Y-5). */
export const errA11y = (msg: string | undefined, id: string) => (msg ? { "aria-invalid": true as const, "aria-describedby": id } : {});

export function LockIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/**
 * Builder switch (used for every on/off setting in the builder).
 * ON  = amber track, knob at the START side (right in RTL).
 * OFF = grey track, knob at the END side (left in RTL).
 * `locked` = always ON and not editable (shown clearly on, with a lock + tooltip); `disabled` = greyed out.
 */
export function Tg({
  on,
  onChange,
  label,
  disabled,
  locked,
  title,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
  locked?: boolean;
  title?: string;
}) {
  const isOn = locked ? true : on;
  const inert = disabled || locked;
  const tip = title ?? (locked ? "ثابت دائمًا لهذا الحقل" : disabled ? "غير متاح" : undefined);
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 align-middle" title={tip}>
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-label={label ? `${label}${locked ? " (مقفل)" : ""}` : undefined}
        aria-disabled={inert || undefined}
        aria-readonly={locked || undefined}
        tabIndex={inert ? -1 : undefined}
        data-state={isOn ? "on" : "off"}
        data-locked={locked ? "1" : undefined}
        onClick={() => {
          if (!inert) onChange(!on);
        }}
        className={`relative inline-flex h-[22px] w-[40px] shrink-0 rounded-full before:absolute before:-inset-x-1 before:-inset-y-[11px] before:content-[''] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/60 focus-visible:ring-offset-1 ${
          isOn ? "bg-amber" : "bg-slate-300"
        } ${locked ? "cursor-not-allowed ring-1 ring-amber-600/40" : disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
      >
        <span
          className={`absolute top-[3px] h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(14,59,67,.3)] transition-[inset-inline-start] duration-150 ${isOn ? "start-[3px]" : "start-[21px]"}`}
        />
      </button>
      {locked && (
        <span className="text-amber-700" aria-hidden>
          <LockIcon />
        </span>
      )}
    </span>
  );
}

export function Num({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  className = "",
  err,
  label,
  errId,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  err?: string;
  label?: string;
  /** the id of the Err line the caller renders for this field */
  errId?: string;
}) {
  // Latin digits in every engine; Arabic-Indic / Persian digits typed on an Arabic keyboard are accepted (NumberField)
  return (
    <NumberField
      min={min}
      decimal={!Number.isInteger(step) || !Number.isInteger(min)}
      aria-label={label}
      // the step's «متابعة» moves focus to the first [aria-invalid] field (review 2026-12-21C, A11Y-5)
      aria-invalid={err ? true : undefined}
      aria-describedby={err ? errId : undefined}
      value={Number.isFinite(value) ? value : 0}
      onValue={(v) => {
        let n = v ?? min;
        if (max !== undefined) n = Math.min(max, n);
        onChange(Math.max(min, n));
      }}
      className={`inp text-end ${errCls(err)} ${className}`}
    />
  );
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([k, l]) => (
        <button type="button" key={k} onClick={() => onChange(k)} className={`chip ${value === k ? "chip-on" : ""}`} aria-pressed={value === k}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** 0..max number pills (referral stamps). */
export function Pills({ value, onChange, max = 10, label }: { value: number; onChange: (n: number) => void; max?: number; label?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
      {Array.from({ length: max + 1 }, (_, n) => (
        <button
          type="button"
          key={n}
          role="radio"
          aria-checked={value === n}
          onClick={() => onChange(n)}
          className={`en grid h-8 w-8 place-items-center rounded-full border text-xs font-semibold transition ${value === n ? "border-navy bg-navy text-white" : "border-line bg-white text-mut hover:border-navy/40"}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(value);
  // the text box follows the prop whenever the parent changes the colour (picker, preset, undo)
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setTxt(value);
  }
  const valid = /^#[0-9a-fA-F]{6}$/.test(txt);
  // an invalid hex was shown by a red border alone (review 2026-12-21C, A11Y-5)
  const errId = useId();
  return (
    <div className="py-1.5 text-sm">
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <input
          aria-invalid={valid ? undefined : true}
          aria-describedby={valid ? undefined : errId}
          value={txt}
          onChange={(e) => {
            let v = e.target.value.trim();
            if (v && !v.startsWith("#")) v = "#" + v;
            setTxt(v);
            if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toUpperCase());
          }}
          aria-label={`${label} (HEX)`}
          className={`inp en w-[98px] py-1.5 text-center text-xs uppercase ${valid ? "" : "!border-bad"}`}
          maxLength={7}
        />
        <label className="relative h-[30px] w-[30px] cursor-pointer overflow-hidden rounded-lg border border-line" style={{ background: value }} title={label}>
          <input type="color" value={valid ? txt : value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" aria-label={label} />
        </label>
      </span>
    </div>
      <Err msg={valid ? "" : "لون غير صالح، مثال ‎#0E3B43"} id={errId} />
    </div>
  );
}

// ------------------------------------------------------------------ images
export type ImgSpec = {
  maxW: number;
  maxH: number;
  minW?: number;
  minH?: number;
  maxBytes?: number; // upload limit (default 3MB)
  fit?: "contain" | "cover";
  format?: "png" | "jpeg";
};

const LIMIT = 440_000; // stored data URLs must stay below the API's 450KB cut-off

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("تعذّرت قراءة الصورة"));
    img.src = url;
  });
}

/** Validate + downscale an uploaded image to a data URL that fits the stored-size limit. */
export async function processImage(file: File, spec: ImgSpec): Promise<string> {
  const maxBytes = spec.maxBytes ?? 3_000_000;
  if (!/^image\/(png|jpe?g|webp|svg\+xml|gif)$/.test(file.type)) throw new Error("الصيغة غير مدعومة — استخدم PNG أو JPG أو SVG");
  if (file.size > maxBytes) throw new Error(`حجم الملف أكبر من ${Math.round(maxBytes / 1_000_000)} ميجابايت`);
  const img = await loadImage(file);
  const w0 = img.naturalWidth || spec.maxW;
  const h0 = img.naturalHeight || spec.maxH;
  if ((spec.minW && w0 < spec.minW) || (spec.minH && h0 < spec.minH))
    throw new Error(`الصورة صغيرة (${w0}×${h0}) — الحد الأدنى ${spec.minW}×${spec.minH} بكسل`);
  const canvas = document.createElement("canvas");
  let sx = 0,
    sy = 0,
    sw = w0,
    sh = h0,
    dw: number,
    dh: number;
  if (spec.fit === "cover") {
    dw = spec.maxW;
    dh = spec.maxH;
    const r = Math.max(dw / w0, dh / h0);
    sw = dw / r;
    sh = dh / r;
    sx = (w0 - sw) / 2;
    sy = (h0 - sh) / 2;
  } else {
    const r = Math.min(1, spec.maxW / w0, spec.maxH / h0);
    dw = Math.round(w0 * r);
    dh = Math.round(h0 * r);
  }
  let scale = 1;
  for (let attempt = 0; attempt < 6; attempt++) {
    canvas.width = Math.max(1, Math.round(dw * scale));
    canvas.height = Math.max(1, Math.round(dh * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const out = spec.format === "jpeg" ? canvas.toDataURL("image/jpeg", 0.86 - attempt * 0.08) : canvas.toDataURL("image/png");
    if (out.length <= LIMIT) return out;
    if (spec.format !== "jpeg" && attempt >= 1) {
      const j = canvas.toDataURL("image/webp", 0.85);
      if (j.startsWith("data:image/webp") && j.length <= LIMIT) return j;
    }
    scale *= 0.8;
  }
  throw new Error("تعذّر ضغط الصورة إلى الحجم المسموح — جرّب صورة أصغر");
}

export function ImageUpload({
  label,
  hint,
  value,
  onChange,
  spec,
  h = 80,
  err,
  testId,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  spec: ImgSpec;
  h?: number;
  err?: string;
  testId?: string;
}) {
  const [e, setE] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <label
        className={`relative flex cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-md border border-dashed bg-white text-sm text-mut hover:border-navy ${err || e ? "border-bad" : "border-slate-300"}`}
        style={{ height: h }}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-full w-full object-contain p-1" />
        ) : (
          <span className="flex flex-col items-center gap-0.5 text-center">
            <span className="flex items-center gap-1.5">
              <Icon name="upload" size={16} /> {busy ? "جاري المعالجة…" : label}
            </span>
            {hint && <span className="en text-[10.5px] text-slate-500">{hint}</span>}
          </span>
        )}
        <input
          type="file"
          data-testid={testId}
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          className="hidden"
          onChange={async (ev) => {
            const f = ev.target.files?.[0];
            ev.target.value = "";
            if (!f) return;
            setBusy(true);
            try {
              setE("");
              onChange(await processImage(f, spec));
            } catch (x) {
              setE((x as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {value && (
        <button type="button" onClick={() => onChange("")} className="mt-1 text-xs text-bad">
          إزالة
        </button>
      )}
      <Err msg={e || err} live={!!e} />
    </div>
  );
}

// ------------------------------------------------------------------ emoji
const EMOJI = "☕ 🍰 🎁 ⭐ ❤️ 🔥 🎉 ✨ 👏 😊 😍 🥳 💯 ✅ 📍 📞 🕒 💳 🛍️ 🍕 🍔 🍩 🧁 🍦 🥤 🍵 🌸 💐 💈 💅 💆 🏋️ 🚗 🧼 🐾 🦷 💊 📚 🎵 📸 🎨 🌙 ☀️ 🌟 👑 💎 🙏 👋 🎂 🏆 🤝 📣".split(" ");

export function EmojiButton({ onPick }: { onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, [open]);
  return (
    <div className="relative shrink-0" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} className="grid h-[42px] w-[42px] max-md:h-11 max-md:w-11 place-items-center rounded-md border border-line bg-white text-lg hover:border-navy" aria-label="إدراج رمز تعبيري" title="رموز تعبيرية">
        🙂
      </button>
      {open && (
        <div className="absolute end-0 top-[46px] z-30 grid w-[248px] grid-cols-8 gap-0.5 rounded-xl border border-line bg-white p-2 shadow-xl">
          {EMOJI.map((e) => (
            <button
              type="button"
              key={e}
              onClick={() => {
                onPick(e);
                setOpen(false);
              }}
              className="grid h-7 w-7 place-items-center rounded-md text-base hover:bg-canvas"
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Text input / textarea with an emoji picker button and inline error. */
export function EText({
  value,
  onChange,
  multiline,
  err,
  placeholder,
  rows = 3,
  emoji = true,
  className = "",
  label,
  maxLength = 500,
}: {
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  err?: string;
  placeholder?: string;
  rows?: number;
  emoji?: boolean;
  className?: string;
  label?: string;
  maxLength?: number;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // the error line is tied to the field, so tabbing to it says it is wrong and why (review 2026-12-21C, A11Y-5)
  const errId = useId();
  const a11y = { "aria-invalid": err ? true : undefined, "aria-describedby": err ? errId : undefined };
  const insert = (e: string) => {
    const el = ref.current;
    if (!el) return onChange(value + e);
    const s = el.selectionStart ?? value.length;
    const t = el.selectionEnd ?? value.length;
    onChange(value.slice(0, s) + e + value.slice(t));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + e.length, s + e.length);
    });
  };
  return (
    <div className={className}>
      <div className="flex items-start gap-2">
        {multiline ? (
          <textarea ref={ref} aria-label={label} {...a11y} rows={rows} maxLength={maxLength * 4} className={`inp ${errCls(err)}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <input ref={ref} aria-label={label} {...a11y} maxLength={maxLength} className={`inp ${errCls(err)}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        )}
        {emoji && <EmojiButton onPick={insert} />}
      </div>
      <Err msg={err} id={errId} />
    </div>
  );
}
