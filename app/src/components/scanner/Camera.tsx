"use client";

import { useEffect, useRef, useState } from "react";

type Ctl = { stop: () => Promise<void>; clear: () => void; getState?: () => number };

/**
 * html5-qrcode wrapper (QR, PDF417, Code128). `paused` ignores reads without stopping the stream
 * (kiosk keeps the camera running between customers). The latest `onCode` is read via ref so
 * re-renders never restart the camera.
 */
export function CameraView({
  id,
  onCode,
  paused = false,
  className = "",
  box = 230,
}: {
  id: string;
  onCode: (text: string) => void;
  paused?: boolean;
  className?: string;
  box?: number;
}) {
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const cb = useRef(onCode);
  const pausedRef = useRef(paused);
  useEffect(() => {
    cb.current = onCode;
    pausedRef.current = paused;
  });

  useEffect(() => {
    let ctl: Ctl | null = null;
    let cancelled = false;
    let started = false;
    const halt = (c: Ctl) => {
      try {
        c.stop().then(() => c.clear()).catch(() => {});
      } catch {
        /* not running */
      }
    };
    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import("html5-qrcode");
        if (cancelled) return;
        // Card barcodes: QR (default), PDF417 (wallet-style) and Code128 (older cards). The native BarcodeDetector
        // (Chrome/Android) decodes PDF417 much more reliably than the JS fallback, so use it when available.
        const s = new Html5Qrcode(id, {
          verbose: false,
          formatsToSupport: [F.QR_CODE, F.PDF_417, F.CODE_128],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        ctl = s as unknown as Ctl;
        await s.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: box, height: box } },
          (text) => {
            if (pausedRef.current) return;
            cb.current(text);
          },
          () => {},
        );
        started = true;
        if (cancelled) return halt(ctl);
        setReady(true);
      } catch (e) {
        if (cancelled) return;
        const m = String((e as Error)?.message ?? e);
        setErr(
          /Permission|NotAllowed/i.test(m)
            ? "لم يتم السماح بالوصول للكاميرا. اسمح بالكاميرا من إعدادات المتصفح، أو ابحث عن العميل يدويًا."
            : "تعذّر تشغيل الكاميرا على هذا الجهاز. ابحث عن العميل يدويًا بالرقم أو الجوال.",
        );
      }
    })();
    return () => {
      cancelled = true;
      if (ctl && started) halt(ctl);
    };
  }, [id, box]);

  return (
    <div className={`relative overflow-hidden bg-[#061A1D] [&_#qr-shaded-region]:hidden! ${className}`}>
      <div id={id} className="absolute inset-0" />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-[3px] border-amber shadow-[0_0_0_9999px_rgba(11,15,23,.55)]"
        style={{ width: box + 10, height: box + 10 }}
      />
      {!ready && !err && <div className="absolute inset-x-0 bottom-6 text-center text-xs text-white/70">جاري تشغيل الكاميرا…</div>}
      {err && <div className="absolute inset-x-5 bottom-6 rounded-xl bg-white/95 p-3 text-center text-sm text-bad">{err}</div>}
    </div>
  );
}
