// Strip offer as small boxed labels, one per line (Apple Wallet strip style). Own file so server-rendered customer
// pages can use it without WalletPass.
import { textDir } from "./lib";
/** "فضي 5% · ذهبي 10% · ماسي 15%" -> three small boxed labels, one per line (Apple Wallet strip style). */
export function OfferChips({ text, center }: { text: string; center?: boolean }) {
  const parts = text.split(/\s+[·•+]\s+/).map((p) => p.trim()).filter(Boolean).slice(0, 3);
  return (
    <div className={`flex flex-col gap-1 ${center ? "items-center" : "items-start"}`} data-offer>
      {parts.map((p) => (
        <span key={p} className="line-clamp-2 max-w-full rounded-[5px] bg-white/[.92] px-1.5 py-[3px] text-[11px] font-medium leading-snug text-slate-900 shadow-[0_1px_2px_color-mix(in_oklch,var(--shadow-color)_15%,transparent)]">
          <bdi dir={textDir(p)}>{p}</bdi>
        </span>
      ))}
    </div>
  );
}
