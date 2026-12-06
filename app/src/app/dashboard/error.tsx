"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Dashboard error boundary (home and any dashboard page without its own): keeps the header, rail and bottom bar. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل هذه الصفحة" />;
}
