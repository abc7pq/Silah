"use client";
// Modal behaviour for the scanner's overlays: focus moves in (to [data-autofocus] or the first focusable element),
// Tab / Shift+Tab stay inside, Escape closes, and focus returns to the element that opened it.

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialog<T extends HTMLElement>(onClose: (() => void) | null, opts: { restore?: boolean } = {}): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const restore = opts.restore !== false;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement as HTMLElement | null;
    const first = (el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el) as HTMLElement;
    if (first === el && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    // after paint so autoFocus inputs / animations do not fight over focus
    const raf = requestAnimationFrame(() => {
      if (!el.contains(document.activeElement)) first.focus({ preventScroll: false });
    });

    function onKey(e: KeyboardEvent) {
      if (!el) return;
      // only the top-most open dialog reacts
      const dialogs = document.querySelectorAll("[data-scanner-dialog]");
      if (dialogs[dialogs.length - 1] !== el) return;
      if (e.key === "Escape" && close.current) {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const a = items[0];
      const z = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === a || !el.contains(document.activeElement))) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && (document.activeElement === z || !el.contains(document.activeElement))) {
        e.preventDefault();
        a.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      if (restore && opener && document.contains(opener) && typeof opener.focus === "function") opener.focus({ preventScroll: true });
    };
  }, [restore]);

  return ref;
}
