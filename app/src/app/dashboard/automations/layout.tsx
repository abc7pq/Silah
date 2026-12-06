import type { Metadata } from "next";

// automations/[id]/page.tsx (engine-owned) exports "محرر الأتمتة — صِلة"; a layout's template only reaches child
// folders, so "%s" here keeps that title from getting the suffix twice.
export const metadata: Metadata = { title: { default: "الأتمتة", template: "%s" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
