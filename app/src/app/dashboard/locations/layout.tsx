import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "المواقع والفروع", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
