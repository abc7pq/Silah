import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "الحملات البريدية", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
