import { redirect } from "next/navigation";

/** Short link (printed on posters / QR): /c/{slug} -> /join/{slug}. Keeps incoming utm params, otherwise tags the visit as utm_source=qr. */
export default async function ShortLink({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") q.set(k, v);
    else if (Array.isArray(v) && v[0]) q.set(k, v[0]);
  }
  if (![...q.keys()].some((k) => k.startsWith("utm_"))) q.set("utm_source", "qr");
  redirect(`/join/${encodeURIComponent(slug)}?${q.toString()}`);
}
