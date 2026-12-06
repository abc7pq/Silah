"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Customers section error boundary (list, profile, feedback). */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل بيانات العملاء" body="حدث خلل مؤقت من جهتنا أثناء جلب العملاء. بيانات عملائك محفوظة ولم يتغيّر فيها شيء." />;
}
