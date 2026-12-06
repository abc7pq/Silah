/**
 * Measurement ids a merchant stores on a card (card builder → «معرّفات التحليلات») and what the customer pages do with
 * them. Pure module (no server-only, no React) so the customer-page loader, the server pages and the tests share it.
 *
 * Only ids that match the vendor's public format are ever handed to the browser: the loader builds every script URL and
 * every init call from these validated values, never from raw settings, so a stray `<script>` or quote in the settings
 * cannot reach the customer page. `settings.analyticsScript` (free-form) is deliberately NOT injected.
 */
export type AnalyticsProvider = "ga" | "gtm" | "metaPixel" | "tiktok";

export type AnalyticsIds = Partial<Record<AnalyticsProvider, string>>;

const SHAPE: Record<AnalyticsProvider, RegExp> = {
  ga: /^G-[A-Z0-9]{4,20}$/,
  gtm: /^GTM-[A-Z0-9]{4,12}$/,
  metaPixel: /^\d{8,20}$/,
  tiktok: /^[A-Z0-9]{10,30}$/,
};

/** Human names for the consent banner, in the order they are listed. */
export const PROVIDER_LABEL: Record<AnalyticsProvider, string> = {
  ga: "Google Analytics",
  gtm: "Google Tag Manager",
  metaPixel: "Meta Pixel",
  tiktok: "TikTok Pixel",
};

/** The ids that are well-formed, upper-cased where the vendor is case-insensitive; empty object when none is usable. */
export function validAnalyticsIds(raw: Partial<Record<string, unknown>> | null | undefined): AnalyticsIds {
  const out: AnalyticsIds = {};
  for (const k of Object.keys(SHAPE) as AnalyticsProvider[]) {
    const v = String(raw?.[k] ?? "").trim();
    const norm = k === "metaPixel" ? v : v.toUpperCase();
    if (v && SHAPE[k].test(norm)) out[k] = norm;
  }
  return out;
}

export const hasAnalytics = (ids: AnalyticsIds) => Object.keys(ids).length > 0;

/**
 * The card page's URL carries the serial, the card's bearer key. Meta, TikTok and a GTM container send the page URL
 * as they see it and cannot be told otherwise, so on the card page only GA4 is loaded, with `page_location` and
 * `page_path` overridden to `/app/card` (see components/customer/Analytics). The others run on the issue page, whose
 * URL is public, where they also receive the sign-up event.
 */
export const cardPageIds = (ids: AnalyticsIds): AnalyticsIds => (ids.ga ? { ga: ids.ga } : {});
export const CARD_PAGE_PATH = "/app/card";

/** Providers present, in banner order. */
export const providersOf = (ids: AnalyticsIds) => (Object.keys(SHAPE) as AnalyticsProvider[]).filter((k) => !!ids[k]);

/**
 * The visitor's choice, kept on the device per merchant (consent is given to that merchant's measurement, not to the
 * platform). Adding a provider later re-asks: a choice only covers the providers it was shown.
 */
export const CONSENT_VERSION = 1;
export const consentKey = (merchantId: string) => `silah-analytics:${merchantId}`;

export type AnalyticsConsent = { v: number; choice: "accept" | "reject"; at: number; providers: AnalyticsProvider[] };

export function parseConsent(json: string | null | undefined): AnalyticsConsent | null {
  if (!json) return null;
  try {
    const c = JSON.parse(json) as Partial<AnalyticsConsent>;
    if (c?.v !== CONSENT_VERSION || (c.choice !== "accept" && c.choice !== "reject") || !Array.isArray(c.providers)) return null;
    return { v: CONSENT_VERSION, choice: c.choice, at: Number(c.at) || 0, providers: c.providers.filter((p): p is AnalyticsProvider => p in SHAPE) };
  } catch {
    return null;
  }
}

/** A stored choice applies when it covers every provider the page wants to load (reject covers them as long as none is new). */
export function consentCovers(c: AnalyticsConsent | null, providers: AnalyticsProvider[]) {
  return !!c && providers.every((p) => c.providers.includes(p));
}
