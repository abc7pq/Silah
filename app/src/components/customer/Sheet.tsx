"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

export const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Modal bottom sheet (centred dialog on wide screens) used across the customer pages.
 * Closes on backdrop, ✕ and Escape; traps Tab inside while open and returns focus to the opener on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  dark = false,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  dark?: boolean;
  labelledBy?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    // focus the first control inside the sheet (falls back to the sheet itself)
    const first = el?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!items.length) return e.preventDefault();
      const a = items[0];
      const z = items[items.length - 1];
      const inside = el.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === a || !inside)) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && (document.activeElement === z || !inside)) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
      if (opener && opener !== document.body && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
      <div aria-hidden="true" className="lp-modal absolute inset-0 bg-black/55" onClick={onClose} />
      <div
        ref={box}
        tabIndex={-1}
        className={`lp-modal-box relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[22px] p-5 pb-[max(28px,env(safe-area-inset-bottom))] outline-none sm:rounded-[22px] ${dark ? "bg-slate-900 text-white" : "bg-white text-ink"}`}
      >
        <div aria-hidden="true" className={`mx-auto mb-3 h-1 w-10 rounded-full sm:hidden ${dark ? "bg-white/20" : "bg-slate-200"}`} />
        <div className="mb-3 flex items-start justify-between gap-3">
          {title ? (
            <h2 id={labelledBy} className={`min-w-0 break-words pt-2 text-[17px] font-bold ${dark ? "text-white" : "text-navy"}`}>
              {title}
            </h2>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className={`-me-1.5 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full ${dark ? "bg-white/10" : "bg-canvas"}`}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Small transient message at the bottom of the screen (announced politely). */
export function useToast() {
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  const node = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[max(24px,env(safe-area-inset-bottom))] z-[60] flex justify-center px-4">
      {msg ? (
        <span data-toast className="lp-modal max-w-[90vw] rounded-full bg-black/85 px-4 py-2.5 text-center text-sm text-white shadow-lg">
          {msg}
        </span>
      ) : null}
    </div>
  );
  return { toast: setMsg, toastNode: node };
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
