"use client";
import dynamic from "next/dynamic";
import type { EditorProps } from "./Editor";

/** Placeholder with the editor's shape while React Flow (its own chunk, browser-only) loads. */
function EditorSkeleton() {
  return (
    <div className="flex flex-col bg-canvas" style={{ height: "calc(100dvh - 62px)" }} role="status" aria-live="polite" data-testid="editor-skeleton">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2 md:px-4">
        <span className="h-10 w-10 animate-pulse rounded-[9px] bg-canvas" />
        <span className="h-10 w-56 animate-pulse rounded-[9px] bg-canvas md:w-72" />
        <span className="h-6 w-16 animate-pulse rounded-full bg-canvas" />
        <span className="ms-auto hidden h-10 w-80 animate-pulse rounded-[9px] bg-canvas md:block" />
      </div>
      <div className="relative grid flex-1 place-items-center">
        <div className="grid gap-10">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-24 w-64 animate-pulse rounded-2xl border border-line bg-white" />
          ))}
        </div>
        <span className="absolute inset-x-0 top-6 text-center text-sm text-mut">جاري تحميل محرر الأتمتة…</span>
      </div>
    </div>
  );
}

/** React Flow is only ever downloaded on this route, after the page shell, and never rendered on the server. */
export const LazyAutomationEditor = dynamic<EditorProps>(() => import("./Editor").then((m) => m.AutomationEditor), {
  ssr: false,
  loading: EditorSkeleton,
});
