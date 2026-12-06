// Barcode core (server- and client-safe, no hooks, NO bwip-js import so client bundles stay small).
// - QrSvg: real QR via qrcode's synchronous matrix → one SVG path.
// - encodeLinear(): turns a loaded bwip-js module + symbology + text into SVG parts (memoised).
// - LinearView: draws those parts.
import QRCode from "qrcode";
import type { RenderOptions } from "bwip-js/browser";

export function QrSvg({ text, size = 104, fg = "#0E3B43", bg = "#FFFFFF", margin = 0 }: { text: string; size?: number; fg?: string; bg?: string; margin?: number }) {
  let n = 21;
  let d = "";
  try {
    const q = QRCode.create(text || " ", { errorCorrectionLevel: "M" });
    n = q.modules.size;
    const data = q.modules.data;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (data[r * n + c]) d += `M${c + margin} ${r + margin}h1v1h-1z`;
  } catch {
    d = "";
  }
  const full = n + margin * 2;
  return (
    <svg viewBox={`0 0 ${full} ${full}`} width={size} height={size} shapeRendering="crispEdges" role="img" aria-label="رمز QR" style={{ display: "block" }}>
      <rect width={full} height={full} fill={bg} />
      <path d={d} fill={fg} />
    </svg>
  );
}

export type LinearSym = "pdf417" | "code128";
export type LinearParts = { viewBox: string; inner: string; w: number; h: number };
/** The subset of bwip-js we use (static import on the server, dynamic import on the client). */
export type BwipLib = {
  pdf417: (o: RenderOptions, d: ReturnType<BwipLib["drawingSVG"]>) => string;
  code128: (o: RenderOptions, d: ReturnType<BwipLib["drawingSVG"]>) => string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drawingSVG: () => any;
};

const cache = new Map<string, LinearParts | null>();

/** Encode `text` and split the SVG into viewBox + inner markup. Returns null when the text cannot be encoded. */
export function encodeLinear(lib: BwipLib, sym: LinearSym, text: string, fg = "#0E3B43"): LinearParts | null {
  const key = `${sym}|${fg}|${text}`;
  if (cache.has(key)) return cache.get(key)!;
  let out: LinearParts | null = null;
  try {
    const barcolor = fg.replace(/^#/, "");
    // PDF417: 3 data columns keep a short serial compact (≈ wallet-pass proportions); ec level 2 = recommended minimum.
    // (columns / eclevel / rowmult are BWIPP options that the bundled typings do not list.)
    const opts = (
      sym === "pdf417"
        ? { bcid: "pdf417", text, columns: 3, eclevel: 2, rowmult: 3, barcolor }
        : { bcid: "code128", text, height: 12, barcolor }
    ) as unknown as RenderOptions;
    const svg = sym === "pdf417" ? lib.pdf417(opts, lib.drawingSVG()) : lib.code128(opts, lib.drawingSVG());
    const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 100 30";
    const [, , w, h] = viewBox.split(/\s+/).map(Number);
    const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
    out = { viewBox, inner, w: w || 100, h: h || 30 };
  } catch {
    out = null;
  }
  if (cache.size > 300) cache.clear();
  cache.set(key, out);
  return out;
}

const LABEL: Record<LinearSym, string> = { pdf417: "PDF417", code128: "Code 128" };

/**
 * Display height for a given width. PDF417 rows are only stretched vertically (taller rows scan more easily;
 * module widths are untouched), never squashed below the symbol's natural ratio.
 */
export function linearHeight(sym: LinearSym, parts: LinearParts | null, width: number) {
  const min = Math.round(width * 0.3);
  if (sym === "code128" || !parts) return min;
  return Math.max(min, Math.round((width * parts.h) / parts.w));
}

export function LinearView({ sym, text, parts, width, height }: { sym: LinearSym; text: string; parts: LinearParts | null; width: number; height?: number }) {
  if (!parts) return <div className="px-3 py-2 text-center text-[10px] text-slate-500">تعذّر إنشاء الباركود — يُستخدم رقم البطاقة</div>;
  return (
    <svg
      viewBox={parts.viewBox}
      width={width}
      height={height ?? linearHeight(sym, parts, width)}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`${LABEL[sym]}: ${text}`}
      data-barcode={sym}
      data-value={text}
      style={{ display: "block" }}
      dangerouslySetInnerHTML={{ __html: parts.inner }}
    />
  );
}

/** Placeholder with the final size while the client loads the encoder. */
export function LinearSkeleton({ sym, width, height }: { sym: LinearSym; width: number; height?: number }) {
  return <div aria-hidden className="animate-pulse rounded bg-slate-100" data-barcode-loading={sym} style={{ width, height: height ?? Math.round(width * 0.3) }} />;
}
