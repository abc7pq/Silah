"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { requireFeature } from "@/lib/limits";
import { logSend, fillTemplate } from "@/lib/outbox";
import { origin } from "@/lib/origin";
import { audienceRows, cleanRules, recipientVars } from "@/components/messages/audience";
import { enqueuePushFanOut, enqueueRuleSends, tick } from "@/lib/scheduler";
import { parseSettings, providersOf, type Channel } from "@/components/messages/providers";
import { fixTanween } from "@/lib/cardModel";
import { DEV_TOOLS } from "@/components/ui/devTools";

/** Merchant-typed text is stored with the WebKit-safe tanween («ًا», no tanween after lam-alef). */
const clean = (v: unknown) => fixTanween(String(v ?? "").trim());
import {
  ALL_PRESETS, CUSTOM_TRIGGERS, MAX_PUSH, PLACEHOLDER_KEYS, describeDelay, parseConfig, presetKey,
  type RuleConfig,
} from "@/lib/pushRules";

export type ActionResult = { ok: boolean; msg: string };
const ok = (msg: string): ActionResult => ({ ok: true, msg });
const fail = (msg: string): ActionResult => ({ ok: false, msg });
/** A message with {variables} the sender doesn't know would reach customers with literal braces (QA 2026-12-08). */
function unknownVarsError(message: string): string | null {
  // the same list the composer checks (lib/pushRules PLACEHOLDERS: what recipientVars fills)
  const bad = [...new Set([...message.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).filter((k) => !PLACEHOLDER_KEYS.includes(k)))];
  return bad.length ? `متغيرات غير معروفة: ${bad.map((b) => `{${b}}`).join("، ")}. احذفها أو اختر من «إدراج متغير»، وإلا ظهرت كما هي للعميل.` : null;
}

/** Campaign fan-out (email/SMS, log-only): one OutboxLog row per recipient, capped; above the cap one summary row carries the remaining count. */
const LOG_CAP = 200;

const P = "/dashboard/messages";
const revalidateAll = () => {
  for (const p of ["", "/push", "/auto-push", "/custom-push", "/campaigns"]) revalidatePath(P + p);
};

/* ================================================================ Send push */
export async function sendPushAction(input: { cardId: string; audience: "all" | "segment"; rules: unknown; scheduledAt?: string; message: string }): Promise<ActionResult> {
  const m = await requireMerchant();
  const message = clean(input.message);
  if (!message) return fail("اكتب نص الرسالة أولا.");
  if (message.length > MAX_PUSH) return fail(`الرسالة أطول من ${MAX_PUSH} حرفًا.`);
  const vars = unknownVarsError(message);
  if (vars) return fail(vars);
  const card = await db.card.findFirst({ where: { id: String(input.cardId || ""), merchantId: m.id } });
  if (!card) return fail("اختر البطاقة التي سيستلم عملاؤها الإشعار.");
  if (card.status !== "active") return fail(`البطاقة «${card.name}» غير مفعّلة، لذلك لا يمكن إرسال إشعارات لعملائها. فعّلها من صفحة البطاقات ثم أعد المحاولة.`);
  const rules = input.audience === "segment" ? cleanRules(input.rules) : [];
  if (input.audience === "segment" && rules.length === 0) return fail("أضف شرطًا واحدًا مكتملا على الأقل للشريحة، أو اختر «كل العملاء».");
  let when: Date | null = null;
  if (input.scheduledAt) {
    when = new Date(input.scheduledAt);
    if (isNaN(+when)) return fail("تاريخ الجدولة غير صالح.");
    if (+when < Date.now() + 30_000) return fail("اختر وقتًا للجدولة في المستقبل.");
  }
  const rows = await audienceRows(m.id, rules, "push", card.id);
  if (rows.length === 0) return fail("لا يوجد عملاء مطابقون لهذا الجمهور، لذلك لم يُرسل شيء.");
  const push = await db.pushMessage.create({
    data: {
      merchantId: m.id,
      cardId: card.id,
      audience: rules.length ? JSON.stringify({ type: "segment", rules }) : "all",
      message,
      recipients: rows.length,
      status: when ? "scheduled" : "sent",
      scheduledAt: when,
    },
  });
  if (!when) {
    // every recipient gets a push_send job (dedupeKey push:<id>:<card>): nobody is cut off at a cap, a crash mid-way
    // resumes where it stopped, and the request returns at once. The first tick runs now for this merchant; the rest
    // of a large audience follows on the next interval ticks (20 s / 1,000 jobs each).
    await enqueuePushFanOut({ merchantId: m.id, fanKey: `push:${push.id}`, source: `push:${push.id}`, subject: "إشعار يدوي", message, brand: m.companyName || m.name, cardName: card.name, cardId: card.id, rows });
    tick({ merchantId: m.id, reason: "send-now" }).catch(() => null);
  }
  revalidateAll();
  if (when) return ok(`تمت جدولة الإشعار لـ${plural(rows.length, "عميل واحد", "عميلين", "عملاء", "عميلا")}، وسيُرسل تلقائيًا في موعده.`);
  return ok(`بدأ إرسال الإشعار إلى ${plural(rows.length, "عميل واحد", "عميلين", "عملاء", "عميلا")}: يصل إلى الأجهزة المفعّلة للإشعارات خلال دقائق، ويظهر كل مستلم في سجل الإرسال (من لم يفعّل الإشعارات يُسجَّل دون توصيل).`);
}

