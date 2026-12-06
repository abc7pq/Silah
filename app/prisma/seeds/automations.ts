/**
 * Automations seed: Card Delivery flow + birthday gift + win-back, and one sample run.
 * Re-runnable: wipes the demo merchant's automations/runs first.
 *   npx tsx prisma/seeds/run-one.ts automations.ts
 */
import type { AreaSeed } from "./types";
import { birthdayGiftGraph, defaultDeliveryGraph, validateGraph, winBackGraph, type Graph } from "../../src/components/automations/model";

const seed: AreaSeed = async ({ db, merchantId, now, customerIds }) => {
  await db.automationRun.deleteMany({ where: { merchantId } });
  await db.automation.deleteMany({ where: { merchantId } });

  const m = await db.merchant.findUniqueOrThrow({ where: { id: merchantId } });
  const brand = m.companyName || m.name;
  const make = async (name: string, graph: Graph, minutesAgo: number, enabled = true) => {
    const v = validateGraph(graph);
    return db.automation.create({
      data: { merchantId, name, graph: JSON.stringify(graph), status: v.status, triggers: v.triggers, enabled, createdAt: new Date(now.getTime() - minutesAgo * 60e3) },
    });
  };
  const delivery = await make("توصيل البطاقة", defaultDeliveryGraph(brand), 60 * 24 * 20);
  await make("هدية عيد الميلاد", birthdayGiftGraph(), 60 * 24 * 12);
  await make("استعادة العملاء بعد 30 يومًا", winBackGraph(), 60 * 24 * 5, false);

  const customerId = customerIds[0];
  if (customerId) {
    const c = await db.customer.findUnique({ where: { id: customerId } });
    const first = c?.name.split(/\s+/)[0] ?? "";
    const at = (min: number) => new Date(now.getTime() - min * 60e3).toISOString();
    const log = [
      { nodeId: "t1", type: "card_issued", title: "المحفز: إصدار بطاقة", status: "info", message: `تشغيل للعميل ${c?.name ?? ""}`, at: at(180) },
      { nodeId: "a2", type: "wait", title: "انتظار", status: "info", message: "انتظار 5 دقائق — تمت محاكاته", at: at(180) },
      { nodeId: "a3", type: "condition", title: "شرط", status: "info", message: "البطاقة مثبتة في المحفظة؟ لا ← نعم", at: at(175) },
      { nodeId: "a4", type: "email", title: "إرسال بريد", status: c?.email ? "ok" : "skip", message: c?.email ? `سُجّلت الرسالة إلى ${c.email} — «${first}، بطاقتك من ${brand} جاهزة»` : "لا يوجد بريد إلكتروني للعميل — لم تُرسل", at: at(175) },
      { nodeId: "a5", type: "sms", title: "إرسال SMS", status: "ok", message: `سُجّلت الرسالة إلى ${c?.phone ?? ""}`, at: at(175) },
      { nodeId: "a6", type: "wait", title: "انتظار", status: "info", message: "انتظار يوم — تمت محاكاته", at: at(175) },
      { nodeId: "a7", type: "condition", title: "شرط", status: "info", message: "البطاقة مثبتة في المحفظة؟ لا ← لا", at: at(170) },
      { nodeId: "", type: "run", title: "النهاية", status: "info", message: "انتهى التشغيل", at: at(170) },
    ];
    await db.automationRun.create({ data: { merchantId, automationId: delivery.id, customerId, status: "done", log: JSON.stringify(log), createdAt: new Date(now.getTime() - 170 * 60e3) } });
  }
};

export default seed;
