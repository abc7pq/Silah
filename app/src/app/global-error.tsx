"use client"; // error boundaries are Client Components

import { useEffect, useTransition } from "react";

/**
 * Last-resort boundary: replaces the ROOT layout when it fails, so it renders its own <html>/<body>
 * and does not get globals.css or the fonts — plain inline styles only, Arabic, RTL, one action.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const [pending, start] = useTransition();
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error && typeof error === "object" && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, minHeight: "100svh", display: "grid", placeItems: "center", background: "#F7F3EA", color: "#13252A", fontFamily: "'Readex Pro', 'IBM Plex Sans Arabic', Tahoma, 'Segoe UI', system-ui, sans-serif", padding: 16, boxSizing: "border-box" }}>
        <title>حدث خطأ — صِلة</title>
        <main role="alert" style={{ maxWidth: 440, width: "100%", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12, padding: "40px 24px", textAlign: "center", boxSizing: "border-box" }}>
          <div aria-hidden="true" style={{ width: 48, height: 48, margin: "0 auto 18px", borderRadius: 10, background: "#D9A441", color: "#0E3B43", display: "grid", placeItems: "center", fontSize: 27, fontWeight: 700 }}>ص</div>
          <h1 style={{ margin: 0, fontSize: 22, color: "#0E3B43" }}>حدث خطأ غير متوقع</h1>
          <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.8, color: "#566375" }}>تعذّر تحميل صِلة الآن بسبب خلل مؤقت من جهتنا. بياناتك محفوظة ولم يتغيّر فيها شيء.</p>
          <button
            type="button"
            onClick={() => start(() => retry())}
            disabled={pending}
            style={{ marginTop: 24, minHeight: 44, minWidth: 160, padding: "0 20px", border: 0, borderRadius: 8, background: "#0E3B43", color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          >
            {pending ? "جاري إعادة المحاولة…" : "إعادة المحاولة"}
          </button>
          {digest && (
            <p style={{ marginTop: 18, fontSize: 11, color: "#566375" }}>
              رمز المرجع للدعم: <bdi dir="ltr">{digest}</bdi>
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
