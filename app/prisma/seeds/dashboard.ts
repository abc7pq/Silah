/**
 * DASHBOARD area seed: a second location (radius + cardIds), a second manager with phone,
 * and ~30 extra members with 12 months of purchases, referrals, feedback and cashback so every
 * dashboard section has data for today / 7d / 4w / 12m.
 *
 * Own rows are tagged so the module can be re-run:
 *   - customers: Customer.extra.seed === "dashboard" (cascade → cards, transactions, feedback)
 *   - location:  name "فرع النخيل"   - manager: barista@silah.sa
 */
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import type { AreaSeed } from "./types";

const TAG = "dashboard";
const LOC_NAME = "فرع النخيل";
const MGR_EMAIL = "barista@silah.sa";
const DAY = 864e5;

const serial = () => {
  const b = randomBytes(12);
  let d = "";
  for (let i = 0; i < 12; i++) d += String(b[i] % 10);
  if (d[0] === "0") d = "7" + d.slice(1);
  return `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9, 12)}`;
};

const PEOPLE: [string, "m" | "f" | ""][] = [
  ["عبدالله الزهراني", "m"], ["لمى العنزي", "f"], ["تركي الشهري", "m"], ["جود القحطاني", "f"], ["سلمان البقمي", "m"],
  ["رهف الدوسري", "f"], ["ماجد العمري", "m"], ["شهد المالكي", "f"], ["فيصل الحربي", "m"], ["أروى السهلي", "f"],
  ["بندر الرشيدي", "m"], ["غادة الشمري", "f"], ["يزيد العتيبي", "m"], ["ليان الجهني", "f"], ["مشعل الغامدي", "m"],
  ["دانة الزهراني", "f"], ["نواف المطيري", "m"], ["سديم الخالدي", "f"], ["راكان السبيعي", "m"], ["وعد الأحمدي", "f"],
  ["حمد القرني", "m"], ["ريما الشهراني", "f"], ["أسامة الفيفي", ""], ["مها العسيري", "f"], ["زياد الثبيتي", "m"],
  ["نوف البلوي", "f"], ["عمر الحازمي", "m"], ["هند اليامي", ""], ["سعود الشريف", "m"], ["بشرى الصاعدي", "f"],
];

const COMMENTS: [number, string][] = [
  [5, "أفضل قهوة في الحي والختم الإلكتروني سهل جدًا"],
  [4, "خدمة ممتازة، أتمنى توسعة الجلسات"],
  [5, "المكافأة المجانية لطيفة جدًا"],
  [3, "القهوة جيدة لكن الانتظار طويل أحيانًا"],
  [2, "الطلب تأخر في وقت الذروة"],
  [5, "طاقم ودود وسريع"],
  [4, ""],
  [1, "لم يُسجل الختم في زيارتي الأخيرة"],
  [5, "أحب فكرة البطاقة في المحفظة"],
  [4, "الحلويات طازجة"],
  [5, "تجربة رائعة كل مرة"],
  [3, ""],
  [4, "أسعار مناسبة"],
  [5, "شكرًا على هدية عيد الميلاد"],
];

