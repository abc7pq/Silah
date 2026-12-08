"use client";
import { useState } from "react";
import { cleanNumberInput, parseNumberInput } from "@/lib/digits";

/**
 * The app's number field. A native <input type="number"> under an Arabic locale renders its value with
 * Arabic-Indic digits in WebKit/Safari («٨» for 8) and rejects digits typed on an Arabic keyboard in some engines,
 * while the app shows Latin digits everywhere. This is a text field with a numeric keypad instead:
 *   - shows Latin digits in every engine (value is always normalised, `lang="en"`, `dir="ltr"`);
 *   - accepts Arabic-Indic (٠-٩) and Persian (۰-۹) digits, «٫» as the decimal mark and drops «٬» / «,» thousands marks;
 *   - keeps only digits (+ one «.» with `decimal`, + a leading «-» when `min` is negative).
 * Drop-in for `<input type="number">`: `onChange` receives the event with `e.target.value` already normalised,
 * so `Number(e.target.value)` keeps working. `min` / `max` are not native constraints any more; callers clamp.
 */
export function NumberInput({
  decimal = false,
  min,
  max,
  step,
  onChange,
  className = "",
  ...rest
}: Omit<React.ComponentProps<"input">, "type" | "inputMode"> & { decimal?: boolean }) {
  const negative = min !== undefined && Number(min) < 0;
  void max;
  void step;
  return (
    <input
      {...rest}
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      // iOS shows the digit pad for [0-9]* (inputMode alone gives the full keyboard on older iOS)
      pattern={decimal || negative ? undefined : "[0-9]*"}
      lang="en"
      dir="ltr"
      autoComplete={rest.autoComplete ?? "off"}
      spellCheck={false}
      data-number-input=""
      // a key the field would drop anyway (a «-» without negatives, letters…) must not replace the selection first:
      // typing «-5» over a selected «1» gave «15» (QA 2026-12-08 M8)
      onKeyDown={(e) => {
        rest.onKeyDown?.(e);
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
        if (cleanNumberInput(e.key, { decimal, negative }) === "") e.preventDefault();
      }}
      onChange={(e) => {
        const clean = cleanNumberInput(e.target.value, { decimal, negative });
        if (clean !== e.target.value) e.target.value = clean;
        onChange?.(e);
      }}
      className={`en ${className}`}
    />
  );
}

/**
 * NumberInput bound to a number (or null when empty). Keeps the typed text in its own state, so a half-typed
 * "24." or "-" is not collapsed by a numeric state; re-syncs when the value changes from outside (map pick, clamp).
 */
export function NumberField({
  value,
  onValue,
  ...rest
}: Omit<React.ComponentProps<typeof NumberInput>, "value" | "onChange" | "defaultValue"> & { value: number | null | undefined; onValue: (n: number | null) => void }) {
  const v = value !== null && value !== undefined && Number.isFinite(value) ? value : null;
  const [text, setText] = useState(v === null ? "" : String(v));
  const [prev, setPrev] = useState(v);
  if (v !== prev) {
    setPrev(v);
    if (v !== parseNumberInput(text)) setText(v === null ? "" : String(v));
  }
  return (
    <NumberInput
      {...rest}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseNumberInput(e.target.value);
        setPrev(n);
        onValue(n);
      }}
    />
  );
}
