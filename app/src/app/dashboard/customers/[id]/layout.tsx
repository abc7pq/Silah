import type { Metadata } from "next";
import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";

/** Tab title = the customer's name (one small indexed lookup, scoped to the signed-in merchant). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = await currentMerchant();
  const c = m ? await db.customer.findFirst({ where: { id, merchantId: m.id }, select: { name: true } }) : null;
  return { title: c?.name?.trim() ? `${c.name.trim()} · العملاء` : "ملف العميل" };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
