import { PageSkeleton } from "@/components/ui/States";

/** Dashboard skeleton (home and pages without their own loading.tsx), shown inside the shell while the page loads. */
export default function Loading() {
  return <PageSkeleton kind="tiles" label="جاري تحميل لوحة التحكم…" />;
}
