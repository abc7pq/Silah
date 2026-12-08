"use client";

import { useRef } from "react";
import { useConfirm } from "./Dialog";

/**
 * A submit button for a server-action <form> that asks first (Arabic dialog, never the browser's box). Used for
 * deletions on server-rendered pages, e.g. a webhook (QA 2026-12-08 R7: deleting one had no confirmation).
 */
export function ConfirmSubmit({ title, body, confirmLabel = "حذف", className, label, children }: { title: string; body: string; confirmLabel?: string; className?: string; label?: string; children: React.ReactNode }) {
  const [confirm, confirmNode] = useConfirm();
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={className}
        aria-label={label}
        title={label}
        onClick={async () => {
          if (await confirm({ title, body, confirmLabel, tone: "danger" })) ref.current?.form?.requestSubmit();
        }}
      >
        {children}
      </button>
      {confirmNode}
    </>
  );
}
