import "server-only";
import { db } from "@/lib/db";
import { countSegment, type Rule } from "@/lib/segments";
import { configFromRow } from "@/lib/cardModel";
import { NOT_UNDONE, REFERRAL_NOTES } from "@/lib/scanner";
import { VISIT_TX_WHERE } from "@/lib/pushRules";
import { AR_WEEKDAYS } from "./time";
import { arCount } from "./plural";

/**
 * «ملخص الأسبوع»: up to three plain-language insights about the last 7 days (vs the 7 days before),
 * each with ONE action that opens an existing flow pre-filtered (customers list with `rules`, or the
 * push composer with the segment and a draft message). Counts come from the same segment rules the
 * links use, so the number in the sentence is the number the merchant sees after clicking.
 */
export type Insight = { id: string; tone: "up" | "down" | "warn" | "info"; icon: string; text: string; action: { label: string; href: string } };
export type Weekly = { state: "empty"; visits: number } | { state: "ok"; insights: Insight[] };

const DAY = 864e5;
const RIYADH = 3 * 3600e3;
const CUSTOMERS: [string, string, string, string] = ["عميل واحد", "عميلان", "عملاء", "عميلا"];
const CARDS: [string, string, string, string] = ["بطاقة واحدة", "بطاقتان", "بطاقات", "بطاقة"];
const VISITS: [string, string, string, string] = ["زيارة واحدة", "زيارتان", "زيارات", "زيارة"];
const MIN_VISITS = 10; // last 28 days — below this the summary would be noise

const ymd = (d: Date) => {
  const r = new Date(d.getTime() + RIYADH);
  return `${r.getUTCFullYear()}-${String(r.getUTCMonth() + 1).padStart(2, "0")}-${String(r.getUTCDate()).padStart(2, "0")}`;
};
const q = (rules: Rule[]) => encodeURIComponent(JSON.stringify(rules));
const customersLink = (rules: Rule[]) => `/dashboard/customers?rules=${q(rules)}`;
const pushLink = (rules: Rule[], text: string, card?: string) => `/dashboard/messages/push?rules=${q(rules)}&text=${encodeURIComponent(text)}${card ? `&card=${encodeURIComponent(card)}` : ""}`;

/** 20 → «8 مساءً», 9 → «9 صباحًا», 13 → «1 ظهرًا». */
const clock = (h: number) => {
  const hh = ((h % 24) + 24) % 24;
  const part = hh < 5 ? "ليلا" : hh < 12 ? "صباحًا" : hh < 15 ? "ظهرًا" : hh < 18 ? "عصرًا" : "مساءً";
  return { n: hh % 12 || 12, part };
};
const window3 = (h: number) => {
  const a = clock(h), b = clock(h + 3);
  return a.part === b.part ? `بين ${a.n} و${b.n} ${b.part}` : `بين ${a.n} ${a.part} و${b.n} ${b.part}`;
};

/** Visits in the last 28 days (the weekly summary's own count). Below MIN_VISITS the dashboard home is short (round 22). */
export async function recentVisitCount(merchantId: string, cardId: string | null, now = new Date()): Promise<number> {
  return db.transaction.count({
    // undone operations and referral payouts are not visits (review 2026-12-19B, L39), as the dashboard stats count
    // one visit rule with the dashboard report (a gift or coupon redeem with a purchase is a visit too; QA 2026-12-20 SIL-04)
    where: { merchantId, test: false, ...NOT_UNDONE, note: { notIn: REFERRAL_NOTES }, ...(cardId ? { customerCard: { cardId } } : {}), createdAt: { gte: new Date(now.getTime() - 28 * DAY), lte: now }, ...VISIT_TX_WHERE() },
  });
}
export const FRESH_VISITS = MIN_VISITS;

