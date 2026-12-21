/**
 * Account access (round 13, manual subscriptions). Pure: no database, safe in client components and tests.
 *
 *   trial  — the free trial (`trial` = true) until `trialEndsAt`: every feature (there is one plan since round 20).
 *   paid   — activated by the platform owner (`trial` = false) until `paidUntil`; `paidUntil` null = no end date.
 *   grace  — the trial or subscription ended less than GRACE_DAYS ago: everything still works, with a warning.
 *   locked — after the grace days: the dashboard shows only the subscribe page (/billing), the scanner refuses, no
 *            pushes / automations go out and the join page issues no new cards. Customers keep the cards they have
 *            (wallet passes, web card) and no data is deleted; activating the account brings everything back.
 *
 * Payment happens outside Silah: the merchant asks to subscribe, the owner calls back, takes payment, then activates
 * with a one-time code (the merchant enters it) or «تفعيل» on /admin.
 */
import { getPlan, TRIAL_PLAN, type Plan } from "@/config/plans";

export const GRACE_DAYS = 3;
/** The dashboard starts warning this many days before a paid subscription ends. */
export const WARN_DAYS = 7;
const DAY = 864e5;

export type AccessOwner = { plan: string; trial: boolean; trialEndsAt: Date | null; paidUntil: Date | null };

export type Access =
  | { state: "trial"; endsAt: Date; daysLeft: number }
  | { state: "paid"; endsAt: Date | null; daysLeft: number | null }
  | { state: "grace"; was: "trial" | "paid"; endedAt: Date; lockAt: Date; daysLeft: number }
  | { state: "locked"; was: "trial" | "paid"; endedAt: Date | null };

const riyadhDay = (t: number) => Math.floor((t + 3 * 3600e3) / DAY);
/** Whole Riyadh calendar days from today to the end's day, at least 1 while it has not passed: ends are end-of-day
 * instants since round 41, so a ceil of the milliseconds said 15 for a fresh 14-day trial (review R41-REG-1). */
const daysUntil = (end: number, now: number) => Math.max(1, riyadhDay(end) - riyadhDay(now));

export function accessOf(m: Pick<AccessOwner, "trial" | "trialEndsAt" | "paidUntil">, now = Date.now()): Access {
  const was = m.trial ? "trial" : "paid";
  if (!m.trial && !m.paidUntil) return { state: "paid", endsAt: null, daysLeft: null };
  const end = m.trial ? m.trialEndsAt : m.paidUntil;
  // a trial without an end date is never created (sign-up and /admin always set one): treat it as over, not endless
  if (!end) return { state: "locked", was, endedAt: null };
  const t = end.getTime();
  if (t > now) return m.trial ? { state: "trial", endsAt: end, daysLeft: daysUntil(t, now) } : { state: "paid", endsAt: end, daysLeft: daysUntil(t, now) };
  const lockAt = t + GRACE_DAYS * DAY;
  if (lockAt > now) return { state: "grace", was, endedAt: end, lockAt: new Date(lockAt), daysLeft: daysUntil(lockAt, now) };
  return { state: "locked", was, endedAt: end };
}

export const isLocked = (m: Pick<AccessOwner, "trial" | "trialEndsAt" | "paidUntil">, now = Date.now()) => accessOf(m, now).state === "locked";

/** No message goes from this account to its customers (automatic, scheduled, promotion): the account is locked, or the
 *  platform owner suspended it on /admin (owner decision 2026-12-19, review M5). Customers keep their cards either way. */
export const sendsStopped = (m: Pick<AccessOwner, "trial" | "trialEndsAt" | "paidUntil"> & { suspendedAt?: Date | null }, now = Date.now()) =>
  !!m.suspendedAt || isLocked(m, now);

/** No new card from this account's join links: the account is locked, or the platform owner suspended it on /admin
 *  (round 37, owner decision 6, review L34). Customers who already hold a card keep it and the returning-customer
 *  path of /api/issue still answers them. */
export const joinClosed = (m: Pick<AccessOwner, "trial" | "trialEndsAt" | "paidUntil"> & { suspendedAt?: Date | null }, now = Date.now()) =>
  !!m.suspendedAt || isLocked(m, now);

