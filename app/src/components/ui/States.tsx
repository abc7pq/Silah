import Link from "next/link";
import { Icon } from "@/components/Icon";

/*
 * Shared Arabic empty / loading states (server-safe: no hooks). Error boundaries use RouteError (client).
 * Every state says what happened and offers ONE next action.
 */

export type StateAction = { href: string; label: string; icon?: string };

/** "Nothing here yet" / "nothing matches" block: icon, title, one sentence, one action. */
export function EmptyState({
  icon = "search",
  title,
  body,
  action,
  children,
  testId = "empty-state",
  className = "",
  bare = false,
  heading = "h2",
  compact = false,
}: {
  icon?: string;
  title: string;
  body?: React.ReactNode;
  /** the ONE next action: a link, or any element (a button that opens a modal…) */
  action?: StateAction | React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
  className?: string;
  /** no card frame (inside a table cell or an existing box) */
  bare?: boolean;
  /** h1 when the state IS the page (404), h2 inside a page; "p" for a chart / panel placeholder that is not a section */
  heading?: "h1" | "h2" | "h3" | "p";
  /** smaller padding, icon and title (inside a dashboard chart card) */
  compact?: boolean;
}) {
  const H = heading;
  const a = action && typeof action === "object" && "href" in (action as object) ? (action as StateAction) : null;
  return (
    <div className={`${bare ? "" : "box"} grid place-items-center gap-2 px-5 ${compact ? "py-6" : "py-10"} text-center ${className}`} data-testid={testId}>
      <span className={`grid place-items-center rounded-full bg-amber-soft text-amber-800 ${compact ? "h-10 w-10" : "h-12 w-12"}`} aria-hidden="true">
        <Icon name={icon} size={compact ? 18 : 22} />
      </span>
      <H className={`font-bold text-navy ${compact ? "text-sm" : "text-base"}`}>{title}</H>
      {body && <p className={`max-w-md text-mut ${compact ? "text-xs leading-6" : "text-sm leading-7"}`}>{body}</p>}
      {children}
      {a ? (
        <Link href={a.href} className="btn mt-2">
          {a.icon && <Icon name={a.icon} size={15} />} {a.label}
        </Link>
      ) : action ? (
        <div className="mt-2">{action as React.ReactNode}</div>
      ) : null}
    </div>
  );
}

/** One grey placeholder bar. */
export function Skel({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block rounded-md bg-line/70 motion-safe:animate-pulse ${className}`} />;
}

/**
 * Loading skeleton for a dashboard page (rendered by loading.tsx inside the dashboard shell).
 * kind: "table" (list pages), "tiles" (KPI grid + chart), "cards" (card grid), "form" (settings).
 */
export function PageSkeleton({ kind = "table", label = "جاري تحميل الصفحة…" }: { kind?: "table" | "tiles" | "cards" | "form"; label?: string }) {
  return (
    <main className="px-4 pb-28 pt-5 md:px-[26px] md:pt-[22px]" aria-busy="true" data-testid="page-skeleton">
      <p className="sr-only" role="status">{label}</p>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Skel className="h-7 w-44" />
        <div className="flex gap-2">
          <Skel className="h-10 w-24" />
          <Skel className="h-10 w-28" />
        </div>
      </div>
      {(kind === "tiles" || kind === "table") && (
        <div className="mb-4 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="box">
              <Skel className="h-7 w-16" />
              <Skel className="mt-3 h-3.5 w-28" />
            </div>
          ))}
        </div>
      )}
      {kind === "table" && (
        <div className="box p-0">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-0">
              <Skel className="h-8 w-8 shrink-0 rounded-full" />
              <Skel className="h-3.5 w-32" />
              <Skel className="hidden h-3.5 w-24 sm:block" />
              <Skel className="ms-auto h-3.5 w-16" />
            </div>
          ))}
        </div>
      )}
      {kind === "tiles" && (
        <div className="grid gap-3.5 lg:grid-cols-2">
          <div className="box"><Skel className="h-48 w-full" /></div>
          <div className="box"><Skel className="h-48 w-full" /></div>
        </div>
      )}
      {kind === "cards" && (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="box">
              <Skel className="h-40 w-full rounded-xl" />
              <Skel className="mt-3 h-4 w-32" />
              <Skel className="mt-2 h-3.5 w-20" />
            </div>
          ))}
        </div>
      )}
      {kind === "form" && (
        <div className="box max-w-3xl">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="mb-4">
              <Skel className="mb-2 h-3.5 w-24" />
              <Skel className="h-11 w-full" />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

/** Mobile skeleton for the customer-facing card pages (/app, /join) and the scanner. */
export function PassSkeleton({ label = "جاري تحميل البطاقة…", dark = false }: { label?: string; dark?: boolean }) {
  return (
    <main className={`mx-auto min-h-screen max-w-md px-4 pb-14 pt-6 ${dark ? "bg-navy" : ""}`} aria-busy="true" data-testid="pass-skeleton">
      <p className="sr-only" role="status">{label}</p>
      <Skel className="mx-auto h-5 w-40" />
      <Skel className="mt-5 h-[420px] w-full rounded-2xl" />
      <Skel className="mt-5 h-12 w-full rounded-xl" />
      <Skel className="mt-3 h-12 w-full rounded-xl" />
    </main>
  );
}

/** Full-height notice for customer-facing pages (/app, /join): Silah-neutral, no dashboard links, one action. */
export function PublicNotice({ icon = "card", title, body, action }: { icon?: string; title: string; body: string; action: StateAction }) {
  return (
    <main className="grid min-h-[100svh] place-items-center bg-surface px-4 py-12 text-ink" data-testid="public-notice">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-white px-6 py-10 text-center shadow-sm">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-amber-soft text-amber-800" aria-hidden="true">
          <Icon name={icon} size={24} />
        </span>
        <h1 className="text-xl font-bold text-navy">{title}</h1>
        <p className="mt-2 text-sm leading-7 text-mut">{body}</p>
        <Link href={action.href} className="btn mt-6 w-full">
          {action.icon && <Icon name={action.icon} size={16} />} {action.label}
        </Link>
      </div>
    </main>
  );
}

/** Inline message when a server action / fetch fails (network down, 500, timeout): what happened + what to do. */
export const ACTION_FAILED = "تعذّر الاتصال بالخادم فلم يُنفَّذ الإجراء. تحقّق من الاتصال ثم أعد المحاولة.";

/** Awaits a server action; resolves to null instead of throwing when the request fails (so the page is not replaced by the error boundary). */
export async function attempt<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.error(e);
    return null;
  }
}
