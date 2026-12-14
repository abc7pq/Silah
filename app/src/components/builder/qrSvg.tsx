// QrSvg: a real QR via qrcode's synchronous matrix → one SVG path (server- and client-safe, no hooks).
// Its own file since round 23: barcodeCore no longer imports qrcode, so a page that only shows PDF417 / Code128
// samples (the landing) does not ship the QR encoder. WalletPass reaches it through <QrSlot> (QrSlot.tsx).
import QRCode from "qrcode";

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
