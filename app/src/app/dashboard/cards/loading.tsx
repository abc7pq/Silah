import { PageSkeleton } from "@/components/ui/States";

/** Cards section skeleton (templates take ~1 s on a cold cache). */
export default function Loading() {
  return <PageSkeleton kind="cards" label="جاري تحميل البطاقات…" />;
}
