import type { Metadata } from "next";

// The admin area is never indexed or followed; each page sets its own title (root template adds " — صِلة").
export const metadata: Metadata = { title: { default: "إدارة المنصة", template: "%s — إدارة صِلة" }, robots: { index: false, follow: false } };

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className="hc min-h-screen bg-canvas">{children}</div>;
}
