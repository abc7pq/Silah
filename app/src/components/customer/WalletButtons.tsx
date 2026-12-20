"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import type { Device } from "./lib";

export type WalletAvail = { apple: boolean; google: boolean };

/** Google's "G" mark, drawn inline (no external asset). */
function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" />
      <path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-3.8V7.5H3.1a10 10 0 0 0 0 9z" />
      <path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5L6.4 10C7.2 7.8 9.4 6 12 6z" />
    </svg>
  );
}

/**
 * Real wallet buttons. Apple → GET /api/pass/{serial}/apple (a signed .pkpass; Safari on iPhone opens the Wallet
 * sheet). Google → GET /api/pass/{serial}/google (302 to the signed "Save to Google Wallet" link).
 * Only the wallets the server is configured for are offered; iPhone sees Apple, Android sees Google, desktop both.
 */
export function WalletButtons({ serial, device, avail, wallet, compact = false }: { serial: string; device: Device; avail: WalletAvail; /** where the card is (lib/wallet/state.ts): a registered iPhone / a confirmed Google save */ wallet: { apple: boolean; google: boolean }; compact?: boolean }) {
  const showApple = avail.apple && device !== "Android";
  const showGoogle = avail.google && device !== "iPhone";
  if (!showApple && !showGoogle) return null;
  const base = `flex w-full items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold transition active:scale-[.99] ${compact ? "min-h-11 py-2.5" : "min-h-12 py-3"}`;
  return (
    <div className="space-y-2" data-wallet-buttons>
      {showApple && (
        <a href={`/api/pass/${serial}/apple`} className={`${base} bg-black text-white ring-1 ring-white/15`} data-wallet="apple" rel="nofollow">
          <Icon name="apple" size={18} strokeWidth={2} />
          {wallet.apple ? "في Apple Wallet ✓ — تحديث البطاقة" : "أضف إلى Apple Wallet"}
        </a>
      )}
      {showGoogle && (
        <a href={`/api/pass/${serial}/google`} className={`${base} bg-white text-[#1F1F1F] ring-1 ring-black/10`} data-wallet="google" rel="nofollow">
          <GoogleMark />
          {wallet.google ? "في Google Wallet ✓ — تحديث البطاقة" : "أضف إلى Google Wallet"}
        </a>
      )}
    </div>
  );
}

/**
 * Right after issuing with "Add to Apple/Google Wallet": opens the wallet once automatically (the .pkpass sheet on
 * iPhone / the Google save page) and keeps a visible button in case the browser blocked the navigation.
 */
export function WalletHandoff({ provider, serial }: { provider: "apple" | "google"; serial: string }) {
  const [opened, setOpened] = useState(false);
  const href = `/api/pass/${serial}/${provider}`;
  const name = provider === "apple" ? "Apple Wallet" : "Google Wallet";
  useEffect(() => {
    // open the wallet once per browser session (not again when the customer comes back to this page)
    const key = `silah:wallet-handoff:${provider}:${serial}`;
    let already = false;
    try {
      already = sessionStorage.getItem(key) === "1";
      if (!already) sessionStorage.setItem(key, "1");
    } catch {}
    const t = setTimeout(
      () => {
        setOpened(true);
        // an API endpoint (file download / external redirect), not a Next page: a full navigation is the right tool
        if (!already) window.location.assign(new URL(href, window.location.origin).toString());
      },
      already ? 0 : 700,
    );
    return () => clearTimeout(t);
  }, [href, provider, serial]);
  return (
    <div role="status" className="mb-3 flex items-center gap-3 rounded-2xl bg-white/[.08] px-3.5 py-3 ring-1 ring-white/10" data-wallet-handoff={provider}>
      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-navy">
        {provider === "apple" ? <Icon name="apple" size={18} strokeWidth={2} className="text-black" /> : <GoogleMark />}
      </span>
      <div className="min-w-0 flex-1 text-[13px] leading-5 text-white/85">
        {opened ? (
          <>
            إن لم تُفتح <bdi>{name}</bdi> تلقائيًا، اضغط «إضافة» هنا.
          </>
        ) : (
          <>
            جاري فتح <bdi>{name}</bdi> لإضافة بطاقتك…
          </>
        )}
      </div>
      <a href={href} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-amber px-4 text-[13px] font-semibold text-navy">
        إضافة
      </a>
    </div>
  );
}
