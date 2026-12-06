"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Root error boundary: pages outside the sections below (landing, login, sign-up, /c, /p) and errors in the dashboard layout. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="page" title="تعذّر تحميل هذه الصفحة" />;
}
