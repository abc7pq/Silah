/**
 * Messages area demo data: preset push rules for the stamp card, 3 custom rules, push history (sent + scheduled)
 * and a few OutboxLog rows. Replaces ALL AutoPushRule / PushMessage / OutboxLog rows of the demo merchant.
 */
import type { AreaSeed } from "./types";
import { ALL_PRESETS, describeDelay, type RuleConfig } from "../../src/lib/pushRules";

const H = 36e5;
const D = 864e5;

const seed: AreaSeed = async ({ db, now, merchantId, stampCardId, cashCardId, customerIds }) => {
  const mid = { merchantId };
  await db.autoPushRule.deleteMany({ where: mid });
  await db.pushMessage.deleteMany({ where: mid });
  await db.outboxLog.deleteMany({ where: mid });

  const ago = (ms: number) => new Date(now.getTime() - ms);

  /* ---------- preset rules (stamp card) ---------- */
  const onKeys = new Set(["feedback", "next_visit", "birthday", "referral_reminder", "rfm:أبطال", "rfm:معرّض للخسارة", "rfm:مبتدئ"]);
  for (const d of ALL_PRESETS) {
    const cfg: RuleConfig = { unit: d.unit, amount: d.amount, direction: d.direction, ...(d.segment ? { segment: d.segment } : {}) };
    await db.autoPushRule.create({
      data: { merchantId, cardId: stampCardId, kind: "preset", trigger: d.trigger, name: d.title, delay: describeDelay(cfg), config: JSON.stringify(cfg), message: d.message, enabled: onKeys.has(d.key) },
    });
  }

  /* ---------- custom rules ---------- */
  const custom: { name: string; trigger: string; message: string; cfg: RuleConfig; enabled: boolean }[] = [
    {
      name: "تهنئة عند 5 أختام",
      trigger: "stamps_reached",
      message: "نصف الطريق يا {customerFirstName}! 🎉 جمعت {stamps} أختام في {brandName}، مكافأتك أقرب مما تظن.",
      cfg: { unit: "hours", amount: 0, direction: "after", threshold: 5, cardIds: [stampCardId] },
      enabled: true,
    },
    {
      name: "شكر على التقييم",
      trigger: "review_sent",
      message: "شكرًا على تقييمك يا {customerFirstName} 🙏 ملاحظاتك تساعدنا نقدّم لك الأفضل.",
      cfg: { unit: "hours", amount: 1, direction: "after", cardIds: [stampCardId, cashCardId] },
      enabled: true,
    },
    {
      name: "تذكير قبل انتهاء الأختام",
      trigger: "stamps_expiring",
      message: "{customerFirstName}، أختامك في {cardName} تنتهي قريبًا ⏳ مرّ علينا هذا الأسبوع لتحافظ عليها.",
      cfg: { unit: "days", amount: 7, direction: "before", cardIds: [stampCardId] },
      enabled: false,
    },
  ];
  for (const c of custom) {
    await db.autoPushRule.create({
      data: {
        merchantId, kind: "custom", trigger: c.trigger, name: c.name, message: c.message, enabled: c.enabled,
        delay: describeDelay(c.cfg), config: JSON.stringify(c.cfg), cardId: c.cfg.cardIds?.length === 1 ? c.cfg.cardIds[0] : null,
      },
    });
  }

  /* ---------- push history ---------- */
  const customers = await db.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true, phone: true, email: true } });
  const byId = new Map(customers.map((c) => [c.id, c]));
  const ordered = customerIds.map((id) => byId.get(id)).filter(Boolean) as typeof customers;
  const first = (n: string) => n.split(" ")[0];

  const p1 = await db.pushMessage.create({
    data: { merchantId, cardId: stampCardId, audience: "all", message: "☕ قهوة اليوم بنصف السعر من 3 إلى 5 عصرًا — نراك في الرُّكن!", recipients: ordered.length, status: "sent", createdAt: ago(6 * D) },
  });
  const p2 = await db.pushMessage.create({
    data: {
      merchantId, cardId: stampCardId, audience: JSON.stringify({ type: "segment", rules: [{ field: "visits", op: "gte", value: "5" }] }),
      message: "شكرًا لأنك من روّادنا الدائمين يا {customerFirstName} 🌟 ختم إضافي بانتظارك هذا الأسبوع.",
      recipients: Math.max(1, Math.ceil(ordered.length / 2)), status: "sent", createdAt: ago(2 * D),
    },
  });
  await db.pushMessage.create({
    data: {
      merchantId, cardId: stampCardId, audience: "all", message: "عطلة نهاية الأسبوع عندنا غير 🎶 جلسات مسائية ومشروب موسمي جديد.",
      recipients: ordered.length, status: "scheduled", scheduledAt: new Date(now.getTime() + 2 * D), createdAt: ago(3 * H),
    },
  });

  /* ---------- outbox log (what the sends above would have delivered) ---------- */
  const logs: { channel: string; to: string; subject: string; body: string; source: string; at: number }[] = [];
  for (const cu of ordered.slice(0, 3)) {
    logs.push({ channel: "push", to: `${cu.name} · ${cu.phone}`, subject: "إشعار يدوي", body: "☕ قهوة اليوم بنصف السعر من 3 إلى 5 عصرًا — نراك في الرُّكن!", source: `push:${p1.id}`, at: 6 * D });
  }
  for (const cu of ordered.slice(0, 2)) {
    logs.push({ channel: "push", to: `${cu.name} · ${cu.phone}`, subject: "إشعار يدوي", body: `شكرًا لأنك من روّادنا الدائمين يا ${first(cu.name)} 🌟 ختم إضافي بانتظارك هذا الأسبوع.`, source: `push:${p2.id}`, at: 2 * D });
  }
  for (const l of logs) {
    await db.outboxLog.create({ data: { merchantId, channel: l.channel, to: l.to, subject: l.subject, body: l.body, source: l.source, status: "logged", createdAt: ago(l.at) } });
  }
};

export default seed;
