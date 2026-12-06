import { Main } from "@/components/dash/ui";
import { EmptyState } from "@/components/ui/States";

/** /dashboard/customers/<id> for a customer that does not exist (deleted, or another merchant's). */
export default function CustomerNotFound() {
  return (
    <Main>
      <EmptyState
        className="mx-auto mt-6 max-w-xl md:mt-12"
        icon="users"
        title="لم نجد هذا العميل"
        body="ربما حُذف هذا العميل أو تغيّر الرابط. ابحث عنه بالاسم أو رقم الجوال في قاعدة العملاء."
        action={{ href: "/dashboard/customers", label: "العودة إلى قاعدة العملاء", icon: "users" }}
        testId="customer-not-found"
        heading="h1"
      />
    </Main>
  );
}
