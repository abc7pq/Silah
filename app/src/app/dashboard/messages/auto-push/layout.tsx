import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "أتمتة الإشعارات", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
