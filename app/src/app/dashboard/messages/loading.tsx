import { PageSkeleton } from "@/components/ui/States";

/** Messages section skeleton. */
export default function Loading() {
  return <PageSkeleton kind="table" label="جاري تحميل الرسائل…" />;
}
