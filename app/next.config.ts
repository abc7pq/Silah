import type { NextConfig } from "next";
import { createRequire } from "module";

/** Files in public/ have stable names (no content hash), so cache them for a day and revalidate in the background. */
const PUBLIC_CACHE = "public, max-age=86400, stale-while-revalidate=604800";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  // A separate build folder lets a production build / `next start` run beside the dev server
  // (e.g. NEXT_DIST_DIR=.next-perf npx next build).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // `.next-*` side builds (perf / review) are for measuring only and skip the type check; `npx tsc --noEmit` stays the
  // type gate there. Every other folder type-checks, including the production build into `.next.new` (deploy.sh builds
  // beside the live `.next` and swaps it in before the restart).
  typescript: { ignoreBuildErrors: /^.next-/.test(process.env.NEXT_DIST_DIR || "") },
  // Classic dynamic rendering: pages read the DB and session cookies per request.
  serverExternalPackages: ["@prisma/adapter-pg", "pg", "bcryptjs"],
  compress: true,
  poweredByHeader: false,
  // The CSV import (dashboard/customers/actions.ts importCustomers) is a server action whose rows arrive in the action
  // body; the client refuses files over 2 MB (HeaderActions.tsx), so the server limit must sit above that, not at the
  // 1 MB default that made every 1–2 MB import fail with an opaque error.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      // Security headers on every response (A23 / L25). No page is meant to be embedded, so framing is refused
      // (X-Frame-Options + CSP frame-ancestors for clickjacking). The CSP is limited to directives that cannot break
      // Next's inline / eval'd scripts in dev or prod (a script-src policy would need per-request nonces via a proxy).
      // camera=(self): the scanner reads QR codes with the camera; nothing else asks for device features.
      { source: "/:path*", headers: SECURITY_HEADERS },
      // HSTS only when the request reached the proxy over https (a plain-http dev server never sends it).
      // includeSubDomains: every silah.win host is https (QA 2026-12-08). No «preload»: that is a commitment to browsers
      // that takes months to undo, so it is the owner's call.
      { source: "/:path*", has: [{ type: "header", key: "x-forwarded-proto", value: "https" }], headers: [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] },
      { source: "/samples/:path*", headers: [{ key: "Cache-Control", value: PUBLIC_CACHE }] },
      { source: "/icon.svg", headers: [{ key: "Cache-Control", value: PUBLIC_CACHE }] },
    ];
  },
  // Short paths people type by hand land on the dashboard section instead of a 404.
  async redirects() {
    const sections = ["cards", "customers", "locations", "managers", "settings"];
    // Round 16 removed pages that only pretended to work (inbox, campaigns, automations editor, services, webhooks,
    // integrations, notification settings, card settings): their old addresses land on the closest real page.
    const removed: [string, string][] = [
      ["/dashboard/messages", "/dashboard/messages/push"],
      ["/dashboard/messages/campaigns", "/dashboard/messages/push"],
      ["/dashboard/automations/:path*", "/dashboard/messages/auto-push"],
      ["/dashboard/settings/integrations", "/dashboard/settings"],
      ["/dashboard/settings/services", "/dashboard/settings"],
      ["/dashboard/settings/webhooks", "/dashboard/settings"],
      ["/dashboard/settings/notifications", "/dashboard/settings/personal"],
      ["/dashboard/cards/settings", "/dashboard/cards"],
    ];
    return [
      ...sections.map((s) => ({ source: `/${s}`, destination: `/dashboard/${s}`, permanent: false })),
      { source: "/messages", destination: "/dashboard/messages/push", permanent: false },
      { source: "/automations", destination: "/dashboard/messages/auto-push", permanent: false },
      ...removed.map(([source, destination]) => ({ source, destination, permanent: false })),
      { source: "/templates", destination: "/dashboard/cards/templates", permanent: false },
      { source: "/dashboard/templates", destination: "/dashboard/cards/templates", permanent: false },
    ];
  },
};

// ANALYZE=true npx next build --webpack → treemaps of every bundle in <distDir>/analyze/.
// The analyzer is a devDependency: loaded only when asked, so `next start` after `npm ci --omit=dev` still reads this config.
function withAnalyzer(config: NextConfig): NextConfig {
  if (process.env.ANALYZE !== "true") return config;
  const req = createRequire(import.meta.url);
  const analyzer = req("@next/bundle-analyzer") as (o: { enabled: boolean }) => (c: NextConfig) => NextConfig;
  return analyzer({ enabled: true })(config);
}
export default withAnalyzer(nextConfig);
