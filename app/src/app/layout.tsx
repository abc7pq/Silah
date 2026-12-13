import type { Metadata, Viewport } from "next";
import { Readex_Pro, Roboto_Mono } from "next/font/google";
import { publicOrigin } from "@/lib/publicUrl";
import "./globals.css";
import "./a11y.css";

/*
 * Fonts — brand v2 ("حلقة الوصل", 2026-12-06): Readex Pro for both Arabic and Latin (one family, one voice in both
 * scripts; OFL-1.1). Self-hosted by next/font, display: swap with metric-matched fallbacks. It is a variable font, so
 * one file per unicode subset covers every weight. `--font-ar` is the preloaded primary face (Arabic + Latin: the
 * digits of dates and counters are often the LCP text); `--font-en` is the same family as a second, non-preloaded
 * instance so the existing `.en` / `.kv` rules (Latin-only text, big numbers) keep working without changes.
 * Was IBM Plex Sans Arabic + Inter before the rebrand.
 */
const ar = Readex_Pro({ variable: "--font-ar", subsets: ["arabic", "latin"], display: "swap" });
const en = Readex_Pro({ variable: "--font-en", subsets: ["latin"], display: "swap", preload: false });
/* Round 22 (owner: slashed zeros): Readex Pro has no slashed zero, so card numbers and codes (.zero) use Roboto Mono,
   whose zero is slashed by default (the Google Fonts builds of JetBrains Mono and IBM Plex Mono only show a dotted one). Not preloaded: the browser fetches it only on pages that show a number with .zero. */
const mono = Roboto_Mono({ variable: "--font-mono", subsets: ["latin"], display: "swap", preload: false, weight: ["500", "600"] });

const DESCRIPTION = "صِلة — ولاء يقرّبك من عميلك. بطاقات ولاء رقمية داخل محفظة الجوال بدون تطبيقات.";

export const metadata: Metadata = {
  // absolute og:image / canonical URLs; NEXT_PUBLIC_APP_URL in production (see lib/publicUrl)
  metadataBase: new URL(publicOrigin()),
  title: { template: "%s — صِلة", default: "صِلة — بطاقات الولاء الرقمية" },
  description: DESCRIPTION,
  // og:image comes from app/opengraph-image.png (file convention, Silah-branded, 1200×630)
  openGraph: { type: "website", locale: "ar_SA", siteName: "صِلة", title: "صِلة — بطاقات الولاء الرقمية", description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0E3B43", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${ar.variable} ${en.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
