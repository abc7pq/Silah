import type { Metadata, Viewport } from "next";
import { cache } from "react";
import { configFromRow } from "@/lib/cardModel";
import { cardPageIds, hasAnalytics, validAnalyticsIds } from "@/lib/analytics";
import { findPass as findPassRaw } from "@/components/customer/server";
import { privacyTexts } from "@/components/customer/lib";
import { Analytics } from "@/components/customer/Analytics";

const BG = "#061A1D";
// one query per request for generateMetadata + the layout body
const findPass = cache(findPassRaw);

/** iOS launch screens (portrait) for the home-screen card: [css width, css height, device pixel ratio]. */
const SPLASH: [number, number, number][] = [
  [375, 667, 2],
  [414, 896, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
];

export async function generateMetadata({ params }: { params: Promise<{ serial: string }> }): Promise<Metadata> {
  const cc = await findPass((await params).serial);
  if (!cc) return { title: "بطاقتي" };
  const cfg = configFromRow(cc.card);
  const brand = cfg.info.companyName || cc.card.name;
  return {
    title: `${cc.card.name} — ${brand}`,
    description: cfg.info.description || undefined,
    // per-card manifest: start_url = this card, so the home-screen icon opens straight onto it
    manifest: `/app/${cc.code}/manifest.webmanifest`,
    appleWebApp: {
      capable: true,
      title: brand.slice(0, 20),
      statusBarStyle: "black-translucent",
      startupImage: SPLASH.map(([w, h, r]) => ({
        url: `/splash/ios-${w}x${h}@${r}x.png`,
        media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
      })),
    },
    // iOS ignores SVG touch icons: a 180×180 PNG (full-bleed, iOS rounds the corners itself)
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }], apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }] },
    formatDetection: { telephone: false, email: false, address: false },
    // Next emits only the standard mobile-web-app-capable; older iOS needs the apple- name for standalone launches
    other: { "apple-mobile-web-app-capable": "yes" },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { themeColor: BG, viewportFit: "cover", colorScheme: "dark" };

export default async function PassLayout({ children, params }: { children: React.ReactNode; params: Promise<{ serial: string }> }) {
  // merchant measurement tags (consent-gated, see components/customer/Analytics): on the card page and its sub-pages,
  // never for a card the customer removed
  const cc = await findPass((await params).serial);
  const cfg = cc ? configFromRow(cc.card) : null;
  // GA4 only here (the URL holds the serial; see lib/analytics cardPageIds)
  const ids = cfg ? cardPageIds(validAnalyticsIds(cfg.settings.analytics)) : {};
  const brand = cfg ? cfg.info.companyName || cc!.card.name : "";
  return (
    <div className="min-h-dvh overflow-x-clip bg-[#061A1D] text-white [color-scheme:dark]">
      {/* page background behind iOS rubber-band scrolling / the notch area (body is white elsewhere in the app) */}
      <style>{`html,body{background:${BG}}html{overscroll-behavior-x:none}`}</style>
      {cc && cfg && cc.status !== "removed" && hasAnalytics(ids) && (
        <div className="mx-auto max-w-md px-[max(16px,env(safe-area-inset-left))] pt-[max(12px,env(safe-area-inset-top))]">
          <Analytics ids={ids} merchantId={cc.card.merchantId} brand={brand} policy={privacyTexts(cfg, brand).full} serial={cc.code} dark />
        </div>
      )}
      {children}
    </div>
  );
}
