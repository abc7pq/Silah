"use client";
// Client-side PDF417 / Code128: loads bwip-js on demand (separate chunk) so pages that only show QR codes
// (landing, most previews) never download the encoder. Renders a same-size skeleton until it is ready.
import { useEffect, useState } from "react";
import { encodeLinear, LinearSkeleton, LinearView, type BwipLib, type LinearSym } from "./barcodeCore";
import { PRE_ENCODED } from "./sampleBarcodes";

let lib: BwipLib | null = null;
let loading: Promise<BwipLib> | null = null;

function loadLib(): Promise<BwipLib> {
  if (lib) return Promise.resolve(lib);
  loading ??= import("bwip-js/browser").then((m) => (lib = { pdf417: m.pdf417, code128: m.code128, drawingSVG: m.drawingSVG }));
  return loading;
}

export function LazyLinear({ sym, text, width, height, fg = "#0E3B43" }: { sym: LinearSym; text: string; width: number; height?: number; fg?: string }) {
  const [ready, setReady] = useState<BwipLib | null>(null);
  // the sample serial (previews, landing) is pre-encoded: no encoder download at all
  const pre = PRE_ENCODED[`${sym}|${fg}|${text}`];
  useEffect(() => {
    if (pre) return;
    let alive = true;
    loadLib()
      .then((l) => alive && setReady(l))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pre]);
  if (pre) return <LinearView sym={sym} text={text} parts={pre} width={width} height={height} />;
  if (!ready) return <LinearSkeleton sym={sym} width={width} height={height} />;
  return <LinearView sym={sym} text={text} parts={encodeLinear(ready, sym, text, fg)} width={width} height={height} />;
}
