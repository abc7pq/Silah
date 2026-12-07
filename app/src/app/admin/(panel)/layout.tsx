import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { AdminNav } from "@/components/admin/Nav";

export default async function AdminPanel({ children }: { children: React.ReactNode }) {
  const email = await requireAdmin();
  const openLeads = await db.lead.count({ where: { handledAt: null } });
  return (
    <>
      <AdminNav email={email} openLeads={openLeads} />
      <main className="mx-auto max-w-6xl px-4 pb-20 pt-5">{children}</main>
    </>
  );
}
