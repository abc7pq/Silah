import type { Metadata } from "next";

// same word as the dashboard menu item ("الإعدادات"); the plan tab is the section's first page
export const metadata: Metadata = { title: { default: "الإعدادات", template: "%s — صِلة" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
