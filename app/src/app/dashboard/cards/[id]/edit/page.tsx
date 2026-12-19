import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { CardBuilder } from "@/components/dash/CardBuilder";
import { configFromRow, type BuilderStep } from "@/lib/cardModel";

export const metadata = { title: "تعديل البطاقة — صِلة" };

const STEPS: BuilderStep[] = ["type", "design", "info", "settings"];

export default async function EditCard({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const m = await requireMerchant();
  const card = await db.card.findFirst({ where: { id: (await params).id, merchantId: m.id } });
  if (!card) notFound();
  const sp = await searchParams;
  const step = STEPS.includes(sp.step as BuilderStep) ? (sp.step as BuilderStep) : "design";
  // the type cannot change once a card was issued from it (api/cards/[id] PUT refuses it too)
  const typeLocked = (await db.customerCard.count({ where: { cardId: card.id } })) > 0;
  const locations = await db.location.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, address: true } });
  return <CardBuilder key={card.id} initial={configFromRow(card)} cardId={card.id} slug={card.slug} status={card.status} brand={m.companyName} locations={locations} initialStep={step} typeLocked={typeLocked} />;
}
