"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";

type WakeSentinel = { release: () => Promise<void>; addEventListener?: (t: string, f: () => void) => void };
type WakeNav = Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeSentinel> } };

/** Keeps the screen on while `on` (Screen Wake Lock API, feature-detected; silently skipped when unsupported or refused). */
function useWakeLock(on: boolean) {
  const [state, setState] = useState<"on" | "off">("off");
  useEffect(() => {
    if (!on) return;
    const nav = navigator as WakeNav;
    if (!nav.wakeLock) return; // unsupported: reported below, nothing to keep awake
    let lock: WakeSentinel | null = null;
    let alive = true;
    const acquire = async () => {
      try {
        const l = await nav.wakeLock!.request("screen");
        if (!alive) return void l.release().catch(() => null);
        lock = l;
        setState("on");
        l.addEventListener?.("release", () => alive && setState("off"));
      } catch {
        setState("off"); // not allowed (battery saver, no user activation…): the zoom still works
      }
    };
    acquire();
    // the browser drops the lock when the tab is hidden: take it again when the customer comes back
    const onVis = () => document.visibilityState === "visible" && acquire();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      lock?.release().catch(() => null);
    };
  }, [on]);
  if (!on) return "off";
  return (navigator as WakeNav).wakeLock ? state : "unsupported";
}

/**
 * Wraps the card's barcode: tapping the code (or the «تكبير الباركود» button) shows it full-screen on white, large,
 * with the serial under it — easier for the staff's scanner and for dim phone screens. Escape / ✕ close it, Tab stays
 * inside, focus returns to the button, and the screen is kept awake while it is open.
 */
export function BarcodeZoom({ children, large, serial }: { children: React.ReactNode; large: React.ReactNode; serial: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const wake = useWakeLock(open);

  useEffect(() => {
    if (!open) return;
    const opener = btn.current;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (e.key === "Tab") {
        // the close button is the only control: keep focus on it
        e.preventDefault();
        close.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      html.style.overflow = prev;
      opener?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <>
      {/* the code itself is a big tap target for touch users; keyboard / screen-reader users get the button below */}
      <div onClick={() => setOpen(true)} className="w-full cursor-zoom-in" data-zoom-target>
        {children}
      </div>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-zoom-barcode
        className="mt-2.5 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium ring-1 ring-current/25 transition active:scale-[.98]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
        تكبير الباركود
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            role="dialog"
            aria-modal="true"
            aria-label="الباركود مكبّرًا"
            data-barcode-zoom
            data-wake={wake}
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden bg-white text-[#0E3B43] [color-scheme:light]"
            style={{
              paddingTop: "max(16px, env(safe-area-inset-top))",
              paddingBottom: "max(16px, env(safe-area-inset-bottom))",
              paddingLeft: "max(16px, env(safe-area-inset-left))",
              paddingRight: "max(16px, env(safe-area-inset-right))",
            }}
            onClick={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <button
              ref={close}
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق"
              className="absolute end-[max(12px,env(safe-area-inset-right))] top-[max(12px,env(safe-area-inset-top))] grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-800 outline-offset-2"
            >
              <Icon name="x" size={22} />
            </button>
            <div className="flex max-h-full w-full flex-col items-center justify-center" data-zoom-code>
              {large}
              <div className="en mt-3 text-center text-[18px] font-semibold tracking-[0.18em] text-slate-800">{serial}</div>
              <p className="mt-1 text-center text-[13px] text-slate-500">اعرض الرمز للموظف ليمسحه</p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
