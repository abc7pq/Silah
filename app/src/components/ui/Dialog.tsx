"use client";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDialog } from "./useDialog";

/**
 * The dashboard's one accessible dialog (WAI-ARIA dialog pattern, shared `useDialog`):
 * - `role="dialog"` (or `alertdialog`), `aria-modal="true"`, labelled by its title (or `label`), described by `description`;
 * - focus moves inside on open (`data-autofocus` → first field → first button), Tab / Shift+Tab stay inside;
 * - Escape and a click on the backdrop close it (both can be turned off for a step that must be answered);
 * - focus returns to the control that opened it.
 * Rendered in a portal on <body>, so a sticky / overflow-hidden parent never clips it. Style the panel with `className`.
 */
export function Dialog({
  open,
  onClose,
  title,
  label,
  description,
  children,
  className = "box w-full max-w-[440px] p-5 sm:p-6",
  overlayClassName = "bg-navy/55",
  z = "z-[80]",
  role = "dialog",
  dismissible = true,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  /** Visible heading; becomes the accessible name. */
  title?: ReactNode;
  /** Accessible name when there is no visible title. */
  label?: string;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  overlayClassName?: string;
  z?: string;
  role?: "dialog" | "alertdialog";
  /** false: Escape and the backdrop do nothing (the dialog's own buttons decide). */
  dismissible?: boolean;
  testId?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const close = useCallback(() => {
    if (dismissible) onClose();
  }, [dismissible, onClose]);
  useDialog(open, close, panel);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`hc-fade fixed inset-0 ${z} grid place-items-center overflow-y-auto p-4 ${overlayClassName}`}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      dir="rtl"
    >
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : label}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`hc-rise min-w-0 outline-none ${className}`}
        data-testid={testId}
      >
        {title && (
          <h2 id={titleId} className="h2 text-base">
            {title}
          </h2>
        )}
        {description && (
          <div id={descId} className="sub mt-1 text-[13.5px] leading-relaxed text-ink">
            {description}
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger: red confirm button (delete); default: the navy primary. */
  tone?: "danger" | "primary";
};

/** Yes / no question in the shared dialog. Focus starts on «إلغاء» so Enter never confirms a destructive action by accident. */
export function ConfirmDialog({
  open,
  onConfirm,
  onCancel,
  busy = false,
  title,
  body,
  confirmLabel = "تأكيد",
  cancelLabel = "إلغاء",
  tone = "primary",
  children,
}: ConfirmOptions & { open: boolean; onConfirm: () => void; onCancel: () => void; busy?: boolean; children?: ReactNode }) {
  return (
    <Dialog open={open} onClose={busy ? () => {} : onCancel} title={title} description={body} role="alertdialog" testId="confirm-dialog">
      {children}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-white min-h-11 md:min-h-9" onClick={onCancel} disabled={busy} data-autofocus>
          {cancelLabel}
        </button>
        <button type="button" className={`btn min-h-11 md:min-h-9 ${tone === "danger" ? "bg-bad hover:bg-bad/90" : ""}`} onClick={onConfirm} disabled={busy} aria-busy={busy} data-testid="confirm-ok">
          {busy ? "لحظة…" : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * Drop-in for `window.confirm()`: `const [confirm, confirmNode] = useConfirm();` then `if (!(await confirm({...}))) return;`
 * and render `{confirmNode}` once. The browser's own box (English buttons in an Arabic UI) never appears.
 */
export function useConfirm(): [(o: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const done = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const node = state ? (
    <ConfirmDialog open title={state.title} body={state.body} confirmLabel={state.confirmLabel} cancelLabel={state.cancelLabel} tone={state.tone} onConfirm={() => done(true)} onCancel={() => done(false)} />
  ) : null;
  return [ask, node];
}
