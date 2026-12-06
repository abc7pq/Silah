import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "الصفحة غير موجودة" };

/** Unknown /dashboard/... URLs: show the dashboard 404 (src/app/dashboard/not-found.tsx) inside the shell. */
export default function DashboardMissing() {
  notFound();
}
