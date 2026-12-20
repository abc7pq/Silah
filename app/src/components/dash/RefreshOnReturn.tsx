"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * A server-rendered list (the cards page) is as old as its last request: a scanner on another device keeps working while
 * the owner's tab sits in the background. When the tab becomes visible again, regains focus, or comes back from the
 * browser's back-forward cache, the data is refreshed (at most once every few seconds). QA 2026-12-20 SIL-07.
 */
export function RefreshOnReturn({ minGapMs = 4000 }: { minGapMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const go = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < minGapMs) return;
      last = Date.now();
      router.refresh();
    };
    const shown = (e: PageTransitionEvent) => {
      if (e.persisted) go();
    };
    document.addEventListener("visibilitychange", go);
    window.addEventListener("focus", go);
    window.addEventListener("pageshow", shown);
    return () => {
      document.removeEventListener("visibilitychange", go);
      window.removeEventListener("focus", go);
      window.removeEventListener("pageshow", shown);
    };
  }, [router, minGapMs]);
  return null;
}
