import type { Metadata } from "next";

// Next applies a layout's title.template to child folders only, never to the page in its own folder. Pages in
// cards/templates, cards/new and cards/[id]/{edit,poster,kit} (builder-owned) export titles that already end in
// " — صِلة", so this section uses "%s" and every child title here spells out the suffix itself.
export const metadata: Metadata = { title: { default: "بطاقاتي", template: "%s" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
