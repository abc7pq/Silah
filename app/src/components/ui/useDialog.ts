"use client";
import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** Focusable, visible descendants of a dialog, in DOM order. */
const focusables = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);

/**
 * Safari / iOS do not focus a button when it is tapped or clicked, so document.activeElement is <body> when a dialog
 * opens from a tap (or on a focusable wrapper around it). Remember the last pressed control so focus can still go back to it when the dialog closes.
 */
let lastPressed: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (e) => {
      lastPressed = e.target instanceof Element ? e.target.closest<HTMLElement>(FOCUSABLE) : null;
    },
    true,
  );
}

/**
 * Shared modal / drawer / sheet behaviour (WAI-ARIA dialog pattern):
 * - moves focus into the dialog when it opens (first field or button, else the panel itself),
 * - keeps Tab / Shift+Tab inside it (focus trap),
 * - Escape closes it (only the top-most open dialog reacts),
 * - when it closes, focus returns to the element that opened it.
 * The panel element needs `role="dialog"`, `aria-modal="true"` and a label (`aria-label` / `aria-labelledby`).
 */
export function useDialog(open: boolean, onClose: () => void, panel: RefObject<HTMLElement | null>) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement as HTMLElement | null;
    // Safari leaves focus on <body> or on a tabindex="-1" wrapper around the tapped control; prefer the control
    const opener = lastPressed?.isConnected && (!active || active === document.body || (active !== lastPressed && active.contains(lastPressed))) ? lastPressed : active;
    const root = panel.current;
    if (root) {
      if (!root.hasAttribute("tabindex")) root.setAttribute("tabindex", "-1");
      // autofocus wins; otherwise the first field, then the first button (often the close button)
      const auto = root.querySelector<HTMLElement>("[autofocus], [data-autofocus]");
      const all = focusables(root);
      const field = all.find((el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName));
      (auto ?? field ?? all[0] ?? root).focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      const r = panel.current;
      if (!r) return;
      // only the top-most dialog handles keys (a dialog opened from inside another one)
      const dialogs = [...document.querySelectorAll('[aria-modal="true"]')];
      const top = dialogs[dialogs.length - 1];
      if (top && top !== r && !r.contains(top)) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables(r);
      if (list.length === 0) {
        e.preventDefault();
        r.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !r.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (active === first || active === r)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // give focus back to the opener if it is still on the page
      if (opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [open, panel]);
}
