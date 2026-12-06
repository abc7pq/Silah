"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Messages section error boundary (inbox, campaigns, push, auto-push, custom push). */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="dash" title="تعذّر تحميل الرسائل" body="حدث خلل مؤقت من جهتنا أثناء جلب الرسائل. لم يُرسَل أي إشعار بسبب هذا الخطأ." />;
}
