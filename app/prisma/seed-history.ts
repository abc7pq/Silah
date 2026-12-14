/**
 * HISTORY seed — adds ~8 weeks of believable activity to the demo merchant (demo@silah.sa) so every
 * dashboard chart, the weekly summary, RFM segments and «على وشك الانقطاع» show real patterns.
 *
 *   npx tsx prisma/seed-history.ts        (re-runnable; also called at the end of prisma/seed.ts)
 *
 * What it models (all times in Riyadh, UTC+3, independent of the machine time zone):
 *   - customers joining at a growing rate (≈4 → 7 a week) plus an older cohort that joined 9–16 weeks ago
 *   - personas: regulars (every 2–5 days), occasionals (every 1–2 weeks), one-off visitors, customers who
 *     went quiet 2–5 weeks ago (→ "about to sleep") and some who stopped 6+ weeks ago (→ dormant segments)
 *   - weekday pattern: Thursday and Friday are the busiest days; Friday opens after the Jumuah prayer (13:00);
 *     evenings (17:00–23:00) are the busiest hours, with smaller morning and lunch peaks
 *   - purchase amounts of a Riyadh coffee shop (mostly 14–40 ر.س, bigger group orders at weekends)
 *   - ~15% of the new customers come through a referral link; 10 stamps = one free coffee, most rewards
 *     are redeemed on the spot, some wait for the next visit, a few customers are 1–2 stamps away
 *   - Ramadan is NOT modelled: Ramadan 1448 starts around February 2027, after this window.
 *
 * Idempotent: every row it creates hangs off customers tagged Customer.extra._seed = "history" whose phone
 * is in the reserved range +96658000xxxx. Re-running deletes only those customers (cascade → their cards,
 * transactions, feedback) and creates them again. Existing seeded customers/cards/serials are never touched.
 */
import { newPrismaClient, type PrismaClient } from "../src/lib/prisma";
import { randomBytes } from "crypto";
import { configFromRow, initialState } from "../src/lib/cardModel";

const TAG = "history";
const MARK = `"_seed":"${TAG}"`;
const PHONE_PREFIX = "+96658000";
const DAY = 864e5;
const RIYADH = 3 * 3600e3; // UTC+3, no DST

const FIRST_M = ["عبدالرحمن", "سعد", "ناصر", "مازن", "هشام", "إبراهيم", "طلال", "وليد", "أنس", "رائد", "سامي", "حسام", "عادل", "مشاري", "علي", "مهند", "بدر", "خالد", "سيف", "نايف"];
const FIRST_F = ["العنود", "الجوهرة", "أريج", "رنا", "سمر", "ديما", "لولوة", "هالة", "منار", "بيان", "شوق", "جنى", "تالا", "روان", "نجلاء", "حصة", "ملاك", "ريناد", "أمل", "ثريا"];
const LAST = ["القحطاني", "العتيبي", "الدوسري", "الشمري", "المطيري", "الحربي", "الزهراني", "الغامدي", "السبيعي", "العنزي", "الشهري", "المالكي", "الرشيدي", "البقمي", "الجهني", "العمري", "السلمي", "الحمدان", "التميمي", "الخثلان"];
const SOURCES = ["instagram", "google", "qr", "snapchat", "tiktok", "whatsapp", "direct", "qr", "instagram", "qr"];
const COMMENTS: [number, string][] = [
  [5, "قهوة ممتازة والموظفون لطفاء"],
  [5, "أحب الختم في المحفظة، ما عاد أنسى البطاقة"],
  [4, "الجلسات مريحة مساءً"],
  [4, "سريعين حتى وقت الزحمة"],
  [3, "زحمة يوم الخميس كثير"],
  [5, "قهوتي المجانية وصلت بسرعة"],
  [2, "تأخر الطلب الجمعة بعد الصلاة"],
  [4, ""],
  [5, "أفضل كورتادو في الرياض"],
  [3, "الأسعار ارتفعت قليلا"],
];

type Persona = "regular" | "occasional" | "oneoff" | "quiet" | "lapsed";

