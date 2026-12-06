import type { Metadata } from "next";

// Used when this folder's page.tsx exports no title of its own (today it does, and the page's title wins).
export const metadata: Metadata = { title: { absolute: "قوالب البطاقات — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
