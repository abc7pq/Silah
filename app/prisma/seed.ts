import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { TEMPLATES, getTemplate } from "../src/config/templates";
import { SAMPLE_BRAND, SAMPLE_LOGO } from "../src/config/samples";
import { applyScan, configFromRow, initialState, type CardState } from "../src/lib/cardModel";
import { TRIAL_DAYS } from "../src/config/plans";
import { readdirSync } from "fs";
import { join } from "path";
import { pathToFileURL } from "url";
import type { SeedCtx, AreaSeed } from "./seeds/types";
import { seedHistory } from "./seed-history";

const db = new PrismaClient();
const code = () => { const d = Array.from(randomBytes(12), (b) => String(b % 10)).join("").replace(/^0/, "7"); return `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9)}`; };

async function main() {
  await db.lead.deleteMany();
  await db.merchant.deleteMany(); // cascades to everything else

  const now = new Date();

  // ---- Demo merchant (login recorded in README) ----
  const demo = await db.merchant.create({
    data: {
      email: "demo@silah.sa",
      passwordHash: await bcrypt.hash("Demo1234!", 10),
      name: "عبدالله",
      companyName: "قهوة الرُّكن",
      businessType: "مقهى",
      phone: "+966500000000",
      onboarded: true,
      plan: "business",
      trial: true,
      trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * 864e5),
      apiKey: "sk_" + randomBytes(12).toString("hex"),
    },
  });

  const olaya = await db.location.create({
    data: { merchantId: demo.id, name: "فرع العليا", address: "طريق الملك فهد، الرياض", lat: 24.6995, lng: 46.6849, message: "أنت قريب من قهوة الرُّكن! قهوتك بانتظارك ☕" },
  });

  const cashier = await db.manager.create({
    data: {
      merchantId: demo.id,
      name: "كاشير ١",
      email: "cashier@silah.sa",
      passwordHash: await bcrypt.hash("Scan1234!", 10),
      notes: "جهاز الكاشير الرئيسي",
      locationId: olaya.id,
    },
  });

  const coffee = getTemplate("coffee-stamps")!.build("قهوة الرُّكن");
  coffee.name = "بطاقة أختام الرُّكن";
  coffee.info.companyName = "قهوة الرُّكن";
  coffee.info.issuer = { name: "قهوة الرُّكن", email: "hello@alrukn.sa", phone: "+966500000000" };
  const stampCard = await db.card.create({
    data: {
      merchantId: demo.id,
      slug: "alrukn-stamps",
      name: coffee.name,
      type: "stamp",
      status: "active",
      design: JSON.stringify(coffee.design),
      settings: JSON.stringify({ ...coffee.settings, oncePerDay: false }),
      info: JSON.stringify(coffee.info),
      formFields: JSON.stringify(coffee.formFields),
    },
  });

  const cb = getTemplate("flowers-cashback")!.build("قهوة الرُّكن");
  cb.name = "رصيد الرُّكن";
  cb.info.companyName = "قهوة الرُّكن";
  cb.design = { ...cb.design, bg: "#0E3B43", text: "#FFFFFF", stampOn: "#F9A8D4", stripBg: "#1F7A74", stripImage: "/samples/bakery.svg" };
  const cashCard = await db.card.create({
    data: {
      merchantId: demo.id,
      slug: "alrukn-cashback",
      name: cb.name,
      type: "cashback",
      status: "inactive",
      design: JSON.stringify(cb.design),
      settings: JSON.stringify(cb.settings),
      info: JSON.stringify(cb.info),
      formFields: JSON.stringify(cb.formFields),
    },
  });

  const people = [
    ["سارة العتيبي", "+966554414410", "14/03", "instagram", "iPhone"],
    ["فهد القحطاني", "+966502282281", "02/08", "store", "Android"],
    ["نورة الشمري", "+966549039032", "21/01", "referral", "iPhone"],
    ["خالد الدوسري", "+966561115566", "09/11", "store", "iPhone"],
    ["ريم الحربي", "+966533337788", "30/06", "instagram", "Android"],
    ["محمد الغامدي", "+966598881212", "17/09", "tiktok", "iPhone"],
    ["هيا المطيري", "+966507776655", "05/12", "store", "iPhone"],
    ["عبدالعزيز السبيعي", "+966551234500", "", "google", "Android"],
  ];

  const customerIds: string[] = [];
  const customerCardIds: string[] = [];
  const cfg = configFromRow(stampCard);
  let rnd = 7;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);

  for (let i = 0; i < people.length; i++) {
    const [name, phone, birthday, utm, device] = people[i];
    const created = new Date(now.getTime() - (30 - i * 3) * 864e5);
    const customer = await db.customer.create({
      data: { merchantId: demo.id, name, phone, birthday, utm, device, marketing: true, createdAt: created },
    });
    customerIds.push(customer.id);
    const init = initialState(cfg, created);
    let st: CardState = { stamps: init.stamps ?? 0, points: 0, balance: 0, totalSpend: 0, visits: 0, rewardsAvailable: 0, rewardsRedeemed: 0, used: false, expiresAt: init.expiresAt };
    const cc = await db.customerCard.create({
      data: { code: code(), cardId: stampCard.id, customerId: customer.id, stamps: st.stamps, createdAt: created },
    });
    customerCardIds.push(cc.id);
    await db.transaction.create({
      data: { merchantId: demo.id, customerCardId: cc.id, kind: "issue", isNew: true, createdAt: created, note: "إصدار البطاقة" },
    });
    // visits spread between creation and now; the last few land today so "Today" has data
    const visits = 3 + Math.floor(rand() * 11);
    let last: Date | null = null;
    for (let v = 0; v < visits; v++) {
      const dayOffset = Math.floor(((visits - 1 - v) / visits) * ((now.getTime() - created.getTime()) / 864e5));
      const t = new Date(now.getTime() - dayOffset * 864e5);
      t.setHours(8 + Math.floor(rand() * 13), Math.floor(rand() * 60), 0, 0);
      if (t > now) t.setTime(now.getTime() - Math.floor(rand() * 3) * 3600e3 - 60e3);
      const purchase = Math.round(15 + rand() * 45);
      const r = applyScan(cfg, st, { action: "add", qty: 1, purchase, now: t, lastVisitAt: last });
      if (!r.ok) continue;
      st = { ...st, ...r.update } as CardState;
      last = t;
      await db.transaction.create({
        data: { merchantId: demo.id, customerCardId: cc.id, managerId: cashier.id, kind: r.kind, amount: r.amount, purchase, isNew: v === 0, createdAt: t },
      });
      if (st.rewardsAvailable > 0 && rand() > 0.5) {
        const rr = applyScan(cfg, st, { action: "redeem", now: t });
        if (rr.ok) {
          st = { ...st, ...rr.update } as CardState;
          await db.transaction.create({
            data: { merchantId: demo.id, customerCardId: cc.id, managerId: cashier.id, kind: rr.kind, amount: rr.amount, createdAt: t },
          });
        }
      }
    }
    await db.customerCard.update({
      where: { id: cc.id },
      data: { stamps: st.stamps, visits: st.visits, totalSpend: st.totalSpend, rewardsAvailable: st.rewardsAvailable, rewardsRedeemed: st.rewardsRedeemed, lastVisitAt: last },
    });
    if (i < 3) {
      await db.feedback.create({
        data: { merchantId: demo.id, customerId: customer.id, rating: [5, 2, 4][i], comment: ["خدمة سريعة وقهوة ممتازة", "الانتظار طويل وقت الذروة", "المكان جميل"][i], cardName: stampCard.name },
      });
    }
  }
  void cashCard;

  await db.automation.create({ data: { merchantId: demo.id, name: "توصيل البطاقة", triggers: 0, status: "needs_config" } });
  await db.promotion.create({
    data: {
      merchantId: demo.id,
      name: "ساعة الهدوء",
      description: "أختام مضاعفة 3–5 عصرًا",
      status: "active",
      startsAt: new Date(now.getFullYear(), now.getMonth(), 1),
      endsAt: new Date(now.getFullYear(), now.getMonth() + 1, 0),
      customers: 4,
      usages: 9,
      revenue: 420,
    },
  });
  for (const [trigger, delay, msg, en] of [
    ["birthday", "قبل 3 أيام", "عيد ميلاد سعيد! قهوتك القادمة علينا 🎂", true],
    ["feedback", "بعد ساعتين", "كيف كانت زيارتك؟ قيّمنا بنقرة.", true],
    ["winback", "بعد 21 يومًا بلا زيارة", "اشتقنا لك! تعال واحصل على ختم إضافي.", false],
    ["reward_ready", "فور اكتمال الأختام", "مكافأتك جاهزة! مرّ علينا اليوم.", false],
  ] as const) {
    await db.autoPushRule.create({ data: { merchantId: demo.id, cardId: stampCard.id, kind: "preset", trigger, delay, message: msg, enabled: en } });
  }
  await db.pushMessage.create({
    data: { merchantId: demo.id, cardId: stampCard.id, audience: "all", message: "جرّب مشروبنا الموسمي الجديد هذا الأسبوع!", recipients: people.length, status: "sent", createdAt: new Date(now.getTime() - 3 * 864e5) },
  });

  // ---- Showcase merchant: one active demo card per type for the landing "جرّبها" buttons ----
  const showcase = await db.merchant.create({
    data: {
      email: "showcase@silah.local",
      passwordHash: await bcrypt.hash(randomBytes(16).toString("hex"), 10),
      name: "Showcase",
      companyName: "صِلة — عرض تجريبي",
      onboarded: true,
      plan: "business",
      trial: false,
    },
  });
  // the same brands, logos and names the landing page shows (src/config/samples.ts)
  for (const tpl of TEMPLATES) {
    const c = tpl.build(SAMPLE_BRAND[tpl.type]);
    c.info.companyName = SAMPLE_BRAND[tpl.type];
    c.design.logo = SAMPLE_LOGO[tpl.type];
    await db.card.create({
      data: {
        merchantId: showcase.id,
        slug: `demo-${tpl.type}`,
        name: c.name,
        type: tpl.type,
        status: "active",
        design: JSON.stringify(c.design),
        settings: JSON.stringify(c.settings),
        info: JSON.stringify(c.info),
        formFields: JSON.stringify(c.formFields.filter((f) => f.key !== "email")),
      },
    });
  }

  // ---- Area seed modules (prisma/seeds/*.ts, each default-exports an AreaSeed) ----
  const ctx: SeedCtx = { db, now, merchantId: demo.id, stampCardId: stampCard.id, cashCardId: cashCard.id, locationId: olaya.id, managerId: cashier.id, customerIds, customerCardIds };
  const dir = join(__dirname, "seeds");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "types.ts" && f !== "run-one.ts").sort()) {
    const mod = (await import(pathToFileURL(join(dir, f)).href)) as { default?: AreaSeed };
    if (typeof mod.default === "function") {
      await mod.default(ctx);
      console.log("  seeded area:", f);
    }
  }

  // ---- 8 weeks of realistic history for the dashboard (own tagged rows; re-runnable alone: npx tsx prisma/seed-history.ts) ----
  await seedHistory(db, now);

  console.log("Seeded demo merchant, 2 cards, %d customers, 8 showcase cards.", people.length);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
