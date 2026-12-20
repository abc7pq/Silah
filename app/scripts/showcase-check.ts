// Read-only: prints the showcase merchant's invariants and exits 1 when one is broken. Changes nothing.
//   npm run showcase:check        (on the server, from /opt/silah/repo/app, as user silah; or from the PC)
// Invariants (CLAUDE.md §5, plan 2026-12 review-2 §4): one showcase merchant (the owner of the demo-* cards),
// trial = false, paidUntil = null, not suspended, every demo-* card active, demo-coupon expiry by duration (not a fixed
// date), and no @silah.test merchant left behind by the tests.
import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

const DEMO_SLUGS = ["demo-stamp", "demo-reward", "demo-membership", "demo-discount", "demo-cashback", "demo-coupon", "demo-multipass", "demo-gift"];

async function main() {
  const { db } = await import("../src/lib/db");
  const problems: string[] = [];
  try {
    const cards = await db.card.findMany({ where: { slug: { startsWith: "demo-" } }, select: { slug: true, status: true, settings: true, merchantId: true } });
    const merchantIds = [...new Set(cards.map((c) => c.merchantId))];
    console.log(`demo cards: ${cards.length} (owners: ${merchantIds.length})`);
    if (merchantIds.length !== 1) problems.push(`expected exactly one owner of the demo-* cards, found ${merchantIds.length}`);
    for (const slug of DEMO_SLUGS) {
      const c = cards.find((x) => x.slug === slug);
      if (!c) problems.push(`missing card ${slug}`);
      else if (c.status !== "active") problems.push(`${slug} is ${c.status}, expected active`);
    }
    const coupon = cards.find((c) => c.slug === "demo-coupon");
    if (coupon) {
      let mode = "?";
      try {
        mode = String((JSON.parse(coupon.settings || "{}") as { expiry?: { mode?: string } }).expiry?.mode ?? "?");
      } catch {}
      console.log(`demo-coupon expiry mode: ${mode}`);
      if (mode === "date") problems.push("demo-coupon has a fixed expiry date (it must be a duration, or the landing coupon is born expired one day)");
    }
    for (const id of merchantIds) {
      const m = await db.merchant.findUnique({ where: { id }, select: { email: true, trial: true, paidUntil: true, suspendedAt: true, emailVerifiedAt: true } });
      if (!m) continue;
      console.log(`showcase merchant: trial=${m.trial} paidUntil=${m.paidUntil ? m.paidUntil.toISOString() : "null"} suspended=${!!m.suspendedAt} emailVerified=${!!m.emailVerifiedAt}`);
      if (m.trial) problems.push("showcase merchant is on trial (expected trial = false)");
      if (m.paidUntil) problems.push(`showcase merchant has an end date ${m.paidUntil.toISOString()} (expected none)`);
      if (m.suspendedAt) problems.push("showcase merchant is suspended");
      // visitors who try «جرّبها» become real customers of the showcase merchant: counted here so growth is visible (QA 2026-12-20)
      const [customers, cards, recent] = await Promise.all([
        db.customer.count({ where: { merchantId: id } }),
        db.customerCard.count({ where: { card: { merchantId: id } } }),
        db.customerCard.count({ where: { card: { merchantId: id }, createdAt: { gte: new Date(Date.now() - 7 * 864e5) } } }),
      ]);
      console.log(`showcase customers: ${customers} · customer cards: ${cards} · joined in the last 7 days: ${recent}`);
    }
    const tests = await db.merchant.count({ where: { email: { endsWith: "@silah.test" } } });
    console.log(`@silah.test merchants: ${tests}`);
    if (tests) problems.push(`${tests} @silah.test merchant(s) left behind`);
  } finally {
    await db.$disconnect();
  }
  if (problems.length) {
    console.log("\nPROBLEMS:");
    for (const p of problems) console.log(` - ${p}`);
    process.exit(1);
  }
  console.log("\nshowcase OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
