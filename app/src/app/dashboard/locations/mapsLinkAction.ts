"use server";

import { currentMerchant } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";
import { resolveMapsText, type MapsLinkResult } from "@/lib/mapsLinkResolve";

/** A pasted Google Maps link → pin, for the signed-in merchant's location picker (onboarding and «الفروع»). Short links
 *  are followed here, on the server: a browser cannot read a cross-site redirect. 30 links per 10 minutes. */
export async function resolveMapsLink(text: string): Promise<MapsLinkResult> {
  const m = await currentMerchant();
  if (!m) return { ok: false, error: "انتهت الجلسة. سجّل الدخول من جديد." };
  if (!hit(`maps-link:${m.id}`, 30, 10 * 60e3).ok) return { ok: false, error: "محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة." };
  return resolveMapsText(text);
}
