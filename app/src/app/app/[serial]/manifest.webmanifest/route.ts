import { configFromRow } from "@/lib/cardModel";
import { findPass } from "@/components/customer/server";

/** Per-card PWA manifest: installing from /app/{serial} (or its details page) opens straight onto that card. */
export async function GET(_req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return new Response("Not found", { status: 404 });
  const cfg = configFromRow(cc.card);
  const name = cfg.info.companyName || cc.card.name;
  const start = `/app/${cc.code}`;
  return Response.json(
    {
      id: start,
      name: `${name} — ${cc.card.name}`,
      short_name: name.slice(0, 12),
      description: cfg.info.description || "بطاقة ولاء رقمية",
      start_url: start,
      scope: start,
      display: "standalone",
      // no orientation lock: the full-screen barcode can be turned to landscape
      dir: "rtl",
      lang: "ar",
      background_color: "#061A1D",
      theme_color: "#061A1D",
      icons: [
        { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
        { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } },
  );
}
