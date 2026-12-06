"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { formatPhone, telHref, waHref } from "@/lib/phone";

/** Copies text; falls back to a hidden textarea where the Clipboard API is unavailable (plain-http LAN, old WebKit). */
async function copyText(text: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

const ICON_BTN = "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-mut transition hover:bg-canvas hover:text-navy max-md:h-11 max-md:w-11";

/**
 * Full phone number of a customer for the merchant's own lists: the number (LTR, isolated), copy, WhatsApp
 * (and a call link when `call` is set). The merchant owns this data, so nothing is masked here; masking only
 * applies to CSV exports when «إخفاء أرقام الجوال في التصدير» is on.
 */
export function PhoneCell({ phone, name, call = false, size = "sm" }: { phone: string; name: string; call?: boolean; size?: "sm" | "lg" }) {
  const [state, setState] = useState<"" | "ok" | "fail">("");
  const shown = formatPhone(phone);
  if (!shown) return <span className="text-mut">—</span>;
  const wa = waHref(phone);
  const tel = telHref(phone);
  const e164 = tel ? tel.slice(4) : shown;
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap" data-testid="phone-cell">
      <bdi dir="ltr" className={`en me-1 select-all ${size === "lg" ? "text-base font-semibold text-navy" : ""}`}>{shown}</bdi>
      <button
        type="button"
        className={ICON_BTN}
        title={state === "ok" ? "تم نسخ الرقم" : "نسخ الرقم"}
        aria-label={`نسخ رقم ${name}`}
        onClick={async () => {
          const ok = await copyText(e164);
          setState(ok ? "ok" : "fail");
          setTimeout(() => setState(""), 1600);
        }}
      >
        <Icon name={state === "ok" ? "check" : "copy"} size={15} className={state === "ok" ? "text-ok" : ""} />
      </button>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={`${ICON_BTN} hover:!text-[#15803D]`} title="مراسلة على واتساب" aria-label={`مراسلة ${name} على واتساب (يفتح في نافذة جديدة)`}>
          <Icon name="chat" size={15} />
        </a>
      )}
      {call && tel && (
        <a href={tel} className={ICON_BTN} title="اتصال" aria-label={`الاتصال بـ ${name}`}>
          <Icon name="phone" size={15} />
        </a>
      )}
      <span className="sr-only" aria-live="polite">{state === "ok" ? "تم نسخ الرقم" : state === "fail" ? "تعذّر النسخ؛ حدّد الرقم وانسخه يدويًا" : ""}</span>
    </span>
  );
}

const ACT_BTN = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-navy transition hover:border-navy/40 max-md:min-h-11";

/** Profile header contact row: full number + labelled «نسخ» «واتساب» «اتصال» actions. */
export function ContactActions({ phone, name, email }: { phone: string; name: string; email?: string }) {
  const [state, setState] = useState<"" | "ok" | "fail">("");
  const shown = formatPhone(phone);
  const wa = waHref(phone);
  const tel = telHref(phone);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="contact-actions">
      {shown ? <bdi dir="ltr" className="en select-all text-sm font-semibold text-navy">{shown}</bdi> : <span className="text-sm text-mut">لا يوجد رقم جوال</span>}
      {shown && (
        <button
          type="button"
          className={ACT_BTN}
          onClick={async () => {
            const ok = await copyText(tel ? tel.slice(4) : shown);
            setState(ok ? "ok" : "fail");
            setTimeout(() => setState(""), 1600);
          }}
          aria-label={`نسخ رقم ${name}`}
        >
          <Icon name={state === "ok" ? "check" : "copy"} size={14} className={state === "ok" ? "text-ok" : ""} />
          {state === "ok" ? "تم النسخ" : "نسخ"}
        </button>
      )}
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={ACT_BTN} aria-label={`مراسلة ${name} على واتساب (يفتح في نافذة جديدة)`}>
          <Icon name="chat" size={14} /> واتساب
        </a>
      )}
      {tel && (
        <a href={tel} className={ACT_BTN} aria-label={`الاتصال بـ ${name}`}>
          <Icon name="phone" size={14} /> اتصال
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} className="en text-xs text-info underline" dir="ltr">{email}</a>
      )}
      <span className="sr-only" aria-live="polite">{state === "ok" ? "تم نسخ الرقم" : state === "fail" ? "تعذّر النسخ؛ حدّد الرقم وانسخه يدويًا" : ""}</span>
    </div>
  );
}
