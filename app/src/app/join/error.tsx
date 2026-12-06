"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Join / sign-up for a card (/join/[slug]) error boundary. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="page" title="تعذّر فتح صفحة التسجيل" body="حدث خلل مؤقت من جهتنا ولم يُسجَّل شيء بعد. أعد المحاولة بعد لحظات." />;
}
