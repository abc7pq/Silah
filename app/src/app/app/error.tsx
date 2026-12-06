"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Customer card pages (/app/[serial], details, push) error boundary. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="page" title="تعذّر عرض بطاقتك" body="حدث خلل مؤقت من جهتنا. بطاقتك وأختامك ومكافآتك محفوظة؛ أعد المحاولة بعد لحظات." />;
}
