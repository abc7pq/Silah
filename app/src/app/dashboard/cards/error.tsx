"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Cards section error boundary (list, templates, promotions, settings, builder). */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل البطاقات" body="حدث خلل مؤقت من جهتنا أثناء جلب البطاقات. بطاقاتك وتصاميمها محفوظة ولم يتغيّر فيها شيء." />;
}
