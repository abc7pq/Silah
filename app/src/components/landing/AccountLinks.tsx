"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

/**
 * Landing header links: «دخول / ابدأ مجانًا» for visitors, «لوحة التحكم» for a signed-in owner (QA 2026-12-08). The
 * page is static, so this reads the script-visible hint cookie set beside the session (lib/auth.ts SIGNED_IN_HINT);
 * the server always renders the visitor links, and the swap happens after hydration.
 */
const signedIn = () => /(?:^|;\s*)silah_in=1(?:;|$)/.test(document.cookie);
// React keeps the server value after hydration until the store signals a change, so signal once right after mount
const onceAfterMount = (changed: () => void) => {
  const t = setTimeout(changed, 0);
  return () => clearTimeout(t);
};

export function useSignedIn() {
  return useSyncExternalStore(onceAfterMount, signedIn, () => false);
}

export function AccountLinks({ loginClass, startClass, dashClass, onClick }: { loginClass: string; startClass: string; dashClass?: string; onClick?: () => void }) {
  if (useSignedIn())
    return (
      <Link href="/dashboard" onClick={onClick} className={dashClass ?? startClass} data-account-links="in">
        لوحة التحكم
      </Link>
    );
  return (
    <>
      <Link href="/login" onClick={onClick} className={loginClass}>
        دخول
      </Link>
      <Link href="/signup" onClick={onClick} className={startClass}>
        ابدأ مجانًا
      </Link>
    </>
  );
}
