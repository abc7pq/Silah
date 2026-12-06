"use client";
// Offline shell for the staff scanner (S5). public/sw.js serves /scanner network-first and falls back to the cached
// shell; this module registers that worker from the scanner and stores the page with its static assets on the first
// visit (before the worker controls the page, its own caching cannot see that visit). API answers are never cached.

import { useEffect } from "react";

export const SCANNER_CACHE = "silah-scanner-v1";

async function cacheShell() {
  if (!("caches" in window)) return;
  const c = await caches.open(SCANNER_CACHE);
  const own = (u: string) => {
    try {
      const x = new URL(u, location.href);
      return x.origin === location.origin && !x.pathname.startsWith("/api/") && !x.pathname.startsWith("/__nextjs") && !x.search.includes("_rsc");
    } catch {
      return false;
    }
  };
  const assets = performance
    .getEntriesByType("resource")
    .map((e) => e.name)
    .filter((u) => own(u) && /\/_next\/static\/|\.(png|svg|webp|jpe?g|woff2?)(\?|$)/.test(u));
  if (!(await c.match("/scanner"))) {
    await c.add(new Request("/scanner", { credentials: "same-origin" })).catch(() => null);
    await c.add(new Request("/scanner/manifest.webmanifest", { credentials: "same-origin" })).catch(() => null);
  }
  await Promise.all(
    [...new Set(assets)].map(async (u) => {
      if (!(await c.match(u))) await c.add(u).catch(() => null);
    }),
  );
}

/** Signed-in scanner: register /sw.js and keep the shell cached (after load, never competing with the first paint). */
export function useScannerOffline() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    const go = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
      if (navigator.onLine !== false) cacheShell().catch(() => null);
    };
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      t = setTimeout(go, 800);
    };
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later, { once: true });
    return () => {
      window.removeEventListener("load", later);
      if (t) clearTimeout(t);
    };
  }, []);
}

/** Login screen: whoever was signed in before is gone, so their cached shell (name, counters) goes too. */
export function useClearScannerShell() {
  useEffect(() => {
    if ("caches" in window) caches.delete(SCANNER_CACHE).catch(() => null);
  }, []);
}
