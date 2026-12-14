"use client";
// The QR inside a WalletPass preview (round 23). Under <QrSyncProvider> (the dashboard layout) it draws at once, on the
// server too, exactly as before. Elsewhere (the landing, whose sample cards all use PDF417) the encoder is loaded on
// demand in its own chunk, so it is never part of that page's JavaScript; a same-size placeholder shows meanwhile.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type QrProps = { text: string; size?: number };
/** QrSvg has no hooks, so it is called as a plain function (a component chosen at render time is not allowed). */
export type QrRender = (p: QrProps) => ReactNode;

export const QrRendererContext = createContext<QrRender | null>(null);

let loaded: QrRender | null = null;
let loading: Promise<QrRender> | null = null;

function loadQr(): Promise<QrRender> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import("./qrSvg").then((m) => (loaded = m.QrSvg));
  return loading;
}

export function QrSlot({ text, size = 104 }: QrProps) {
  const Sync = useContext(QrRendererContext);
  const [Lazy, setLazy] = useState<QrRender | null>(() => loaded);
  useEffect(() => {
    if (Sync || Lazy) return;
    let alive = true;
    loadQr()
      .then((c) => alive && setLazy(() => c))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [Sync, Lazy]);
  const render = Sync ?? Lazy;
  if (render) return render({ text, size });
  return <div aria-hidden="true" className="rounded bg-slate-100" style={{ width: size, height: size }} />;
}
