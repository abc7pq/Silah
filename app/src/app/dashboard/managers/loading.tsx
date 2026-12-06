import { PageSkeleton } from "@/components/ui/States";

/** Managers skeleton. */
export default function Loading() {
  return <PageSkeleton kind="table" label="جاري تحميل الموظفين…" />;
}
