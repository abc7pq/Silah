import "server-only";
import { createHash, randomInt } from "crypto";
import { db } from "./db";
import { CODE_ALPHABET, CODE_LEN, extendPaidUntil, formatCode, isLocked, monthsText, normalizeCode, REQUEST_MONTHS } from "./access";
import { endOfRiyadhDayAfter } from "./cardModel";
import { getPlan, PLAN, PLANS, type PlanId } from "@/config/plans";
import { saudiMobile } from "@/components/customer/lib";

/**
 * Manual subscriptions (round 13): the database side of lib/access.ts. The merchant asks to subscribe
 * (SubscriptionRequest), the platform owner calls back and takes payment outside Silah, then activates the account with
 * a one-time code (ActivationCode, entered by the merchant) or directly on /admin. Both end in activate().
 */

export const CODE_TTL_DAYS = 30;

export const isPlanId = (v: string): v is PlanId => PLANS.some((p) => p.id === v);
export const codeHash = (body: string) => createHash("sha256").update(`silah-code:${body}`).digest("hex");

/**
 * Months typed in an admin form: 1–36; 0 = «بلا انتهاء» only where `allowOpen`; NaN for an empty or invalid value.
 * An emptied field must never read as 0 = a lifetime subscription (verification review 2026-12-21, ADM-1).
 */
export function monthsValue(raw: string, allowOpen: boolean): number {
  const t = String(raw ?? "").trim();
  if (!t) return NaN;
  const n = Math.floor(Number(t));
  return Number.isFinite(n) && ((n >= 1 && n <= 36) || (allowOpen && n === 0)) ? n : NaN;
}

/**
 * Put the merchant on `plan` as a subscriber. `months` are added to the time the merchant already has (the rest of the
 * trial or of the current subscription, so paying early loses nothing); `months` null = active with no end date.
 * The write is guarded on the values it read, so two activations at the same moment cannot lose one of them.
 * `keepNoEnd`: an account already active with no end date stays so (a code redeemed on it must not give it an end).
 */
export async function activate(merchantId: string, plan: PlanId, months: number | null, now = Date.now(), opts: { keepNoEnd?: boolean } = {}) {
  for (let i = 0; i < 4; i++) {
    const m = await db.merchant.findUnique({ where: { id: merchantId }, select: { trial: true, trialEndsAt: true, paidUntil: true } });
    if (!m) throw new Error("التاجر غير موجود");
    const noEnd = !m.trial && !m.paidUntil;
    const paidUntil = months === null || (opts.keepNoEnd && noEnd) ? null : extendPaidUntil(m, months, now);
    const r = await db.merchant.updateMany({
      where: { id: merchantId, trial: m.trial, trialEndsAt: m.trialEndsAt, paidUntil: m.paidUntil },
      data: { plan, trial: false, paidUntil },
    });
    if (r.count === 1) {
      // passes rebuilt while the account was locked carry no branch locations (LOCKED_PLAN): put them back now
      if (isLocked(m, now)) resyncHolders(merchantId);
      return { paidUntil, before: m };
    }
  }
  throw new Error("تعذّر التفعيل، أعد المحاولة");
}

/**
 * Re-sync every wallet pass of the merchant in the background, best effort, after the account opens again (activation
 * of a locked account, unsuspend, a trial extended past a lock): a pass rebuilt while it was locked lost its branch
 * locations, and nothing else would put them back until each card's next scan (review 2026-12-21C, LC-5). Loaded on
 * demand, so this module stays importable without the wallet code.
 */
export function resyncHolders(merchantId: string) {
  void import("./wallet/sync")
    .then((w) => w.syncCardHolders({ merchantId }, { reason: "reactivated" }))
    .catch((e) => console.error("[subscriptions:resync]", e instanceof Error ? e.message : e));
}

/** Activating with months on an account that is active with no end date would give it an end date (review 2026-12-19B,
 *  L27; the showcase merchant is such an account): the admin gets a notice instead, and chooses «بلا انتهاء» explicitly. */
export const wouldEndOpenAccount = (m: { trial: boolean; paidUntil: Date | null }, months: number) => months > 0 && !m.trial && !m.paidUntil;

/** Mark the merchant's open request (new / contacted) as paid once the account is activated. */
export async function closeOpenRequests(merchantId: string, now = new Date()) {
  await db.subscriptionRequest.updateMany({ where: { merchantId, status: { in: ["new", "contacted"] } }, data: { status: "paid", handledAt: now } });
}