/* ================================================================ Preset automation */
export async function savePreset(input: { cardId: string; key: string; enabled: boolean; message: string; amount: number }): Promise<ActionResult> {
  const m = await requireMerchant();
  // plan gate: the 4 automatic pushes are a Grow+ feature (switching one off stays possible)
  const locked = input.enabled ? requireFeature(m, "auto_push") : null;
  if (locked) return fail(locked);
  const def = ALL_PRESETS.find((p) => p.key === input.key);
  if (!def) return fail("نوع الإشعار غير معروف.");
  const card = await db.card.findFirst({ where: { id: input.cardId, merchantId: m.id }, select: { id: true } });
  if (!card) return fail("اختر بطاقة أولا.");
  const message = clean(input.message);
  if (input.enabled && !message) return fail("لا يمكن تفعيل إشعار بلا نص.");
  if (message.length > MAX_PUSH) return fail(`الرسالة أطول من ${MAX_PUSH} حرفًا.`);
  const presetVars = unknownVarsError(message);
  if (presetVars) return fail(presetVars);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 0 || amount > (def.unit === "days" ? 365 : 720)) return fail("قيمة المدة غير صالحة.");
  const config: RuleConfig = { unit: def.unit, amount, direction: def.direction, ...(def.segment ? { segment: def.segment } : {}) };
  const rows = await db.autoPushRule.findMany({ where: { merchantId: m.id, kind: "preset", cardId: card.id, trigger: def.trigger } });
  const existing = rows.find((r) => presetKey(r.trigger, parseConfig(r.config).segment) === def.key);
  const data = { name: def.title, delay: describeDelay(config), config: JSON.stringify(config), message: message || def.message, enabled: !!input.enabled };
  if (existing) await db.autoPushRule.update({ where: { id: existing.id }, data });
  else await db.autoPushRule.create({ data: { ...data, merchantId: m.id, cardId: card.id, kind: "preset", trigger: def.trigger } });
  revalidatePath(P + "/auto-push");
  return ok(input.enabled ? "تم الحفظ — الإشعار مفعّل." : "تم الحفظ — الإشعار متوقف.");
}

export async function disableAllPresets(cardId: string): Promise<ActionResult> {
  const m = await requireMerchant();
  const r = await db.autoPushRule.updateMany({ where: { merchantId: m.id, kind: "preset", cardId }, data: { enabled: false } });
  revalidatePath(P + "/auto-push");
  return ok(r.count ? "تم إيقاف كل الإشعارات التلقائية لهذه البطاقة." : "لا توجد إشعارات مفعّلة لهذه البطاقة.");
}

