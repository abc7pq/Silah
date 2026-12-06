/**
 * Messages area demo data: preset push rules for the stamp card, 3 custom rules, push history (sent + scheduled),
 * 2 campaigns, inbox conversations and a few OutboxLog rows.
 * Replaces ALL AutoPushRule / PushMessage / Campaign / InboxMessage / OutboxLog rows of the demo merchant (incl. the core seed's legacy ones).
 */
import type { AreaSeed } from "./types";
import { ALL_PRESETS, describeDelay, type RuleConfig } from "../../src/lib/pushRules";

const H = 36e5;
const D = 864e5;

const seed: AreaSeed = async ({ db, now, merchantId, stampCardId, cashCardId, customerIds }) => {
  const mid = { merchantId };
  await db.autoPushRule.deleteMany({ where: mid });
  await db.pushMessage.deleteMany({ where: mid });
  await db.campaign.deleteMany({ where: mid });
  await db.inboxMessage.deleteMany({ where: mid });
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

  /* ---------- campaigns ---------- */
  await db.campaign.create({ data: { merchantId, name: "عرض اليوم الوطني", channel: "sms", recipients: Math.max(1, ordered.length - 2), status: "sent", createdAt: ago(20 * D) } });
  await db.campaign.create({ data: { merchantId, name: "نشرة ديسمبر", channel: "email", recipients: 0, status: "draft", createdAt: ago(1 * D) } });

  /* ---------- inbox ---------- */
  const c = (i: number) => ordered[i % Math.max(1, ordered.length)];
  type In = { i: number; dir: "in" | "out"; subject: string; body: string; at: number; read?: boolean; starred?: boolean; replied?: boolean; opened?: boolean };
  const inbox: In[] = [
    { i: 0, dir: "in", subject: "ختم لم يُضف", body: "مرحبًا، زرتكم أمس الساعة 7 مساءً واشتريت قهوتين لكن ما انضاف إلا ختم واحد في البطاقة. ممكن تراجعون؟", at: 26 * H, read: true, replied: true, opened: true },
    { i: 0, dir: "out", subject: "رد: ختم لم يُضف", body: `أهلا ${first(c(0)?.name ?? "")}، راجعنا العملية وأضفنا الختم الناقص لبطاقتك. شكرًا لتنبيهنا ونعتذر عن الإزعاج ☕`, at: 24 * H, opened: true },
    { i: 1, dir: "in", subject: "سؤال عن المكافأة", body: "السلام عليكم، هل أقدر أستخدم مكافأة القهوة المجانية على مشروب مثلج أو بس القهوة الساخنة؟", at: 5 * H, starred: true },
    { i: 2, dir: "in", subject: "شكر", body: "حبيت أشكر الباريستا في فرع العليا، تعامل راقي جدًا والقهوة كانت ممتازة 👌", at: 2 * D, read: true, starred: true, opened: true },
    { i: 3, dir: "in", subject: "البطاقة لا تظهر في الجوال", body: "حملت البطاقة من الرابط لكن ما ظهرت في المحفظة. جوالي أندرويد، وش الحل؟", at: 50 * 60e3 },
    { i: 4, dir: "in", subject: "اقتراح", body: "ياليت تضيفون خيار حليب الشوفان، وكذلك لو فيه ساعات سعيدة الصباح بيكون رائع.", at: 4 * D, read: true, opened: true, replied: true },
    { i: 4, dir: "out", subject: "رد: اقتراح", body: "شكرًا على اقتراحك الجميل! حليب الشوفان متوفر من الأسبوع القادم إن شاء الله، وسنعلن عن عروض الصباح قريبًا.", at: 4 * D - 3 * H },
    { i: 5, dir: "in", subject: "حجز طاولة لمجموعة", body: "هل يمكن حجز طاولة لـ 8 أشخاص يوم الخميس الساعة 9 مساءً؟", at: 9 * H },
  ];
  for (const x of inbox) {
    const cu = c(x.i);
    await db.inboxMessage.create({
      data: {
        merchantId, customerId: cu?.id ?? null, direction: x.dir, subject: x.subject, body: x.body, createdAt: ago(x.at),
        read: x.dir === "out" ? true : !!x.read, starred: !!x.starred, replied: !!x.replied, opened: !!x.opened,
      },
    });
  }

  /* ---------- outbox log (what the sends above would have delivered) ---------- */
  const logs: { channel: string; to: string; subject: string; body: string; source: string; at: number }[] = [];
  for (const cu of ordered.slice(0, 3)) {
    logs.push({ channel: "push", to: `${cu.name} · ${cu.phone}`, subject: "إشعار يدوي", body: "☕ قهوة اليوم بنصف السعر من 3 إلى 5 عصرًا — نراك في الرُّكن!", source: `push:${p1.id}`, at: 6 * D });
  }
  for (const cu of ordered.slice(0, 2)) {
    logs.push({ channel: "push", to: `${cu.name} · ${cu.phone}`, subject: "إشعار يدوي", body: `شكرًا لأنك من روّادنا الدائمين يا ${first(cu.name)} 🌟 ختم إضافي بانتظارك هذا الأسبوع.`, source: `push:${p2.id}`, at: 2 * D });
  }
  if (c(0)) logs.push({ channel: "email", to: c(0).email || c(0).phone, subject: "رد: ختم لم يُضف", body: inbox[1].body, source: "inbox:seed", at: 24 * H });
  if (c(1)) logs.push({ channel: "sms", to: c(1).phone, subject: "حملة: عرض اليوم الوطني", body: "عيد وطني سعيد 🇸🇦 خصم 25% على كل المشروبات حتى نهاية الأسبوع في الرُّكن.", source: "campaign:seed", at: 20 * D });
  for (const l of logs) {
    await db.outboxLog.create({ data: { merchantId, channel: l.channel, to: l.to, subject: l.subject, body: l.body, source: l.source, status: "logged", createdAt: ago(l.at) } });
  }
};

export default seed;
