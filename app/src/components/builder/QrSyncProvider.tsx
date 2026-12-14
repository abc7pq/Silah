"use client";
// Makes every <QrSlot> below it draw its QR synchronously (server render included), as WalletPass did before round 23.
// Used by the dashboard layout; the landing leaves it out so its bundle has no QR encoder.
import { QrRendererContext } from "./QrSlot";
import { QrSvg } from "./qrSvg";

export function QrSyncProvider({ children }: { children: React.ReactNode }) {
  return <QrRendererContext.Provider value={QrSvg}>{children}</QrRendererContext.Provider>;
}