/* ================================================================ Custom auto-push */
export async function saveCustomRule(input: {
  id?: string; name: string; trigger: string; message: string; amount: number; unit: string; direction: string; threshold?: number | null; segment?: string; cardIds: string[];
}): Promise<ActionResult> {
  const m = await requireMerchant();
  const locked = requireFeature(m, "custom_push"); // plan gate: the custom auto-push builder is a Business feature
  if (locked) return fail(locked);
  const t = CUSTOM_TRIGGERS.find((x) => x.id === input.trigger);
  if (!t) return fail("اختر الحدث الذي يبدأ الإشعار.");
  const name = clean(input.name).slice(0, 80);
  if (!name) return fail("اكتب اسمًا للقاعدة.");
  const message = clean(input.message);
  if (!message) return fail("اكتب نص الرسالة.");
  if (message.length > MAX_PUSH) return fail(`الرسالة أطول من ${MAX_PUSH} حرفًا.`);
  const ruleVars = unknownVarsError(message);
  if (ruleVars) return fail(ruleVars);
  const unit = input.unit === "days" ? "days" : "hours";
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 0 || amount > (unit === "days" ? 365 : 720)) return fail("قيمة المدة غير صالحة.");
  const direction = t.before && input.direction === "before" ? "before" : "after";
  const config: RuleConfig = { unit, amount, direction };
  if (t.threshold) {
    const th = Math.round(Number(input.threshold));
    if (!Number.isFinite(th) || th < 1) return fail(`حدد ${t.threshold} (رقم أكبر من صفر).`);
    config.threshold = th;
  }
  if (t.segment) {
    if (!input.segment) return fail("اختر شريحة RFM.");
    config.segment = String(input.segment);
  }
  const ids = Array.isArray(input.cardIds) ? input.cardIds.map(String) : [];
  const cards = await db.card.findMany({ where: { merchantId: m.id, id: { in: ids } }, select: { id: true } });
  if (cards.length === 0) return fail("اختر بطاقة واحدة على الأقل.");
  config.cardIds = cards.map((c) => c.id);
  const data = { name, trigger: t.id, message, delay: describeDelay(config), config: JSON.stringify(config), cardId: cards.length === 1 ? cards[0].id : null };
  if (input.id) {
    const r = await db.autoPushRule.updateMany({ where: { id: input.id, merchantId: m.id, kind: "custom" }, data });
    if (!r.count) return fail("القاعدة غير موجودة.");
  } else await db.autoPushRule.create({ data: { ...data, merchantId: m.id, kind: "custom", enabled: true } });
  revalidatePath(P + "/custom-push");
  return ok(input.id ? "تم تحديث القاعدة." : "تم حفظ القاعدة وتفعيلها.");
}

export async function toggleRule(id: string): Promise<ActionResult> {
  const m = await requireMerchant();
  const r = await db.autoPushRule.findFirst({ where: { id, merchantId: m.id } });
  if (!r) return fail("القاعدة غير موجودة.");
  // plan gate: switching a rule ON needs its feature; switching it off is always allowed
  const locked = r.enabled ? null : requireFeature(m, r.kind === "custom" ? "custom_push" : "auto_push");
  if (locked) return fail(locked);
  await db.autoPushRule.update({ where: { id }, data: { enabled: !r.enabled } });
  revalidatePath(P + "/custom-push");
  return ok(r.enabled ? "تم إيقاف القاعدة." : "تم تفعيل القاعدة.");
}

export async function deleteRule(id: string): Promise<ActionResult> {
  const m = await requireMerchant();
  await db.autoPushRule.deleteMany({ where: { id, merchantId: m.id, kind: "custom" } });
  revalidatePath(P + "/custom-push");
  return ok("تم حذف القاعدة.");
}

