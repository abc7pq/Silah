import Link from "next/link";
import { lockedMessage, type FeatureKey } from "@/config/plans";

/** Small lock glyph (the shared Icon set has none). */
export function LockGlyph({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </svg>
  );
}

/**
 * Locked state of a feature (since round 20 only a locked account meets it: the one plan includes everything): lock,
 * the Arabic message and «اشترك الآن» to the subscription page. Pure: usable from server and client components.
 */
export function PlanLock({ feature, className = "", children, message }: { feature: FeatureKey; className?: string; children?: React.ReactNode; message?: string }) {
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border border-amber/50 bg-amber-soft px-3 py-2.5 text-amber-900 ${className}`} role="note" data-testid={`plan-lock-${feature}`}>
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/70">
        <LockGlyph size={15} />
      </span>
      <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
        <p>{message ?? lockedMessage(feature)}</p>
        {children}
        <Link href="/dashboard/settings" className="mt-1 inline-flex min-h-9 items-center gap-1 font-semibold text-navy underline underline-offset-2 max-md:min-h-11">
          اشترك الآن
        </Link>
      </div>
    </div>
  );
}
