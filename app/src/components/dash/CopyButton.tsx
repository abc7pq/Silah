"use client";
import { useState } from "react";
export function CopyButton({ text, label = "نسخ" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }} className="btn">
      {ok ? "تم النسخ" : label}
    </button>
  );
}
