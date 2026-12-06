"use client";

import { useEffect, useState } from "react";
import type { FeatureKey } from "@/config/plans";
import { getPlanFeatures } from "@/app/dashboard/settings/plan-actions";

let cache: { at: number; p: Promise<FeatureKey[]> } | null = null;

/**
 * Features of the merchant's effective plan, for components that are not handed them by their page (card builder).
 * null while loading: callers render the normal (unlocked) UI until it is known; the server enforces either way.
 */
export function usePlanFeatures(): FeatureKey[] | null {
  const [features, setFeatures] = useState<FeatureKey[] | null>(null);
  useEffect(() => {
    let live = true;
    if (!cache || Date.now() - cache.at > 20_000) cache = { at: Date.now(), p: getPlanFeatures() };
    cache.p.then(
      (f) => live && setFeatures(f),
      () => {
        cache = null;
      },
    );
    return () => {
      live = false;
    };
  }, []);
  return features;
}
