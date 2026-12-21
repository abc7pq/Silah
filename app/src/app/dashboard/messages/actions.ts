"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { requireFeature, withMerchantLock } from "@/lib/limits";
import { audienceRows, cleanRules } from "@/components/messages/audience";
import { enqueuePushFanOut, enqueueRuleSends, tick } from "@/lib/scheduler";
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

const P = "/dashboard/messages";
const revalidateAll = () => {
  for (const p of ["/push", "/auto-push", "/custom-push"]) revalidatePath(P + p);
};

/* ================================================================ Send push */
/** The same «إرسال الآن» message within this window counts as a double click, not a second send. */
const DUP_SEND_MS = 60_000;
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
  const audience = rules.length ? JSON.stringify({ type: "segment", rules }) : "all";
  // a double click on «إرسال الآن»: the same message to the same audience within a minute is sent once. The check and
  // the insert run under one lock per card, so two requests at the same moment cannot both pass (review 2026-12-19, L16)
  const push = await withMerchantLock(m.id, `push-now:${card.id}`, async (tx) => {
    if (!when && (await tx.pushMessage.findFirst({ where: { merchantId: m.id, cardId: card.id, audience, message, status: "sent", scheduledAt: null, createdAt: { gt: new Date(Date.now() - DUP_SEND_MS) } }, select: { id: true } })))
      return null;
    return tx.pushMessage.create({ data: { merchantId: m.id, cardId: card.id, audience, message, recipients: rows.length, status: when ? "scheduled" : "sent", scheduledAt: when } });
  });
  if (!push) return ok("أُرسل هذا الإشعار قبل لحظات، فلم يُرسل مرة أخرى.");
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
  // the moment the rule was switched on: kept while it stays on, renewed when it is switched on again, so enabling a
  // rule never back-fills the events of the last two days (round 40, AUT-3)
  if (input.enabled) config.enabledAt = existing?.enabled && parseConfig(existing.config).enabledAt ? parseConfig(existing.config).enabledAt : new Date().toISOString();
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
  if (input.id) {
    // an edit keeps the moment the rule was switched on (round 40, AUT-3); a rule saved before has none and stays so
    const cur = await db.autoPushRule.findFirst({ where: { id: input.id, merchantId: m.id, kind: "custom" }, select: { config: true, enabled: true } });
    if (!cur) return fail("القاعدة غير موجودة.");
    const prevAt = parseConfig(cur.config).enabledAt;
    if (cur.enabled && prevAt) config.enabledAt = prevAt;
  } else config.enabledAt = new Date().toISOString();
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
  // switching on records the moment (round 40, AUT-3): events due before it are never sent
  const cfg = parseConfig(r.config);
  if (!r.enabled) cfg.enabledAt = new Date().toISOString();
  await db.autoPushRule.update({ where: { id }, data: { enabled: !r.enabled, config: JSON.stringify(cfg) } });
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
    r.jobs.skipped ? `(لم تُرسل ${r.jobs.skipped} منها: بطاقة موقوفة أو محذوفة أو موافقة مسحوبة — راجع المهام المجدولة)` : "",
    r.scheduledPushes ? `وأُرسل ${plural(r.scheduledPushes, "إشعار مجدول واحد", "إشعاران مجدولان", "إشعارات مجدولة", "إشعارًا مجدولا")}` : "",
  ].filter(Boolean);
  return ok(`${parts.join("، ")}.`);
}

function plural(n: number, one: string, two: string, few: string, many: string) {
  return n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}
