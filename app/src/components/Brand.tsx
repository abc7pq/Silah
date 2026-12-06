/**
 * The Silah logo ("حلقة الوصل", brand v2, 2026-12-06): two rounded cards interlocked like chain links, the merchant
 * (gold) and the customer (mint). Drawn inline so it stays sharp at any size and needs no request.
 * Geometry in a 64×64 box: card A (6,12 36×26 r8), card B (22,26 36×26 r8), 6px strokes; A's right edge is redrawn
 * over B at the top crossing so the two read as interlocked. Same drawing as public/icon.svg and the PNG icons.
 */
const GOLD = "#D9A441";
const MINT = "#8FD3C8";
const TEAL = "#0E3B43";

function Links({ a = GOLD, b = MINT }: { a?: string; b?: string }) {
  return (
    <>
      <rect x="6" y="12" width="36" height="26" rx="8" fill="none" stroke={a} strokeWidth="6" />
      <rect x="22" y="26" width="36" height="26" rx="8" fill="none" stroke={b} strokeWidth="6" />
      <path d="M42 20 L42 32" stroke={a} strokeWidth="6" />
    </>
  );
}

/**
 * The mark. Default: the teal app-icon tile (works on any background). `bare`: the links alone, for dark surfaces
 * (header, footer) where a second teal tile would only add a box; `onLight` recolours the bare links for white.
 */
export function Mark({
  size = 32,
  className = "",
  bare = false,
  onLight = false,
}: {
  size?: number;
  className?: string;
  bare?: boolean;
  onLight?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
    >
      {bare ? (
        <Links a={onLight ? "#B98322" : GOLD} b={onLight ? TEAL : MINT} />
      ) : (
        <>
          <rect width="64" height="64" rx="15" fill={TEAL} />
          <g transform="translate(32 32) scale(0.7) translate(-32 -32)">
            <Links />
          </g>
        </>
      )}
    </svg>
  );
}

/** The one Silah lockup: mark + the Arabic name "صِلة". On dark surfaces (`light`) the bare links are used. */
export function Logo({ light = false, size = 32, className = "" }: { light?: boolean; size?: number; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-bold leading-none ${light ? "text-white" : "text-navy"} ${className}`}
      style={{ fontSize: Math.round(size * 0.62) }}
    >
      <Mark size={size} bare={light} />
      <span>صِلة</span>
    </span>
  );
}

/** Kept for existing imports (dashboard header, auth pages): the same lockup as {@link Logo}. */
export function Wordmark({ light = true, size = 22 }: { light?: boolean; size?: number }) {
  return <Logo light={light} size={Math.round(size * 1.45)} />;
}