/** Join page and card issuing of a locked or suspended account (customers who already hold a card keep it). */
export const JOIN_LOCKED = "لا يمكن إصدار بطاقات جديدة من هذا النشاط حاليًا. إن كانت لديك بطاقة منه فهي ما زالت في محفظتك.";

/** What a locked account gets: nothing (no features, no active cards / scanner logins / geo-push addresses). */
export const LOCKED_PLAN: Plan = { ...getPlan(), name: "منتهٍ", nameEn: "Expired", limits: { cards: 0, scanners: 0, locations: 0 }, features: [] };

/** The plan whose limits and features apply now: the one plan during the trial, while paid and in the grace days;
 *  nothing once locked. */
export function planNow(m: AccessOwner, now = Date.now()): Plan {
  const a = accessOf(m, now);
  if (a.state === "locked") return LOCKED_PLAN;
  if (a.state === "trial" || (a.state === "grace" && a.was === "trial")) return getPlan(TRIAL_PLAN);
  return getPlan(m.plan);
}

/** «يوم واحد» / «يومان» / «3 أيام» / «14 يومًا». */
export const daysText = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومان" : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? "أيام" : "يومًا"}`);

/** DD/MM/YYYY on the Riyadh calendar (Latin digits); "بلا تاريخ انتهاء" for null. */
export function fmtDateRiyadh(d: Date | null | undefined) {
  if (!d) return "بلا تاريخ انتهاء";
  const r = new Date(d.getTime() + 3 * 3600e3);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(r.getUTCDate())}/${p(r.getUTCMonth() + 1)}/${r.getUTCFullYear()}`;
}

/** Subscription lengths a merchant can ask for: a month or a year (the owner can activate any length on /admin). */
export const REQUEST_MONTHS = [1, 12] as const;
export const monthsText = (n: number) => (n === 12 ? "سنة" : n === 1 ? "شهر واحد" : n === 2 ? "شهران" : n <= 10 ? `${n} أشهر` : `${n} شهرًا`);

/** Price for a length: the yearly price per whole year (12 months or more), the monthly price otherwise. Two decimals. */
export function priceFor(plan: Plan, months: number) {
  const sar = months >= 12 ? (plan.priceYearly * months) / 12 : plan.priceMonthly * months;
  return Math.round(sar * 100) / 100;
}

/**
 * The new `paidUntil` when `months` are added: from the end of the time the merchant already has (trial or paid, if
 * still in the future), otherwise from now. Calendar months on the Riyadh clock (UTC+3, no daylight saving), ending at
 * the last instant of that Riyadh day; 31 Jan + 1 month = end of 28/29 Feb.
 */
export function extendPaidUntil(m: Pick<AccessOwner, "trial" | "trialEndsAt" | "paidUntil">, months: number, now = Date.now()): Date {
  const a = accessOf(m, now);
  const from = (a.state === "trial" || a.state === "paid") && a.endsAt ? a.endsAt.getTime() : now;
  return addRiyadhMonths(from, months);
}

export function addRiyadhMonths(fromMs: number, months: number): Date {
  const r = new Date(fromMs + 3 * 3600e3); // Riyadh wall clock read through the UTC getters
  const total = r.getUTCMonth() + months;
  const y = r.getUTCFullYear() + Math.floor(total / 12);
  const mo = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const d = Math.min(r.getUTCDate(), last);
  return new Date(Date.UTC(y, mo, d, 23, 59, 59, 999) - 3 * 3600e3);
}

/* ---------- activation codes (format SLH-XXXX-XXXX) ---------- */
/** 31 characters: no 0/O, 1/I/L, so a code read out over the phone cannot be mistyped into another valid one. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LEN = 8;

/** The 8 code characters from what the merchant typed («slh-abcd efgh», Arabic digits, no prefix…), or "" if malformed. */
export function normalizeCode(raw: string): string {
  const s = String(raw ?? "")
    .slice(0, 60)
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const body = s.length === CODE_LEN + 3 && s.startsWith("SLH") ? s.slice(3) : s;
  if (body.length !== CODE_LEN) return "";
  for (const ch of body) if (!CODE_ALPHABET.includes(ch)) return "";
  return body;
}

export const formatCode = (body: string) => `SLH-${body.slice(0, 4)}-${body.slice(4)}`;
