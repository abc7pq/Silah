"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusables = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0);

/**
 * Keyboard and focus behaviour shared by the landing's overlays (the three modals and the mobile menu), L2:
 * - on open, focus moves into the box (`initial` selector, else its first focusable element);
 * - Tab / Shift+Tab cycle inside the box (plus `extra` elements, e.g. the menu's own toggle in the header). Focus is
 *   moved by hand on every Tab, so the ring is the same in Chrome and Safari (which skips links on plain Tab);
 * - Esc calls onClose;
 * - the page behind does not scroll: overflow hidden on <html> only (it applies to the viewport; also on
 *   <body> would make the body its own scroll box and the sticky header would jump out of view);
 * - on close, focus goes back to whatever had it when the overlay opened (no scroll jump).
 */
export function useDialog(
  box: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
  opts: { initial?: string; extra?: RefObject<HTMLElement | null> } = {},
) {
  // latest values without re-running the effect (re-running would steal focus back to the first field)
  const closeRef = useRef(onClose);
  const optsRef = useRef(opts);
  useEffect(() => {
    closeRef.current = onClose;
    optsRef.current = opts;
  });

  useEffect(() => {
    if (!open) return;
    const root = box.current;
    if (!root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { initial, extra } = optsRef.current;

    const first = (initial && root.querySelector<HTMLElement>(initial)) || focusables(root)[0] || root;
    if (first === root && !root.hasAttribute("tabindex")) root.setAttribute("tabindex", "-1");
    first.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const ring = [...(extra?.current ? [extra.current] : []), ...focusables(root)];
      if (!ring.length) return;
      e.preventDefault();
      const i = ring.indexOf(document.activeElement as HTMLElement);
      const n = ring.length;
      const next = i === -1 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + n) % n;
      ring[next].focus();
    };
    document.addEventListener("keydown", onKey);

    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      html.style.overflow = prev;
      // back to the trigger, unless focus already moved somewhere meaningful (e.g. another overlay took it)
      const active = document.activeElement;
      // Safari does not focus a tapped button, so the opener may be <body>: fall back to the `extra` toggle
      const back = opener && opener !== document.body && opener.isConnected ? opener : extra?.current;
      if (back?.isConnected && (!active || active === document.body || root.contains(active))) back.focus({ preventScroll: true });
    };
  }, [open, box]);
}
