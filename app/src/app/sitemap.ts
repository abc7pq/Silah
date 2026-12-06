import type { MetadataRoute } from "next";
import { publicOrigin } from "@/lib/publicUrl";

/** /sitemap.xml — the public marketing and legal pages (not /login: nothing to index there). URLs come from NEXT_PUBLIC_APP_URL (see .env.example). */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = publicOrigin();
  const pages: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/signup", priority: 0.8, changeFrequency: "monthly" },
    { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
    { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
    { path: "/data-protection", priority: 0.3, changeFrequency: "yearly" },
  ];
  return pages.map((p) => ({ url: `${base}${p.path}`, changeFrequency: p.changeFrequency, priority: p.priority }));
}
