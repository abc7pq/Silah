import { redirect } from "next/navigation";

type SP = Record<string, string | string[] | undefined>;

/**
 * The «تفعيل الإشعارات؟» step after joining was removed in round 17 (owner, 2026-12-12): the join form asks the browser
 * directly, wallet cards need no prompt, and the card page keeps «تفعيل الإشعارات». Old links land on the card.
 */
export default async function PushOptInPage({ params, searchParams }: { params: Promise<{ serial: string }>; searchParams: Promise<SP> }) {
  const serial = encodeURIComponent((await params).serial);
  const sp = await searchParams;
  const via = sp.via === "apple" || sp.via === "google" ? `&via=${sp.via}` : "";
  redirect(`/app/${serial}?new=1${via}`);
}
