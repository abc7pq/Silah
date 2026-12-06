import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "إرسال إشعار", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
