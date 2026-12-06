"use client"; // error boundaries are Client Components

import { RouteError } from "@/components/ui/RouteError";

/** Scanner error boundary. */
export default function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} variant="page" title="تعذّر فتح الماسح" body="حدث خلل مؤقت من جهتنا. لم تُسجَّل أي عملية بسبب هذا الخطأ؛ أعد المحاولة ثم امسح البطاقة من جديد." />;
}
