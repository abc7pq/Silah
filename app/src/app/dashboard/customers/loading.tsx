import { PageSkeleton } from "@/components/ui/States";

/** Customers skeleton: the list computes every customer's segment row in memory, so it grows with the base. */
export default function Loading() {
  return <PageSkeleton kind="table" label="جاري تحميل العملاء…" />;
}
