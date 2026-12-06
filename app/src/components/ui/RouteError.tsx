"use client";
import { useEffect, useSyncExternalStore, useTransition } from "react";

/**
 * Arabic fallback UI for the route-segment error boundaries (error.tsx files).
 * Says what happened (server error vs. no connection) and offers ONE action: «إعادة المحاولة» (retry()).
 * The digest (server error id) is shown small so support can match it to the server log.
 */

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
const isOnline = () => navigator.onLine;

function Alert() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}
function Offline() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11 5M12 20h.01" />
    </svg>
  );
}
function Retry({ spin }: { spin: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={spin ? "motion-safe:animate-spin" : ""}>
      <path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

export function RouteError({
  error,
  retry,
  title,
  body = "حدث خلل مؤقت من جهتنا أثناء جلب البيانات. بياناتك محفوظة ولم يتغيّر فيها شيء.",
  variant = "dash",
}: {
  error: unknown;
  retry: () => void;
  /** what failed, e.g. «تعذّر تحميل قاعدة العملاء» */
  title: string;
  body?: string;
  /** dash: inside the dashboard shell · page: full-height centred (public, scanner, customer card pages) */
  variant?: "dash" | "page";
}) {
  const online = useSyncExternalStore(subscribe, isOnline, () => true);
  const [pending, start] = useTransition();
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error && typeof error === "object" && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";

  const box = (
    <div className="mx-auto w-full max-w-lg rounded-xl border border-line bg-white px-6 py-10 text-center shadow-sm" data-testid="route-error" role="alert">
      <span className={`mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full ${online ? "bg-bad-soft text-bad" : "bg-amber-soft text-amber-800"}`}>
        {online ? <Alert /> : <Offline />}
      </span>
      <h1 className="text-xl font-bold text-navy">{online ? title : "لا يوجد اتصال بالإنترنت"}</h1>
      <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-mut">
        {online ? body : "يبدو أن جهازك غير متصل الآن. تحقّق من الاتصال ثم أعد المحاولة؛ لم يُفقد شيء."}
      </p>
      <button type="button" className="btn mt-6 min-w-40" onClick={() => start(() => retry())} disabled={pending} aria-busy={pending}>
        <Retry spin={pending} /> {pending ? "جاري إعادة المحاولة…" : "إعادة المحاولة"}
      </button>
      {digest && (
        <p className="mt-5 text-[11px] text-mut">
          رمز المرجع للدعم: <bdi className="en select-all" dir="ltr">{digest}</bdi>
        </p>
      )}
    </div>
  );

  if (variant === "page")
    return <main className="grid min-h-[100svh] place-items-center bg-surface px-4 py-12 text-ink">{box}</main>;
  return <main className="px-4 pb-28 pt-8 md:px-[26px] md:pt-12">{box}</main>;
}
