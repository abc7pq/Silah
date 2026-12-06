/**
 * Customers area demo data.
 * - enriches the 8 core customers (gender, email, installation, UTM)
 * - adds 17 customers (marked Customer.extra._seed = "customers") spread across RFM segments,
 *   with empty genders/birthdays for the Health pills, a birthday today and one within 30 days
 * - 2 saved filters / segments, a few feedbacks
 * Re-runnable: deletes its own rows first.
 */
import type { AreaSeed } from "./types";
import { configFromRow } from "../../src/lib/cardModel";
import { serialCode } from "../../src/lib/ids";

const MARK = '"_seed":"customers"';
const FILTER_NAMES = ["عملاء إنستغرام", "قريبون من المكافأة", "عملاء رمضان"];

const CORE: Record<string, { gender: string; email: string; via: string; utm: string }> = {
  "+966554414410": { gender: "f", email: "sara@example.com", via: "apple", utm: "instagram|social|ramadan" },
  "+966502282281": { gender: "m", email: "", via: "google", utm: "store|qr|" },
  "+966549039032": { gender: "f", email: "noura@example.com", via: "apple", utm: "referral|link|" },
  "+966561115566": { gender: "m", email: "khalid@example.com", via: "pwa", utm: "store|qr|" },
  "+966533337788": { gender: "", email: "", via: "google", utm: "instagram|social|ramadan" },
  "+966598881212": { gender: "m", email: "", via: "", utm: "tiktok|social|summer" },
  "+966507776655": { gender: "f", email: "haya@example.com", via: "apple", utm: "store|qr|" },
  "+966551234500": { gender: "", email: "", via: "", utm: "google|cpc|brand" },
};

type P = { name: string; phone: string; gender: string; email: string; bday: string | "TODAY" | "SOON"; device: string; via: string; utm: string; visits: number; lastDays: number; createdDays: number; city?: string; rating?: [number, string]; cash?: boolean };

const PEOPLE: P[] = [
  { name: "ليان الزهراني", phone: "+966551000101", gender: "f", email: "layan@example.com", bday: "TODAY", device: "iPhone", via: "apple", utm: "instagram|social|ramadan", visits: 10, lastDays: 3, createdDays: 80, city: "الرياض", rating: [5, "أفضل لاتيه في الحي"] },
  { name: "تركي العنزي", phone: "+966551000102", gender: "m", email: "", bday: "SOON", device: "Android", via: "google", utm: "store|qr|", visits: 9, lastDays: 40, createdDays: 120 },
  { name: "منيرة الرشيدي", phone: "+966551000103", gender: "f", email: "munira@example.com", bday: "22/07", device: "iPhone", via: "apple", utm: "tiktok|social|summer", visits: 11, lastDays: 75, createdDays: 160, city: "جدة" },
  { name: "بندر الشهري", phone: "+966551000104", gender: "m", email: "", bday: "", device: "Android", via: "pwa", utm: "store|qr|", visits: 5, lastDays: 8, createdDays: 45, rating: [4, "خدمة لطيفة"] },
  { name: "دانة الفيفي", phone: "+966551000105", gender: "", email: "dana@example.com", bday: "03/02", device: "iPhone", via: "", utm: "instagram|social|ramadan", visits: 4, lastDays: 45, createdDays: 90 },
  { name: "ماجد الحارثي", phone: "+966551000106", gender: "m", email: "", bday: "", device: "Android", via: "google", utm: "google|cpc|brand", visits: 6, lastDays: 70, createdDays: 140, cash: true },
  { name: "شهد القرني", phone: "+966551000107", gender: "f", email: "", bday: "11/10", device: "iPhone", via: "apple", utm: "referral|link|", visits: 1, lastDays: 5, createdDays: 6, rating: [3, "جيد لكن السعر مرتفع"] },
  { name: "يزيد البقمي", phone: "+966551000108", gender: "", email: "", bday: "", device: "Desktop", via: "", utm: "", visits: 2, lastDays: 50, createdDays: 70 },
  { name: "رهف الجهني", phone: "+966551000109", gender: "f", email: "rahaf@example.com", bday: "28/04", device: "iPhone", via: "pwa", utm: "instagram|story|winter", visits: 0, lastDays: 0, createdDays: 2 },
  { name: "سلطان المالكي", phone: "+966551000110", gender: "m", email: "sultan@example.com", bday: "15/01", device: "Android", via: "", utm: "store|qr|", visits: 2, lastDays: 85, createdDays: 100, rating: [2, "انتظرت طويلا"] },
  { name: "جود العمري", phone: "+966551000111", gender: "f", email: "", bday: "", device: "iPhone", via: "apple", utm: "tiktok|social|summer", visits: 8, lastDays: 12, createdDays: 95, city: "الدمام", cash: true },
  { name: "نايف السهلي", phone: "+966551000112", gender: "m", email: "", bday: "09/09", device: "Android", via: "google", utm: "google|cpc|brand", visits: 3, lastDays: 20, createdDays: 35 },
  { name: "أروى الخالدي", phone: "+966551000113", gender: "", email: "arwa@example.com", bday: "19/06", device: "iPhone", via: "", utm: "referral|link|", visits: 1, lastDays: 33, createdDays: 34 },
  { name: "فيصل الثبيتي", phone: "+966551000114", gender: "m", email: "", bday: "", device: "Android", via: "pwa", utm: "instagram|social|ramadan", visits: 7, lastDays: 2, createdDays: 60, rating: [5, "طاقم رائع"] },
  { name: "لمى الصاعدي", phone: "+966551000115", gender: "f", email: "lama@example.com", bday: "07/03", device: "iPhone", via: "apple", utm: "store|qr|", visits: 12, lastDays: 1, createdDays: 150, city: "الرياض", cash: true },
  { name: "عمر باوزير", phone: "+966551000116", gender: "m", email: "", bday: "30/11", device: "Android", via: "", utm: "", visits: 0, lastDays: 0, createdDays: 1 },
  { name: "غادة الأحمدي", phone: "+966551000117", gender: "f", email: "", bday: "", device: "iPhone", via: "google", utm: "tiktok|social|summer", visits: 4, lastDays: 62, createdDays: 110, rating: [4, ""] },
];

