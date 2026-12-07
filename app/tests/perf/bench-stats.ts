// Times dashboardStats (aggregate) against the legacy row-based copy on a throw-away merchant with many customers and
// transactions, then deletes the merchant. Run: npx tsx --conditions=react-server tests/perf/bench-stats.ts [customers] [txPerCustomer]
import { db } from "../../src/lib/db";
import { dashboardStats as fresh, resolveRange } from "../../src/components/dashboard/stats";
import { dashboardStats as legacy } from "./legacy-stats";

const CUSTOMERS = Number(process.argv[2] ?? 5000);
const TX_PER = Number(process.argv[3] ?? 20);
const DAY = 864e5;

async function main() {
  const stamp = Date.now().toString(36);
  const email = `bench-${stamp}@silah.test`;
  const m = await db.merchant.create({ data: { email, passwordHash: "x", name: "قياس", companyName: "قياس الأداء", trialEndsAt: new Date(Date.now() + 14 * 864e5) } }); // a running trial (lib/access.ts: a trial with no end date counts as over)
  try {
    const card = await db.card.create({ data: { merchantId: m.id, slug: `bench-${stamp}`, name: "بطاقة قياس", type: "stamp", status: "active", design: JSON.stringify({ stampCount: 10 }) } });
    const t0 = performance.now();
    const now = Date.now();
    for (let b = 0; b < CUSTOMERS; b += 1000) {
      const n = Math.min(1000, CUSTOMERS - b);
      await db.customer.createMany({
        data: Array.from({ length: n }, (_, i) => ({
          id: `bc${stamp}${b + i}`, merchantId: m.id, name: `عميل ${b + i}`, phone: `+9665${String(b + i).padStart(8, "0")}`,
          gender: i % 3 === 0 ? "m" : i % 3 === 1 ? "f" : "", extra: i % 2 ? JSON.stringify({ dob: `0${(i % 9) + 1}/0${(i % 8) + 1}/${1960 + (i % 45)}` }) : "{}",
          createdAt: new Date(now - (i % 400) * DAY),
        })),
      });
      await db.customerCard.createMany({
        data: Array.from({ length: n }, (_, i) => ({
          id: `bcc${stamp}${b + i}`, code: `${String(b + i).padStart(6, "0")}-${stamp.slice(-3)}-9${String(i % 100).padStart(2, "0")}`, cardId: card.id, customerId: `bc${stamp}${b + i}`,
          visits: i % 15, stamps: i % 10, points: i % 50, lastVisitAt: new Date(now - (i % 120) * DAY), installedVia: ["apple", "google", "pwa", ""][i % 4], pushOptIn: i % 2 === 0,
          referredById: i % 10 === 0 && b + i > 0 ? `bcc${stamp}${b + i - 1}` : null, createdAt: new Date(now - (i % 400) * DAY),
        })),
      });
    }
    for (let b = 0; b < CUSTOMERS; b += 500) {
      const n = Math.min(500, CUSTOMERS - b);
      await db.transaction.createMany({
        data: Array.from({ length: n * TX_PER }, (_, j) => {
          const c = b + Math.floor(j / TX_PER);
          const k = j % TX_PER;
          return {
            merchantId: m.id, customerCardId: `bcc${stamp}${c}`, kind: k === 0 ? "issue" : k % 7 === 6 ? "redeem" : "stamp", amount: 1, purchase: k === 0 ? 0 : 10 + (k % 5) * 7,
            isNew: k === 1, device: "scanner", createdAt: new Date(now - ((c * 7 + k * 13) % 365) * DAY - (k % 24) * 3600e3),
          };
        }),
      });
    }
    const txCount = await db.transaction.count({ where: { merchantId: m.id } });
    console.log(`seeded ${CUSTOMERS} customers, ${txCount} transactions in ${Math.round(performance.now() - t0)} ms`);
    for (const p of ["today", "7d", "4w", "12m"] as const) {
      const r = resolveRange(p, undefined, undefined);
      const a = performance.now();
      const L = await legacy(m, r, null);
      const b2 = performance.now();
      const F = await fresh(m, r, null);
      const c = performance.now();
      const same = JSON.stringify([L.hero, L.kpi, L.visits.total, L.performance.activeCards, L.members.total, L.rfm]) === JSON.stringify([F.hero, F.kpi, F.visits.total, F.performance.activeCards, F.members.total, F.rfm]);
      console.log(`${p.padEnd(6)} legacy ${String(Math.round(b2 - a)).padStart(6)} ms   aggregate ${String(Math.round(c - b2)).padStart(6)} ms   hero/kpi/rfm equal: ${same}`);
    }
  } finally {
    await db.merchant.delete({ where: { id: m.id } });
    console.log(`removed the bench merchant; remaining: ${await db.merchant.count({ where: { email } })}`);
  }
}
main().finally(() => db.$disconnect());