/** A new one-time code; the plain code is returned once and only its hash is stored. */
export async function createCode(opts: { plan: PlanId; months: number; merchantId?: string | null; requestId?: string | null; note?: string }) {
  for (let i = 0; i < 5; i++) {
    let body = "";
    for (let k = 0; k < CODE_LEN; k++) body += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    try {
      // «صالح حتى DD/MM/YYYY» means the whole of that Riyadh day (review 2026-12-19B, L29)
      const expiresAt = endOfRiyadhDayAfter(new Date(), CODE_TTL_DAYS);
      const row = await db.activationCode.create({
        data: { codeHash: codeHash(body), tail: body.slice(-4), plan: opts.plan, months: opts.months, merchantId: opts.merchantId || null, requestId: opts.requestId || null, note: (opts.note || "").slice(0, 200), expiresAt },
      });
      return { code: formatCode(body), id: row.id, expiresAt };
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // same hash already used (one chance in 8.5e11): draw again
    }
  }
  throw new Error("تعذّر إنشاء الرمز");
}

export const CODE_REFUSED = "الرمز غير صحيح أو مستخدم من قبل أو انتهت صلاحيته. تأكد منه أو تواصل معنا.";

/**
 * Redeem a code for the merchant. The code is claimed with one conditional write (unused, not revoked, not expired,
 * unbound or bound to this merchant), so it can never be used twice; if the activation then fails the claim is undone.
 * Every refusal has the same message: it does not reveal whether a code exists or belongs to someone else.
 */
export async function redeemCode(merchantId: string, raw: string, now = new Date()) {
  const body = normalizeCode(raw);
  if (!body) return { ok: false as const, error: CODE_REFUSED };
  const hash = codeHash(body);
  const claim = await db.activationCode.updateMany({
    where: { codeHash: hash, usedAt: null, revokedAt: null, expiresAt: { gt: now }, OR: [{ merchantId: null }, { merchantId }] },
    data: { usedAt: now, usedBy: merchantId },
  });
  if (claim.count !== 1) return { ok: false as const, error: CODE_REFUSED };
  const code = await db.activationCode.findUniqueOrThrow({ where: { codeHash: hash } });
  try {
    const plan = PLAN.id; // codes made before round 20 named start / grow / business: all are the one plan now
    // an account with no end date keeps it: the code used to turn it into «months from now» (review 2026-12-19, L16)
    const { paidUntil } = await activate(merchantId, plan, code.months, now.getTime(), { keepNoEnd: true });
    await closeOpenRequests(merchantId, now);
    return { ok: true as const, plan: getPlan(plan), months: code.months, paidUntil, tail: code.tail };
  } catch (e) {
    await db.activationCode.update({ where: { id: code.id }, data: { usedAt: null, usedBy: null } }).catch(() => {});
    throw e;
  }
}

export const CONTACT_TIMES = ["أي وقت", "صباحًا (9–12)", "ظهرًا (12–4)", "مساءً (4–9)"] as const;

export type RequestInput = { plan: string; months: number; phone: string; contactTime: string; note: string };

/** Validate the «اطلب الاشتراك» form; the Arabic message names the field to fix. */
export function checkRequest(i: RequestInput): { ok: true; data: RequestInput } | { ok: false; error: string; field: string } {
  // one plan since round 20: whatever an old form sends, the request is for it
  const plan: string = PLAN.id;
  const months = Math.floor(Number(i.months));
  if (!(REQUEST_MONTHS as readonly number[]).includes(months)) return { ok: false, error: "اختر مدة الاشتراك", field: "months" };
  const phone = saudiMobile(String(i.phone ?? "").slice(0, 30));
  if (!phone) return { ok: false, error: "أدخل رقم جوال سعودي صحيح (9 أرقام تبدأ بـ 5)", field: "phone" };
  const contactTime = (CONTACT_TIMES as readonly string[]).includes(String(i.contactTime)) ? String(i.contactTime) : CONTACT_TIMES[0];
  const note = String(i.note ?? "").trim().slice(0, 300);
  return { ok: true, data: { plan, months, phone, contactTime, note } };
}

/** Save the merchant's request: the open one (new / contacted) is updated, so there is never more than one. */
export async function saveRequest(merchantId: string, d: RequestInput) {
  const open = await db.subscriptionRequest.findFirst({ where: { merchantId, status: { in: ["new", "contacted"] } }, orderBy: { createdAt: "desc" } });
  const data = { plan: d.plan, months: d.months, phone: d.phone, contactTime: d.contactTime, note: d.note };
  if (open) return { row: await db.subscriptionRequest.update({ where: { id: open.id }, data }), updated: true };
  return { row: await db.subscriptionRequest.create({ data: { merchantId, ...data } }), updated: false };
}

export const requestSummary = (r: { plan: string; months: number }) => `${getPlan(r.plan).name} · ${monthsText(r.months)}`;
