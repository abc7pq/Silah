"use client";
import { useId, useRef } from "react";
import { Icon } from "@/components/Icon";
import { useDialog } from "@/components/ui/useDialog";

/**
 * Centered modal (or side drawer with side="drawer"). Accessible dialog: labelled by its title, focus moves in and is
 * trapped, Escape / backdrop click closes it, and focus returns to the button that opened it.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  side,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  side?: "drawer";
  width?: number;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(open, onClose, panel);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex bg-navy/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={
          side === "drawer"
            ? "ms-auto flex h-full w-full flex-col bg-white shadow-2xl outline-none"
            : "m-auto flex max-h-[90dvh] w-[calc(100%-32px)] flex-col rounded-2xl bg-white shadow-2xl outline-none"
        }
        style={{ maxWidth: width }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 id={titleId} className="h2 min-w-0">{title}</h2>
          <button type="button" onClick={onClose} className="-me-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-mut hover:bg-canvas hover:text-ink" aria-label="إغلاق">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function Stars({ value, size = 14 }: { value: number | null; size?: number }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="text-mut" aria-label="بلا تقييم">—</span>;
  const n = Math.max(0, Math.min(5, Math.round(value)));
  const label = `التقييم ${value.toFixed(1)} من 5`;
  // one image with a spoken label instead of five "black star" characters
  return (
    <span role="img" aria-label={label} title={label} className="whitespace-nowrap text-amber" style={{ fontSize: size }}>
      {"★".repeat(n)}
      <span className="text-slate-300">{"★".repeat(5 - n)}</span>
    </span>
  );
}
