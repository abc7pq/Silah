import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "إشعارات مخصصة", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
