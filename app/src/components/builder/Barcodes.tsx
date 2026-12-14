// Synchronous, real barcode renderers for SERVER components (the PWA card, details page …).
// bwip-js is imported statically here, so do not import this file from client components — they use
// <LazyLinear> from ./LazyBarcode (loads the encoder on demand) and QrSvg from ./qrSvg (or <QrSlot>).
import { code128, drawingSVG, pdf417 } from "bwip-js/browser";
import { encodeLinear, LinearView, type BwipLib } from "./barcodeCore";
import { QrSvg } from "./qrSvg";

export { QrSvg };

const LIB: BwipLib = { pdf417, code128, drawingSVG };

/** Real, scannable PDF417 of `text` (the card serial). `seed` is the old prop name, kept for compatibility. */
export function Pdf417Svg({ text, seed, width = 190, height, fg = "#0E3B43" }: { text?: string; seed?: string; width?: number; height?: number; fg?: string }) {
  const t = text ?? seed ?? "silah";
  return <LinearView sym="pdf417" text={t} parts={encodeLinear(LIB, "pdf417", t, fg)} width={width} height={height} />;
}

/** Real Code 128 (older cards saved with the "code128" setting keep working). */
export function Code128Svg({ text, width = 190, height, fg = "#0E3B43" }: { text: string; width?: number; height?: number; fg?: string }) {
  return <LinearView sym="code128" text={text} parts={encodeLinear(LIB, "code128", text, fg)} width={width} height={height} />;
}

/** Barcode for a card's barcode setting (QR / PDF417 / Code128); null for "none". */
export function CardBarcode({ mode, text, size = 104, width = 186 }: { mode: "qr" | "pdf417" | "code128" | "none"; text: string; size?: number; width?: number }) {
  if (mode === "none") return null;
  if (mode === "pdf417") return <Pdf417Svg text={text} width={width} />;
  if (mode === "code128") return <Code128Svg text={text} width={width} />;
  return <QrSvg text={text} size={size} />;
}