const p2 = (n: number) => String(n).padStart(2, "0");
const ddmm = (d: Date) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;

const seed: AreaSeed = async ({ db, now, merchantId, stampCardId, cashCardId, managerId }) => {
  // ---- cleanup own rows (cascade removes their cards, transactions, feedbacks) ----
  await db.customer.deleteMany({ where: { merchantId, extra: { contains: MARK } } });
  await db.customer.deleteMany({ where: { merchantId, phone: { in: PEOPLE.map((p) => p.phone) } } });
  await db.savedFilter.deleteMany({ where: { merchantId, name: { in: FILTER_NAMES } } });

  // ---- enrich core customers ----
  for (const [phone, v] of Object.entries(CORE)) {
    const c = await db.customer.findUnique({ where: { merchantId_phone: { merchantId, phone } } });
    if (!c) continue;
    await db.customer.update({ where: { id: c.id }, data: { gender: v.gender, email: v.email, utm: v.utm.split("|")[0] } });
    await db.customerCard.updateMany({
      where: { customerId: c.id, cardId: stampCardId },
      data: { installedVia: v.via, installedAt: v.via ? c.createdAt : null, pushOptIn: !!v.via, utm: v.utm },
    });
  }

  // ---- extra customers ----
  const stampCard = await db.card.findUniqueOrThrow({ where: { id: stampCardId } });
  const cfg = configFromRow(stampCard);
  const total = Math.max(1, cfg.design.stampCount);
  const welcome = cfg.settings.welcomeStamps || 0;
  const day = 864e5;
  let k = 0;
  for (const p of PEOPLE) {
    k++;
    const created = new Date(now.getTime() - p.createdDays * day);
    created.setHours(10 + (k % 8), (k * 7) % 60, 0, 0);
    if (created > now) created.setTime(now.getTime() - 3600e3);
    const bday = p.bday === "TODAY" ? ddmm(now) : p.bday === "SOON" ? ddmm(new Date(now.getTime() + 12 * day)) : p.bday;
    const extra: Record<string, string> = { _seed: "customers" };
    if (p.city) extra["المدينة"] = p.city;
    const c = await db.customer.create({
      data: { merchantId, name: p.name, phone: p.phone, email: p.email, gender: p.gender, birthday: bday, device: p.device, utm: p.utm.split("|")[0], marketing: k % 4 !== 0, extra: JSON.stringify(extra), createdAt: created },
    });
    const cc = await db.customerCard.create({
      data: { code: serialCode(), cardId: stampCardId, customerId: c.id, stamps: welcome, installedVia: p.via, installedAt: p.via ? created : null, pushOptIn: !!p.via, utm: p.utm, createdAt: created },
    });
    await db.transaction.create({ data: { merchantId, customerCardId: cc.id, kind: "issue", isNew: true, amount: welcome, balance: welcome, device: "customer", note: "إصدار البطاقة", createdAt: created } });

    // visits spread between creation and (now - lastDays)
    let stamps = welcome, avail = 0, redeemed = 0, spend = 0;
    let last: Date | null = null, lastReward: Date | null = null, lastRedeem: Date | null = null;
    const endT = now.getTime() - p.lastDays * day;
    for (let v = 0; v < p.visits; v++) {
      const t = new Date(p.visits === 1 ? endT : created.getTime() + ((endT - created.getTime()) * (v + 1)) / p.visits);
      if (t > now) t.setTime(now.getTime() - 600e3);
      const purchase = 18 + ((k * 13 + v * 7) % 40);
      spend += purchase;
      stamps += 1;
      if (stamps >= total) { stamps -= total; avail++; lastReward = t; }
      last = t;
      await db.transaction.create({
        data: { merchantId, customerCardId: cc.id, managerId, kind: "stamp", amount: 1, purchase, balance: stamps, isNew: v === 0, device: "scanner", createdAt: t },
      });
      if (avail > 0 && (k + v) % 3 === 0) {
        avail--; redeemed++; lastRedeem = t;
        await db.transaction.create({ data: { merchantId, customerCardId: cc.id, managerId, kind: "redeem", amount: 1, balance: stamps, device: "scanner", note: cfg.settings.rewardName, createdAt: new Date(t.getTime() + 60e3) } });
      }
    }
    await db.customerCard.update({
      where: { id: cc.id },
      data: { stamps, visits: p.visits, totalSpend: spend, rewardsAvailable: avail, rewardsRedeemed: redeemed, lastVisitAt: last, lastRewardAt: lastReward, lastRedeemAt: lastRedeem, referralStamps: k % 5 === 0 ? 2 : 0 },
    });
    if (p.cash) {
      const cb = await db.customerCard.create({
        data: { code: serialCode(), cardId: cashCardId, customerId: c.id, balance: 12.5 + k, installedVia: p.via, installedAt: p.via ? created : null, utm: p.utm, createdAt: created },
      });
      await db.transaction.create({ data: { merchantId, customerCardId: cb.id, kind: "issue", isNew: true, device: "dashboard", note: "إصدار من لوحة التحكم", createdAt: created } });
    }
    if (p.rating) {
      await db.feedback.create({
        data: { merchantId, customerId: c.id, rating: p.rating[0], comment: p.rating[1], cardName: stampCard.name, createdAt: last ?? created },
      });
    }
  }

  // ---- saved filters / segments ----
  await db.savedFilter.createMany({
    data: [
      { merchantId, name: FILTER_NAMES[0], kind: "filter", rules: JSON.stringify([{ field: "utmSource", op: "eq", value: "instagram" }]) },
      { merchantId, name: FILTER_NAMES[1], kind: "segment", rules: JSON.stringify([{ field: "stamps", op: "gte", value: String(Math.max(1, total - 3)) }]) },
      { merchantId, name: FILTER_NAMES[2], kind: "segment", rules: JSON.stringify([{ field: "utmCampaign", op: "eq", value: "ramadan" }, { field: "installed", op: "eq", value: "true" }]) },
    ],
  });
};

export default seed;
