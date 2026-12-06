"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Automations error boundary (list and editor). */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل الأتمتة" body="حدث خلل مؤقت من جهتنا أثناء جلب الأتمتة. المسارات المفعّلة تعمل كالمعتاد." />;
}