/* ================================================================ Run now (evaluate rules + one scheduler tick) */
/** Evaluates the enabled rules now (the scheduler also does this every 15 min), enqueues due sends (deduped) and runs one tick. */
export async function runRulesNow(): Promise<ActionResult> {
  const m = await requireMerchant();
  // developer tool: in production the scheduler evaluates the rules on its own every 15 minutes
  if (!DEV_TOOLS) return fail("تُقيَّم القواعد تلقائيًا كل 15 دقيقة.");
  const ev = await enqueueRuleSends(m.id, new Date(), 7 * 864e5);
  const r = await tick({ merchantId: m.id, reason: "run-now" });
  revalidateAll();
  if (r.error) return fail(`تعذّر إكمال دورة الجدولة: ${r.error}`);
  const parts = [
    ev.enqueued ? `جُدولت ${plural(ev.enqueued, "رسالة واحدة", "رسالتان", "رسائل", "رسالة")} مستحقة من ${plural(ev.rules, "قاعدة واحدة", "قاعدتين", "قواعد", "قاعدة")}` : "لا توجد رسائل جديدة مستحقة الآن (المرسلة سابقًا لا تتكرر)",
    r.jobs.done ? `ونُفّذت ${plural(r.jobs.done, "مهمة واحدة", "مهمتان", "مهام", "مهمة")}` : "",
    r.jobs.failed || r.jobs.retried ? `(تعذّر توصيل ${r.jobs.failed + r.jobs.retried} منها — راجع المهام المجدولة)` : "",
    r.scheduledPushes ? `وأُرسل ${plural(r.scheduledPushes, "إشعار مجدول واحد", "إشعاران مجدولان", "إشعارات مجدولة", "إشعارًا مجدولا")}` : "",
  ].filter(Boolean);
  return ok(`${parts.join("، ")}.`);
}

function plural(n: number, one: string, two: string, few: string, many: string) {
  return n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}

/* ================================================================ Mailings */
export async function connectProvider(input: { kind: Channel; sender: string }): Promise<ActionResult> {
  const m = await requireMerchant();
  const kind: Channel = input.kind === "email" ? "email" : "sms";
  const sender = String(input.sender ?? "").trim().slice(0, 60);
  if (!sender) return fail(kind === "sms" ? "اكتب اسم المرسل الذي يظهر في الرسائل." : "اكتب بريد المرسل.");
  if (kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)) return fail("بريد المرسل غير صالح.");
  if (kind === "sms" && !/^[A-Za-z0-9 .-]{3,11}$/.test(sender)) return fail("اسم مرسل SMS من 3 إلى 11 حرفًا لاتينيًا أو رقمًا.");
  // re-read right before writing so we never clobber settings saved by another page
  const fresh = await db.merchant.findUniqueOrThrow({ where: { id: m.id }, select: { settings: true } });
  const s = parseSettings(fresh.settings);
  const services = { ...((s.services as Record<string, unknown>) ?? {}) };
  services[`test_${kind}`] = { connected: true, kind, test: true, sender, balance: kind === "sms" ? 500 : 1000, connectedAt: new Date().toISOString() };
  await db.merchant.update({ where: { id: m.id }, data: { settings: JSON.stringify({ ...s, services }) } });
  revalidatePath(P + "/campaigns");
  return ok(kind === "sms" ? "تم ربط مزود SMS التجريبي." : "تم ربط مزود البريد التجريبي.");
}

export async function disconnectProvider(kind: Channel): Promise<ActionResult> {
  const m = await requireMerchant();
  const fresh = await db.merchant.findUniqueOrThrow({ where: { id: m.id }, select: { settings: true } });
  const s = parseSettings(fresh.settings);
  const services = { ...((s.services as Record<string, unknown>) ?? {}) };
  delete services[`test_${kind === "email" ? "email" : "sms"}`];
  await db.merchant.update({ where: { id: m.id }, data: { settings: JSON.stringify({ ...s, services }) } });
  revalidatePath(P + "/campaigns");
  return ok("تم فصل المزود التجريبي.");
}

