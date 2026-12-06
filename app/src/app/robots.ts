import type { MetadataRoute } from "next";
import { publicOrigin } from "@/lib/publicUrl";

/** /robots.txt — public marketing pages only; the dashboard, APIs and customer cards are private. */
export default function robots(): MetadataRoute.Robots {
  const base = publicOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/privacy", "/terms", "/data-protection", "/signup"],
        disallow: ["/dashboard/", "/api/", "/app/", "/p/", "/join/", "/c/", "/scanner"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
