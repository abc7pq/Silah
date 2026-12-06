"use client";
import { useEffect } from "react";

export function PrintButton({ auto = false, label = "طباعة / حفظ PDF" }: { auto?: boolean; label?: string }) {
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => window.print(), 700);
    return () => clearTimeout(t);
  }, [auto]);
  return (
    <button onClick={() => window.print()} className="btn mt-4 print:hidden">
      {label}
    </button>
  );
}
