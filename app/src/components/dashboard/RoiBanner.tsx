"use client";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";

// The ROI line under the KPI row can be closed, like the reference's green banner. It stays closed for this browser
// session only (a convenience, not a setting: the ROI tile above keeps the number), then comes back.
const KEY = "silah.roiBanner.hidden";
const EVT = "silah:roi-banner";
let memHidden = false; // still closes for this page view when storage is blocked
const read = () => {
  if (memHidden) return true;
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};

export function RoiBanner({ children }: { children: React.ReactNode }) {
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  if (hidden) return null;
  return (
    <div className="mt-3.5 flex items-start gap-2.5 rounded-[4px] border-[0.8px] border-green-300 bg-ok-soft px-4 py-3 text-sm text-ok sm:px-6" data-testid="roi-banner">
      <Icon name="check" size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        className="-my-1.5 -me-2 grid h-8 w-8 shrink-0 place-items-center rounded-full text-ok hover:bg-white/60 max-md:h-11 max-md:w-11"
        aria-label="إخفاء رسالة العائد على الاستثمار"
        title="إخفاء"
        data-testid="roi-banner-close"
        onClick={() => {
          memHidden = true;
          try {
            sessionStorage.setItem(KEY, "1");
          } catch {}
          window.dispatchEvent(new Event(EVT));
        }}
      >
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
