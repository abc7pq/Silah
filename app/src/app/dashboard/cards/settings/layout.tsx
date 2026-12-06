import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "إعدادات البطاقات — صِلة", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