/** Day weights by Riyadh weekday (0 = Sunday … 6 = Saturday): Thursday and Friday peak. */
const DAY_W = [0.85, 0.8, 0.85, 0.95, 1.45, 1.35, 1.05];
/** Hour weights 7:00–23:00 (Riyadh); evenings busiest. */
const HOUR_W: Record<number, number> = { 7: 0.6, 8: 0.9, 9: 0.8, 10: 0.45, 11: 0.35, 12: 0.55, 13: 0.6, 14: 0.45, 15: 0.5, 16: 0.65, 17: 0.9, 18: 1.0, 19: 1.15, 20: 1.3, 21: 1.25, 22: 0.9, 23: 0.45 };

export async function seedHistory(db: PrismaClient, now = new Date()) {
  const merchant = await db.merchant.findUnique({ where: { email: "demo@silah.sa" }, select: { id: true } });
  if (!merchant) {
    console.log("  seed-history: demo merchant not found — skipped");
    return;
  }
  const merchantId = merchant.id;
  const card = await db.card.findUnique({ where: { slug: "alrukn-stamps" } });
  if (!card || card.merchantId !== merchantId) {
    console.log("  seed-history: card alrukn-stamps not found — skipped");
    return;
  }
  const cfg = configFromRow(card);
  const goal = Math.max(1, cfg.design.stampCount || 10);
  const staff = (await db.manager.findMany({ where: { merchantId, active: true }, orderBy: { createdAt: "asc" }, select: { id: true } })).map((m) => m.id);

  // ---------- cleanup own rows only ----------
  const del = await db.customer.deleteMany({ where: { merchantId, OR: [{ extra: { contains: MARK } }, { phone: { startsWith: PHONE_PREFIX } }] } });

  // ---------- deterministic randomness ----------
  let s = 20261205;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const weighted = <T extends string | number>(w: Record<T, number> | number[]): number => {
    const entries = Array.isArray(w) ? w.map((v, i) => [i, v] as const) : (Object.entries(w) as [string, number][]).map(([k, v]) => [Number(k), v] as const);
    const total = entries.reduce((a, [, v]) => a + v, 0);
    let x = rnd() * total;
    for (const [k, v] of entries) if ((x -= v) <= 0) return k;
    return entries[entries.length - 1][0];
  };

  // Riyadh calendar helpers (work in "Riyadh wall time as UTC" and convert back)
  const rDay = (t: number) => Math.floor((t + RIYADH) / DAY); // Riyadh day number
  const rWeekday = (dayNo: number) => (dayNo + 4) % 7; // 1970-01-01 was a Thursday (4)
  const at = (dayNo: number, hour: number, minute: number) => new Date(dayNo * DAY + hour * 3600e3 + minute * 60e3 - RIYADH);
  const today = rDay(now.getTime());

  /** A visit moment on Riyadh day `dayNo` following the hourly pattern (Friday opens at 13:00). */
  const visitAt = (dayNo: number) => {
    const fri = rWeekday(dayNo) === 5;
    const hours = Object.fromEntries(Object.entries(HOUR_W).filter(([h]) => !fri || Number(h) >= 13)) as Record<number, number>;
    return at(dayNo, weighted(hours), int(0, 59));
  };
  /** Next day the customer comes in, about `gap` days later, nudged towards busy weekdays. */
  const nextDay = (from: number, gap: number) => {
    const d = from + Math.max(1, Math.round(gap));
    const opts = [d - 1, d, d + 1, d + 2].filter((x) => x > from);
    return opts[weighted(opts.map((x) => DAY_W[rWeekday(x)] ** 3))];
  };
  const amount = (dayNo: number, hour: number) => {
    const wk = rWeekday(dayNo);
    let a = int(14, 38);
    if (rnd() < 0.3) a += int(8, 22); // pastry / second drink
    if ((wk === 4 || wk === 5) && hour >= 17 && rnd() < 0.25) a += int(40, 110); // weekend group order
    return rnd() < 0.2 ? a + 0.5 : a;
  };

  // ---------- who joins when ----------
  type Plan = { joinDay: number; persona: Persona; referrerIdx?: number };
  const plans: Plan[] = [];
  // older cohort (joined 9–16 weeks ago) — the base of returning customers at the start of the window
  for (let i = 0; i < 16; i++) plans.push({ joinDay: today - int(63, 112), persona: pick(["regular", "regular", "occasional", "occasional", "quiet", "lapsed", "lapsed"] as const) });
  // last 8 weeks: growing intake ≈ 4 → 7 per week
  for (let w = 7; w >= 0; w--) {
    const n = Math.round(5 + (7 - w) * 0.45 + rnd() * 1.5);
    for (let k = 0; k < n; k++) {
      let d = today - w * 7 - int(0, 6);
      if (d > today) d = today;
      for (let j = 0; j < 2; j++) if (rnd() > DAY_W[rWeekday(d)] / 1.45 && d > today - 56) d -= 1;
      const ageW = (today - d) / 7;
      const persona: Persona = ageW > 5 ? pick(["regular", "occasional", "occasional", "oneoff", "quiet", "quiet", "lapsed"]) : ageW > 2.5 ? pick(["regular", "occasional", "oneoff", "quiet"]) : pick(["regular", "occasional", "occasional", "oneoff"]);
      plans.push({ joinDay: d, persona });
    }
  }
  plans.sort((a, b) => a.joinDay - b.joinDay);
  // ~15% of the window's new customers were referred by someone who joined earlier
  plans.forEach((p, i) => {
    if (p.joinDay > today - 56 && i > 4 && rnd() < 0.16) p.referrerIdx = int(0, i - 1);
  });

  type Built = { customerId: string; ccId: string; stamps: number; referralStamps: number };
  const built: Built[] = [];
  const tx: { merchantId: string; customerCardId: string; managerId: string | null; kind: string; amount: number; purchase: number; isNew: boolean; device: string; balance: number; note: string; createdAt: Date }[] = [];
  const feedbackQueue: { customerId: string; at: Date }[] = [];
  const usedNames = new Set<string>();
  let visitsTotal = 0;

  for (let i = 0; i < plans.length; i++) {
    const p = plans[i];
    const female = rnd() < 0.46;
    let name = "";
    for (let k = 0; k < 20 && (!name || usedNames.has(name)); k++) name = `${pick(female ? FIRST_F : FIRST_M)} ${pick(LAST)}`;
    usedNames.add(name);
    const joinedAt = p.joinDay === today ? new Date(Math.min(now.getTime() - int(30, 240) * 60e3, visitAt(p.joinDay).getTime())) : visitAt(p.joinDay);
    const referrer = p.referrerIdx !== undefined ? built[p.referrerIdx] : undefined;
    const source = referrer ? "referral" : pick(SOURCES);
    const year = int(1972, 2008);
    const p2 = (n: number) => String(n).padStart(2, "0");
    const dd = int(1, 28), mm = int(1, 12);
    const via = pick(["apple", "apple", "apple", "google", "google", "pwa", "", "apple", "google", "pwa"]);
    const customer = await db.customer.create({
      data: {
        merchantId,
        name,
        phone: `${PHONE_PREFIX}${String(1000 + i).slice(-4)}`,
        gender: rnd() < 0.12 ? "" : female ? "f" : "m",
        birthday: rnd() < 0.8 ? `${p2(dd)}/${p2(mm)}` : "",
        utm: source,
        device: via === "apple" ? "iPhone" : via === "google" ? "Android" : pick(["iPhone", "Android"]),
        marketing: rnd() < 0.78,
        extra: JSON.stringify({ _seed: TAG, dob: `${p2(dd)}/${p2(mm)}/${year}` }),
        createdAt: joinedAt,
      },
    });
    const init = initialState(cfg, joinedAt, { utm: source });
    const cc = await db.customerCard.create({
      data: {
        code: serial(),
        cardId: card.id,
        customerId: customer.id,
        createdAt: joinedAt,
        installedVia: via,
        installedAt: via ? new Date(joinedAt.getTime() + int(1, 9) * 60e3) : null,
        pushOptIn: !!via && rnd() < 0.85,
        utm: referrer ? "referral|link|" : `${source}||`,
        referredById: referrer?.ccId ?? null,
        expiresAt: init.expiresAt,
      },
    });
    const row: Built = { customerId: customer.id, ccId: cc.id, stamps: (init.stamps ?? 0) + (referrer ? 1 : 0), referralStamps: 0 };
    if (referrer) {
      referrer.referralStamps += 1;
      referrer.stamps += 1;
    }
    built.push(row);
    tx.push({ merchantId, customerCardId: cc.id, managerId: null, kind: "issue", amount: row.stamps, purchase: 0, isNew: true, device: "customer", balance: row.stamps, note: referrer ? "إصدار البطاقة (إحالة)" : "إصدار البطاقة", createdAt: joinedAt });

    // ---------- visits ----------
    const stopDay =
      p.persona === "quiet"
        ? Math.max(p.joinDay + int(6, 14), today - int(15, 33))
        : p.persona === "lapsed"
          ? Math.max(p.joinDay + int(5, 20), today - int(42, 75))
          : p.persona === "oneoff"
            ? p.joinDay + int(0, 20)
            : today;
    const gapFor = () => (p.persona === "regular" ? 1.5 + rnd() * 3 : p.persona === "occasional" ? 5 + rnd() * 8 : p.persona === "oneoff" ? 12 + rnd() * 20 : 3 + rnd() * 5);
    const maxVisits = p.persona === "oneoff" ? int(1, 2) : 60;
    let day = p.joinDay;
    let first = true;
    let visits = 0, spend = 0, available = 0, redeemed = 0;
    let last: Date | null = null, lastReward: Date | null = null, lastRedeem: Date | null = null;
    while (day <= Math.min(today, stopDay) && visits < maxVisits) {
      const t = first ? new Date(joinedAt.getTime() + int(2, 12) * 60e3) : visitAt(day);
      if (t.getTime() > now.getTime() - 5 * 60e3) break;
      const hour = new Date(t.getTime() + RIYADH).getUTCHours();
      const purchase = amount(day, hour);
      const mgr = staff.length ? staff[(i + visits) % staff.length] : null;
      row.stamps += 1;
      visits++;
      spend += purchase;
      tx.push({ merchantId, customerCardId: cc.id, managerId: mgr, kind: "stamp", amount: 1, purchase, isNew: first, device: "scanner", balance: row.stamps, note: "", createdAt: t });
      // a reward is completed; most are redeemed on the spot, some on the next visit
      if (row.stamps >= goal) {
        row.stamps -= goal;
        available++;
        lastReward = t;
      }
      if (available > 0 && rnd() < 0.75) {
        available--;
        redeemed++;
        lastRedeem = new Date(t.getTime() + 90e3);
        tx.push({ merchantId, customerCardId: cc.id, managerId: mgr, kind: "redeem", amount: 1, purchase: 0, isNew: false, device: "scanner", balance: row.stamps, note: "قهوة مجانية", createdAt: lastRedeem });
      }
      if (rnd() < 0.07) feedbackQueue.push({ customerId: customer.id, at: new Date(t.getTime() + 2 * 3600e3) });
      last = t;
      first = false;
      day = nextDay(day, gapFor());
    }
    visitsTotal += visits;
    await db.customerCard.update({
      where: { id: cc.id },
      data: { visits, totalSpend: spend, rewardsAvailable: available, rewardsRedeemed: redeemed, lastVisitAt: last, lastRewardAt: lastReward, lastRedeemAt: lastRedeem },
    });
  }
  for (const r of built) await db.customerCard.update({ where: { id: r.ccId }, data: { stamps: r.stamps, referralStamps: r.referralStamps } });
  for (let k = 0; k < tx.length; k += 500) await db.transaction.createMany({ data: tx.slice(k, k + 500) });

  const cardName = card.name;
  let fb = 0;
  for (const f of feedbackQueue) {
    if (f.at > now) continue;
    const [rating, comment] = COMMENTS[fb++ % COMMENTS.length];
    await db.feedback.create({ data: { merchantId, customerId: f.customerId, rating, comment, cardName, createdAt: f.at } });
  }
  console.log(`  seed-history: replaced ${del.count} → ${built.length} customers, ${visitsTotal} visits, ${tx.length} transactions, ${fb} ratings (8 weeks, Riyadh time; no Ramadan pattern)`);
}

function serial() {
  const b = randomBytes(12);
  let d = "";
  for (let i = 0; i < 12; i++) d += String(b[i] % 10);
  if (d[0] === "0") d = "7" + d.slice(1);
  return `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9, 12)}`;
}

// Standalone: `npx tsx prisma/seed-history.ts`
if (/seed-history\.ts$/.test(process.argv[1] ?? "")) {
  const db = newPrismaClient();
  seedHistory(db)
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => db.$disconnect());
}
