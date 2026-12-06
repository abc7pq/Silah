import type { Metadata } from "next";

export const metadata: Metadata = { title: "المحافظ الرقمية" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
