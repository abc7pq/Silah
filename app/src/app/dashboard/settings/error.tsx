"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Settings error boundary (all settings tabs). */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل الإعدادات" body="حدث خلل مؤقت من جهتنا أثناء جلب الإعدادات. لم يُحفظ أي تغيير ولم يتغيّر شيء." />;
}