const seed: AreaSeed = async (ctx) => {
  const { db, merchantId, stampCardId, cashCardId, managerId } = ctx;
  const stampCardName = (await db.card.findUnique({ where: { id: stampCardId }, select: { name: true } }))?.name ?? "";
  const now = ctx.now;

  // ---------- cleanup own rows ----------
  const mine = await db.customer.findMany({ where: { merchantId, extra: { contains: `"seed":"${TAG}"` } }, select: { id: true } });
  if (mine.length) await db.customer.deleteMany({ where: { id: { in: mine.map((c) => c.id) } } });
  await db.manager.deleteMany({ where: { email: MGR_EMAIL } });
  await db.location.deleteMany({ where: { merchantId, name: LOC_NAME } });

  // ---------- second location + manager ----------
  const loc = await db.location.create({
    data: {
      merchantId,
      name: LOC_NAME,
      address: "طريق الأمير محمد بن سلمان، حي النخيل، الرياض",
      lat: 24.7466,
      lng: 46.6302,
      radius: 250,
      active: true,
      cardIds: JSON.stringify([stampCardId, cashCardId]),
      message: "فرع النخيل قريب منك — اطلب قهوتك واحصل على ختم إضافي ☕",
    },
  });
  const barista = await db.manager.create({
    data: {
      merchantId,
      name: "باريستا النخيل",
      email: MGR_EMAIL,
      phone: "+966551237788",
      notes: "جهاز الكاشير في فرع النخيل",
      locationId: loc.id,
      passwordHash: await bcrypt.hash("Scan1234!", 10),
    },
  });
  const staff = [managerId, barista.id, managerId];

  // ---------- deterministic randomness ----------
  let s = 4242;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const at = (dayOffset: number, hour?: number) => {
    const d = new Date(now.getTime() - dayOffset * DAY);
    d.setHours(hour ?? int(8, 22), int(0, 59), int(0, 59), 0);
    if (d > now) d.setTime(now.getTime() - int(5, 90) * 60e3);
    return d;
  };

  // creation offsets (days ago): a few today / this week / this month, the rest across the year
  const offsets = PEOPLE.map((_, i) => (i < 2 ? 0 : i < 5 ? int(1, 6) : i < 9 ? int(7, 27) : int(30, 360))).sort((a, b) => b - a);

  type Row = { ccId: string; customerId: string; created: Date; stamps: number; referralStamps: number };
  const rows: Row[] = [];
  const tx: { merchantId: string; customerCardId: string; managerId: string | null; kind: string; amount: number; purchase: number; isNew: boolean; device: string; balance: number; createdAt: Date; note?: string }[] = [];

  for (let i = 0; i < PEOPLE.length; i++) {
    const [name, gender] = PEOPLE[i];
    const created = at(offsets[i]);
    const year = int(1968, 2007);
    const dd = int(1, 28), mm = int(1, 12);
    const p2 = (n: number) => String(n).padStart(2, "0");
    const customer = await db.customer.create({
      data: {
        merchantId,
        name,
        phone: `+9665710${String(10000 + i).slice(1)}`,
        gender,
        birthday: `${p2(dd)}/${p2(mm)}`,
        utm: ["instagram", "store", "tiktok", "google", "referral"][i % 5],
        device: i % 3 ? "iPhone" : "Android",
        marketing: rnd() > 0.3,
        extra: JSON.stringify({ seed: TAG, dob: `${p2(dd)}/${p2(mm)}/${year}` }),
        createdAt: created,
      },
    });
    // referral: some later members were invited by an earlier one
    const referrer = i >= 6 && i % 3 === 0 ? rows[int(0, rows.length - 1)] : undefined;
    const via = ["apple", "google", "pwa", "apple", ""][i % 5];
    const cc = await db.customerCard.create({
      data: {
        code: serial(),
        cardId: stampCardId,
        customerId: customer.id,
        createdAt: created,
        installedVia: via,
        installedAt: via ? created : null,
        pushOptIn: !!via && rnd() > 0.25,
        utm: referrer ? "referral|link|" : "",
        referredById: referrer?.ccId ?? null,
      },
    });
    if (referrer) {
      referrer.referralStamps += 1;
      referrer.stamps += 1;
    }
    const row: Row = { ccId: cc.id, customerId: customer.id, created, stamps: referrer ? 1 : 0, referralStamps: 0 };
    rows.push(row);
    tx.push({ merchantId, customerCardId: cc.id, managerId: null, kind: "issue", amount: referrer ? 1 : 0, purchase: 0, isNew: true, device: "customer", balance: row.stamps, createdAt: created, note: referrer ? "إصدار البطاقة (إحالة)" : "إصدار البطاقة" });

    // visits between creation and now
    const ageDays = Math.max(0, Math.floor((now.getTime() - created.getTime()) / DAY));
    const nVisits = Math.max(1, Math.min(18, Math.round(ageDays / int(12, 30)) + int(1, 3)));
    let total = 0, visits = 0, redeemed = 0;
    let last: Date | null = null;
    for (let v = 0; v < nVisits; v++) {
      const off = v === 0 ? offsets[i] : Math.floor(ageDays * (1 - v / nVisits));
      let t = v === 0 ? new Date(created.getTime() + 20 * 60e3) : at(off);
      if (t > now) t = new Date(now.getTime() - int(2, 40) * 60e3);
      if (last && t <= last) t = new Date(last.getTime() + int(1, 3) * 3600e3);
      if (t > now) break;
      const purchase = int(18, 95) + (rnd() > 0.85 ? int(40, 160) : 0);
      row.stamps += 1;
      visits++;
      total += purchase;
      tx.push({ merchantId, customerCardId: cc.id, managerId: staff[(i + v) % 3], kind: "stamp", amount: 1, purchase, isNew: v === 0, device: "scanner", balance: row.stamps, createdAt: t });
      if (row.stamps >= 10) {
        row.stamps -= 10;
        redeemed++;
        tx.push({ merchantId, customerCardId: cc.id, managerId: staff[(i + v) % 3], kind: "redeem", amount: 10, purchase: 0, isNew: false, device: "scanner", balance: row.stamps, createdAt: new Date(t.getTime() + 60e3) });
      }
      last = t;
    }
    // regulars also came in today
    if (i % 4 === 1 && offsets[i] > 0 && last && last < new Date(now.getTime() - 3 * 3600e3)) {
      const t = new Date(now.getTime() - int(20, 170) * 60e3);
      const purchase = int(20, 80);
      row.stamps += 1;
      visits++;
      total += purchase;
      tx.push({ merchantId, customerCardId: cc.id, managerId: staff[i % 3], kind: "stamp", amount: 1, purchase, isNew: false, device: "scanner", balance: row.stamps, createdAt: t });
      last = t;
    }
    await db.customerCard.update({
      where: { id: cc.id },
      data: { visits, totalSpend: total, rewardsRedeemed: redeemed, lastVisitAt: last, lastRedeemAt: redeemed ? last : null },
    });
  }
  // persist final stamps + referral stamps
  for (const r of rows) await db.customerCard.update({ where: { id: r.ccId }, data: { stamps: r.stamps % 10, referralStamps: r.referralStamps } });

  // ---------- cashback card: a handful of members with balances in the last 4 weeks ----------
  for (let k = 0; k < 6; k++) {
    const r = rows[rows.length - 1 - k * 3];
    if (!r) continue;
    const created = at(int(3, 26));
    const cc = await db.customerCard.create({ data: { code: serial(), cardId: cashCardId, customerId: r.customerId, createdAt: created, installedVia: "pwa", installedAt: created } });
    let bal = 0, total = 0, visits = 0;
    let last: Date | null = null;
    tx.push({ merchantId, customerCardId: cc.id, managerId: null, kind: "issue", amount: 0, purchase: 0, isNew: true, device: "customer", balance: 0, createdAt: created });
    for (let v = 0; v < int(1, 4); v++) {
      const t = new Date(created.getTime() + (v + 1) * int(1, 4) * DAY);
      if (t > now) break;
      const purchase = int(40, 220);
      const cb = Math.round(purchase * 0.05 * 100) / 100;
      bal += cb;
      total += purchase;
      visits++;
      last = t;
      tx.push({ merchantId, customerCardId: cc.id, managerId: staff[v % 3], kind: "cashback", amount: cb, purchase, isNew: v === 0, device: "scanner", balance: bal, createdAt: t });
    }
    await db.customerCard.update({ where: { id: cc.id }, data: { balance: bal, totalSpend: total, visits, lastVisitAt: last } });
  }

  // ---------- points (only when a points/reward card exists for the merchant) ----------
  const rewardCard = await db.card.findFirst({ where: { merchantId, type: "reward" }, orderBy: { createdAt: "asc" } });
  if (rewardCard) {
    for (let k = 0; k < 5; k++) {
      const r = rows[k * 5 + 2];
      if (!r) continue;
      const created = at(int(10, 200));
      const cc = await db.customerCard.create({ data: { code: serial(), cardId: rewardCard.id, customerId: r.customerId, createdAt: created } });
      let pts = 0, last: Date | null = null, visits = 0, total = 0;
      for (let v = 0; v < int(2, 6); v++) {
        const t = new Date(Math.min(now.getTime() - 60e3, created.getTime() + (v + 1) * int(3, 20) * DAY));
        const purchase = int(25, 150);
        const p = Math.round(purchase / 10);
        pts += p;
        total += purchase;
        visits++;
        last = t;
        tx.push({ merchantId, customerCardId: cc.id, managerId: staff[v % 3], kind: "points", amount: p, purchase, isNew: v === 0, device: "scanner", balance: pts, createdAt: t });
      }
      await db.customerCard.update({ where: { id: cc.id }, data: { points: pts, visits, totalSpend: total, lastVisitAt: last } });
    }
  }

  await db.transaction.createMany({ data: tx.map((t) => ({ ...t, note: t.note ?? "" })) });

  // ---------- feedback spread over the year (a few this week) ----------
  for (let k = 0; k < COMMENTS.length; k++) {
    const r = rows[(k * 7) % rows.length];
    const [rating, comment] = COMMENTS[k];
    const off = k < 3 ? int(0, 5) : k < 6 ? int(7, 27) : int(30, 330);
    const t = at(off);
    await db.feedback.create({ data: { merchantId, customerId: r.customerId, rating, comment, cardName: stampCardName, createdAt: t < r.created ? new Date(r.created.getTime() + 3600e3) : t } });
  }
};

export default seed;
