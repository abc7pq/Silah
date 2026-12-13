import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { CardBuilder } from "@/components/dash/CardBuilder";
import { defaultConfig } from "@/lib/cardModel";
import { getTemplate } from "@/config/templates";
import { CARD_TYPES, type CardType } from "@/config/cardTypes";

export const metadata = { title: "إنشاء بطاقة — صِلة" };

export default async function NewCard({ searchParams }: { searchParams: Promise<{ type?: string; template?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const tpl = getTemplate(sp.template);
  const type = (CARD_TYPES.some((t) => t.id === sp.type) ? sp.type : "stamp") as CardType;
  const count = await db.card.count({ where: { merchantId: m.id } });
  const cfg = tpl ? tpl.build(m.companyName) : defaultConfig(type, `${CARD_TYPES.find((t) => t.id === type)?.showcaseName ?? "بطاقة"} ${count + 1}`);
  cfg.info.companyName = m.companyName;
  cfg.info.issuer = { name: m.companyName, email: m.email, phone: m.phone };
  const locations = await db.location.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, address: true } });
  return <CardBuilder key={sp.template ?? sp.type ?? "new"} initial={cfg} cardId={null} slug={null} status="inactive" brand={m.companyName} locations={locations} initialStep={tpl ? "design" : "type"} />;
}
