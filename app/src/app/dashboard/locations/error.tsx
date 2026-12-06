"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Locations error boundary. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل المواقع" body="حدث خلل مؤقت من جهتنا أثناء جلب مواقع متجرك. بياناتك محفوظة ولم يتغيّر فيها شيء." />;
}
