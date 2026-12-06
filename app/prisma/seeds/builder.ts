import type { AreaSeed } from "./types";

const NAME = "أختام مضاعفة نهاية الأسبوع";

/** Builder area: one card promotion (created via the builder's "create promotion" modal shape). */
const seed: AreaSeed = async ({ db, now, merchantId, stampCardId }) => {
  await db.promotion.deleteMany({ where: { merchantId, cardId: stampCardId, name: NAME } });
  const start = new Date(now.getTime() - 2 * 864e5);
  const end = new Date(now.getTime() + 26 * 864e5);
  await db.promotion.create({
    data: {
      merchantId,
      cardId: stampCardId,
      name: NAME,
      description: "ختمان بدل ختم كل خميس وجمعة طوال الشهر.",
      status: "active",
      startsAt: start,
      endsAt: end,
      customers: 18,
      usages: 41,
      revenue: 1240,
      config: JSON.stringify({
        customFields: [{ type: "text", name: "الأيام", value: "الخميس والجمعة" }],
        pushStart: { at: start.toISOString().slice(0, 16), text: "بدأ عرض الأختام المضاعفة! ☕ ختمان مع كل زيارة.", active: true },
        pushEnd: { at: "", text: "", active: false },
        image: "/samples/coffee.svg",
        limitPerMember: 0,
        maxUsages: 0,
      }),
    },
  });
};
export default seed;
