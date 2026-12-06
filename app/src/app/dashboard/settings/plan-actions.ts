"use server";

import { currentMerchant } from "@/lib/auth";
import { planFeatures } from "@/lib/limits";
import type { FeatureKey } from "@/config/plans";

/** The features of the signed-in merchant's effective plan (Business during the trial), for client-side lock states. */
export async function getPlanFeatures(): Promise<FeatureKey[]> {
  const m = await currentMerchant();
  return m ? planFeatures(m) : [];
}
