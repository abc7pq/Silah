// Compares the aggregate dashboardStats with the legacy row-based implementation (tests/perf/legacy-stats.ts, a copy of
// the file before the rewrite) for every merchant that has transactions, every period and every card filter.
// Run: npx tsx --conditions=react-server tests/perf/compare-stats.ts
import { db } from "../../src/lib/db";
import { dashboardStats as fresh, PERIODS, resolveRange } from "../../src/components/dashboard/stats";
import { dashboardStats as legacy } from "./legacy-stats";

type J = Record<string, unknown>;
const EPS = 1e-6;
function diff(a: unknown, b: unknown, path: string, out: string[]) {
  if (typeof a === "number" && typeof b === "number") {
    if (!(Math.abs(a - b) <= EPS || (Number.isNaN(a) && Number.isNaN(b)))) out.push(`${path}: ${a} ≠ ${b}`);
    return;
  }
  if (a instanceof Date || b instanceof Date) {
    if (String(a instanceof Date ? a.toISOString() : a) !== String(b instanceof Date ? b.toISOString() : b)) out.push(`${path}: ${String(a)} ≠ ${String(b)}`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: length ${a.length} ≠ ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out);
    return;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a as J), ...Object.keys(b as J)])) diff((a as J)[k], (b as J)[k], `${path}.${k}`, out);
    return;
  }
  if (a !== b) out.push(`${path}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}
// lists whose order among exact ties is not defined: compare as multisets sorted by a key
const sortTop = (xs: { spend?: number; visits?: number; n?: number; id: string }[]) => [...xs].sort((x, y) => (y.spend ?? y.n ?? 0) - (x.spend ?? x.n ?? 0) || (y.visits ?? 0) - (x.visits ?? 0) || x.id.localeCompare(y.id));

function untie<T extends { id: string }>(xs: T[], key: (x: T) => string): T[] {
  const counts = new Map<string, number>();
  for (const x of xs) counts.set(key(x), (counts.get(key(x)) ?? 0) + 1);
  const last = xs.length ? key(xs[xs.length - 1]) : "";
  return xs.map((x) => ((counts.get(key(x)) ?? 0) > 1 || key(x) === last ? ({ ...x, id: "tied", name: "tied", customerId: "tied" } as T) : x));
}

async function main() {
  const merchants = await db.merchant.findMany({ where: { transactions: { some: {} } }, select: { id: true, email: true, plan: true, settings: true, trial: true, trialEndsAt: true } });
  let cases = 0, bad = 0, tLegacy = 0, tFresh = 0;
  for (const m of merchants) {
    const cards = await db.card.findMany({ where: { merchantId: m.id }, select: { id: true } });
    const periods = [...PERIODS.map(([k]) => k).filter((k) => k !== "custom"), "custom"] as const;
    for (const p of periods) {
      const r = resolveRange(p, "2026-11-01", "2026-12-06");
      for (const cardId of [null, ...cards.map((c) => c.id)]) {
        cases++;
        const t0 = performance.now();
        const L = await legacy(m, r, cardId);
        const t1 = performance.now();
        const F = await fresh(m, r, cardId);
        const t2 = performance.now();
        tLegacy += t1 - t0;
        tFresh += t2 - t1;
        const out: string[] = [];
        // normalise tie order; entries whose key ties with another (including the cut-off at 5) keep only the key,
        // because which of the tied cards made the list was arbitrary in the legacy version too
        L.members.top5 = untie(sortTop(L.members.top5), (x) => `${x.spend}|${x.visits}`) as typeof L.members.top5;
        F.members.top5 = untie(sortTop(F.members.top5), (x) => `${x.spend}|${x.visits}`) as typeof F.members.top5;
        L.referral.top = untie(sortTop(L.referral.top), (x) => String(x.n)) as typeof L.referral.top;
        F.referral.top = untie(sortTop(F.referral.top), (x) => String(x.n)) as typeof F.referral.top;
        L.performance.staff.sort((x, y) => y.value - x.value || x.label.localeCompare(y.label));
        F.performance.staff.sort((x, y) => y.value - x.value || x.label.localeCompare(y.label));
        diff(L, F, "", out);
        if (out.length) {
          bad++;
          console.log(`\nMISMATCH ${m.email} period=${p} card=${cardId ?? "all"}`);
          for (const line of out.slice(0, 12)) console.log("  " + line);
          if (out.length > 12) console.log(`  … ${out.length - 12} more`);
        }
      }
    }
  }
  console.log(`\n${cases} cases over ${merchants.length} merchant(s): ${bad} mismatching. legacy ${Math.round(tLegacy)} ms total, aggregate ${Math.round(tFresh)} ms total.`);
  process.exitCode = bad ? 1 : 0;
}
main().finally(() => db.$disconnect());