export async function createCampaign(input: { name: string; channel: Channel; rules: unknown; subject?: string; message: string }): Promise<ActionResult> {
  const m = await requireMerchant();
  const channel: Channel = input.channel === "email" ? "email" : "sms";
  const prov = providersOf(m.settings)[channel];
  if (!prov) return fail(channel === "sms" ? "اربط مزود SMS أولا." : "اربط مزود بريد أولا.");
  const name = clean(input.name).slice(0, 80);
  if (!name) return fail("اكتب اسم الحملة.");
  const message = clean(input.message);
  if (!message) return fail("اكتب نص الحملة.");
  if (channel === "sms" && message.length > 480) return fail("رسالة SMS أطول من 480 حرفًا.");
  const campaignVars = unknownVarsError(`${input.subject ?? ""} ${message}`);
  if (campaignVars) return fail(campaignVars);
  const subject = clean(input.subject).slice(0, 120);
  if (channel === "email" && !subject) return fail("اكتب عنوان البريد.");
  const rows = await audienceRows(m.id, cleanRules(input.rules), channel);
  if (rows.length === 0) return fail("لا يوجد عملاء مطابقون وموافقون على الرسائل التسويقية لهذه القناة.");
  if (prov.balance !== null && prov.balance < rows.length) return fail(`الرصيد (${prov.balance}) لا يكفي للإرسال إلى ${plural(rows.length, "مستلم واحد", "مستلمَين", "مستلمين", "مستلمًا")}.`);
  const c = await db.campaign.create({ data: { merchantId: m.id, name, channel, recipients: rows.length, status: "sent" } });
  const base = await origin();
  for (const r of rows.slice(0, LOG_CAP)) {
    await logSend({
      merchantId: m.id, channel, to: channel === "email" ? r.email : r.phone, subject: channel === "email" ? subject : `حملة: ${name}`,
      body: fillTemplate(message, recipientVars(r, m.companyName, "", base)), source: `campaign:${c.id}`,
    });
  }
  if (rows.length > LOG_CAP) await logSend({ merchantId: m.id, channel, to: `+${rows.length - LOG_CAP}`, subject: `حملة: ${name} (ملخص)`, body: message, source: `campaign:${c.id}` });
  if (prov.balance !== null) {
    const fresh = await db.merchant.findUniqueOrThrow({ where: { id: m.id }, select: { settings: true } });
    const s = parseSettings(fresh.settings);
    const services = { ...((s.services as Record<string, Record<string, unknown>>) ?? {}) };
    if (services[prov.key]) services[prov.key] = { ...services[prov.key], balance: prov.balance - rows.length };
    await db.merchant.update({ where: { id: m.id }, data: { settings: JSON.stringify({ ...s, services }) } });
  }
  revalidatePath(P + "/campaigns");
  return ok(`أُرسلت الحملة «${name}» إلى ${plural(rows.length, "مستلم واحد", "مستلمَين", "مستلمين", "مستلمًا")} (سُجّلت في سجل الإرسال دون توصيل فعلي حتى ربط مزوّد حقيقي).`);
}

/* ================================================================ Inbox */
async function ownMsg(id: string) {
  const m = await requireMerchant();
  const msg = await db.inboxMessage.findFirst({ where: { id, merchantId: m.id } });
  return { m, msg };
}

export async function toggleStar(id: string): Promise<ActionResult> {
  const { msg } = await ownMsg(id);
  if (!msg) return fail("الرسالة غير موجودة.");
  await db.inboxMessage.update({ where: { id }, data: { starred: !msg.starred } });
  revalidatePath(P);
  return ok(msg.starred ? "أُزيلت من المفضلة." : "أُضيفت إلى المفضلة.");
}

export async function setRead(id: string, read: boolean): Promise<ActionResult> {
  const { msg } = await ownMsg(id);
  if (!msg) return fail("الرسالة غير موجودة.");
  if (msg.read !== read) await db.inboxMessage.update({ where: { id }, data: { read } });
  revalidatePath(P);
  return ok(read ? "عُلّمت الرسالة كمقروءة." : "عُلّمت الرسالة كغير مقروءة.");
}

export async function replyInbox(id: string, body: string): Promise<ActionResult> {
  const { m, msg } = await ownMsg(id);
  if (!msg) return fail("الرسالة غير موجودة.");
  const text = clean(body);
  if (!text) return fail("اكتب نص الرد.");
  if (text.length > 2000) return fail("الرد طويل جدًا.");
  const cu = msg.customerId ? await db.customer.findFirst({ where: { id: msg.customerId, merchantId: m.id } }) : null;
  const subject = msg.subject ? (msg.subject.startsWith("رد:") ? msg.subject : `رد: ${msg.subject}`) : "رد على رسالتك";
  await db.inboxMessage.create({ data: { merchantId: m.id, customerId: msg.customerId, direction: "out", subject, body: text, read: true } });
  await db.inboxMessage.update({ where: { id }, data: { replied: true, read: true } });
  await logSend({ merchantId: m.id, channel: "email", to: cu?.email || cu?.phone || "عميل", subject, body: text, source: `inbox:${id}` });
  revalidatePath(P);
  return ok("سُجّل الرد في سجل الإرسال.");
}
