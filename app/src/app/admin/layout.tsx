import type { Metadata } from "next";

// The admin area is never indexed or followed; each page sets its own title (root template adds " — صِلة").
// Rendered per request: whether /admin exists depends on ADMIN_* env read at run time. A static build would freeze a
// 404 (or the form) into the build, so a changed env would need a rebuild instead of a restart.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: { default: "إدارة المنصة", template: "%s — إدارة صِلة" }, robots: { index: false, follow: false } };

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className="hc min-h-screen bg-canvas">{children}</div>;
}
