import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";

/** Legacy web-pass link /p/{customerCardId} -> /app/{serial}. */
export default async function LegacyPass({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cc = await db.customerCard.findUnique({ where: { id }, select: { code: true } });
  if (!cc) notFound();
  redirect(`/app/${cc.code}`);
}
