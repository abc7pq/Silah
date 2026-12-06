"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Managers (staff) error boundary. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل الموظفين" body="حدث خلل مؤقت من جهتنا أثناء جلب حسابات الموظفين. حساباتهم تعمل كالمعتاد." />;
}