export async function weeklySummary(merchantId: string, cardId: string | null, now = new Date()): Promise<Weekly> {
  const weekStart = new Date(now.getTime() - 7 * DAY);
  const prevStart = new Date(now.getTime() - 14 * DAY);
  const monthStart = new Date(now.getTime() - 28 * DAY);
  const txWhere = { merchantId, test: false, ...NOT_UNDONE, note: { notIn: REFERRAL_NOTES }, ...(cardId ? { customerCard: { cardId } } : {}) };
  const [tx, cards, stampCards] = await Promise.all([
    db.transaction.findMany({
      where: { ...txWhere, createdAt: { gte: monthStart, lte: now }, ...VISIT_TX_WHERE() },
      select: { createdAt: true, isNew: true },
    }),
    // «انضم N عملاء جدد»: live (not removed) cards, the same predicate as the dashboard's newMembers / ccLive (review
    // 2026-12-19B, L41)
    db.customerCard.findMany({ where: { ...(cardId ? { cardId } : { card: { merchantId } }), status: { not: "removed" }, createdAt: { gte: prevStart, lte: now } }, select: { createdAt: true } }),
    db.card.findMany({ where: { merchantId, type: "stamp", ...(cardId ? { id: cardId } : {}) }, select: { id: true, design: true, settings: true, info: true, type: true, status: true, formFields: true, name: true, slug: true }, orderBy: [{ status: "asc" }, { createdAt: "asc" }] }),
  ]);
  if (tx.length < MIN_VISITS) return { state: "empty", visits: tx.length };

  const cand: (Insight & { score: number })[] = [];
  // the three insight counts run as SQL counts (countSegment translates these rules exactly); this used to load every
  // customer with all their cards and feedback, plus every stamp transaction, on each dashboard view
  const count = (rules: Rule[]) => countSegment(merchantId, rules, cardId ?? undefined);
  // the customers-list links carry the card filter as a rule
  const cardRule: Rule[] = cardId ? [{ field: "cardId", op: "in", value: cardId }] : [];

  // A. returning customers' visits, this week vs last week
  const inWeek = (t: Date) => t >= weekStart;
  const inPrev = (t: Date) => t >= prevStart && t < weekStart;
  const retCur = tx.filter((t) => !t.isNew && inWeek(t.createdAt)).length;
  const retPrev = tx.filter((t) => !t.isNew && inPrev(t.createdAt)).length;
  if (retPrev >= 5) {
    const p = Math.round(((retCur - retPrev) / retPrev) * 100);
    if (Math.abs(p) >= 10) {
      const up = p > 0;
      cand.push({
        id: "returning",
        tone: up ? "up" : "down",
        icon: up ? "users" : "bell",
        score: 1 + Math.min(3, Math.abs(p) / 15),
        text: `${up ? "زادت" : "قلّت"} زيارات العملاء العائدين ${Math.abs(p)}% عن الأسبوع الماضي: ${arCount(retCur, VISITS)} مقابل ${retPrev}.`,
        action: up
          ? { label: "اعرض العملاء العائدين", href: customersLink([{ field: "visits", op: "gte", value: "2" }, { field: "lastVisitAt", op: "inLastDays", value: "7" }]) }
          : {
              label: "ذكّرهم بإشعار",
              href: pushLink([{ field: "visits", op: "gte", value: "2" }, { field: "lastVisitAt", op: "before", value: ymd(weekStart) }], "اشتقنا لك! يسعدنا أن نراك هذا الأسبوع."),
            },
      });
    }
  }

  // B. about to sleep: came at least twice, last visit 14–35 days ago
  const sleepRules: Rule[] = [
    { field: "visits", op: "gte", value: "2" },
    { field: "lastVisitAt", op: "before", value: ymd(new Date(now.getTime() - 14 * DAY)) },
    { field: "lastVisitAt", op: "after", value: ymd(new Date(now.getTime() - 35 * DAY)) },
  ];
  const sleeping = await count(sleepRules);
  if (sleeping > 0)
    cand.push({
      id: "sleeping",
      tone: "warn",
      icon: "clock",
      score: sleeping >= 3 ? 2.6 + Math.min(1, sleeping / 10) : 1.1,
      text: `${arCount(sleeping, CUSTOMERS)} على وشك الانقطاع: ${sleeping === 1 ? "زارك مرتين على الأقل ولم يعد" : sleeping === 2 ? "زاراك مرتين على الأقل ولم يعودا" : "زاروك مرتين على الأقل ولم يعودوا"} منذ أسبوعين إلى خمسة أسابيع.`,
      action: { label: sleeping === 1 ? "أرسل له تذكيرًا" : sleeping === 2 ? "أرسل لهما تذكيرًا" : "أرسل لهم تذكيرًا", href: pushLink(sleepRules, "اشتقنا لك! يسعدنا أن نراك هذا الأسبوع.") },
    });

  // C. close to a reward (stamp cards): 1–2 stamps away. Per card: the segment is scoped to the card (so «stamps» is
  // that card's count, not the sum over every card) and judged against that card's own goal (review 2026-12-21,
  // MDE-8 + R40-C3); the link opens the push composer on the card with the most such customers
  {
    let close = 0;
    let best: { rules: Rule[]; n: number; cardId: string } | null = null;
    for (const sc of stampCards) {
      const goal = Math.max(1, configFromRow(sc).design.stampCount);
      if (goal < 4) continue;
      const rules: Rule[] = [{ field: "stamps", op: "gte", value: String(goal - 2) }, { field: "stamps", op: "lt", value: String(goal) }];
      const n = await countSegment(merchantId, rules, sc.id);
      close += n;
      if (n > 0 && (!best || n > best.n)) best = { rules, n, cardId: sc.id };
    }
    if (close > 0 && best)
      cand.push({
        id: "close",
        tone: "info",
        icon: "gift",
        score: 1.5 + Math.min(1, close / 10),
        text: `${arCount(close, CUSTOMERS)} على بُعد ختم أو ختمين من المكافأة.`,
        action: { label: close === 1 ? "شجّعه بإشعار" : close === 2 ? "شجّعهما بإشعار" : "شجّعهم بإشعار", href: pushLink(best.rules, "باقي لك ختم أو ختمان على مكافأتك! نراك قريبًا.", best.cardId) },
      });
  }

  // D. rewards ready but not redeemed
  const readyRules: Rule[] = [{ field: "rewardsAvailable", op: "gte", value: "1" }];
  const ready = await count(readyRules);
  if (ready > 0)
    cand.push({
      id: "ready",
      tone: "info",
      icon: "gift",
      score: 1.8 + Math.min(1, ready / 8),
      text: `${arCount(ready, CUSTOMERS)} ${ready === 1 ? "لديه" : ready === 2 ? "لديهما" : "لديهم"} مكافأة جاهزة لم ${ready === 1 ? "يصرفها" : ready === 2 ? "يصرفاها" : "يصرفوها"} بعد.`,
      action: { label: ready === 1 ? "ذكّره بإشعار" : ready === 2 ? "ذكّرهما بإشعار" : "ذكّرهم بإشعار", href: pushLink(readyRules, "مكافأتك جاهزة! تفضّل بزيارتنا لاستلامها.") },
    });

  // E. busiest day + 3-hour window over the last 4 weeks (Riyadh time)
  if (tx.length >= 20) {
    // only worth saying when one day clearly stands out (an even week is ≈14% a day)
    const byDay = Array(7).fill(0), byHour = Array(24).fill(0);
    for (const t of tx) {
      const r = new Date(t.createdAt.getTime() + RIYADH);
      byDay[r.getUTCDay()]++;
      byHour[r.getUTCHours()]++;
    }
    const day = byDay.indexOf(Math.max(...byDay));
    let bestH = 0, bestV = -1;
    for (let h = 0; h < 24; h++) {
      const v = byHour[h] + byHour[(h + 1) % 24] + byHour[(h + 2) % 24];
      if (v > bestV) [bestH, bestV] = [h, v];
    }
    const share = Math.round((byDay[day] / tx.length) * 100);
    if (share >= 18)
    cand.push({
      id: "peak",
      tone: "info",
      icon: "clock",
      score: 1.2,
      text: `${AR_WEEKDAYS[day]} أكثر أيامك ازدحامًا (${share}% من زيارات آخر 4 أسابيع)، والذروة ${window3(bestH)}.`,
      action: { label: "جدول إشعارًا قبل الذروة", href: `/dashboard/messages/push?text=${encodeURIComponent("عرض اليوم بانتظارك! تفضّل بزيارتنا قبل الزحمة.")}` },
    });
  }

  // F. new customers this week vs last week
  const newCur = cards.filter((c) => inWeek(c.createdAt)).length;
  const newPrev = cards.filter((c) => inPrev(c.createdAt)).length;
  if (newCur > 0) {
    const diff = newPrev ? Math.round(((newCur - newPrev) / newPrev) * 100) : null;
    cand.push({
      id: "new",
      tone: diff !== null && diff < 0 ? "down" : "up",
      icon: "users",
      score: 1 + (diff === null ? 0.3 : Math.min(1, Math.abs(diff) / 50)),
      // counts customer cards, not people (a person who joined two cards is two here): say «بطاقة» (QA 2026-12-20 SIL-04)
      text: `صدرت ${arCount(newCur, CARDS)} لعملاء انضموا هذا الأسبوع${newPrev ? ` مقابل ${newPrev} الأسبوع الماضي` : ""}.`,
      action: { label: "اعرض من انضم هذا الأسبوع", href: customersLink([{ field: "createdAt", op: "inLastDays", value: "7" }, ...cardRule]) },
    });
  }

  const insights = cand
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ score, ...i }) => { void score; return i; });
  return { state: "ok", insights };
}
