// Prints the dashboard's RFM segment counts for one merchant, outside the dev server (stats.ts is server-only, so a
// Playwright test cannot import it). Used by round39.spec.ts (DASH-2: segments count people, not cards).
//   npx tsx --conditions=react-server tests/e2e/stats-probe.ts <merchantId>
import { dashboardStats, resolveRange } from "../../src/components/dashboard/stats";
import { newPrismaClient } from "../../src/lib/prisma";

const merchantId = process.argv[2];
if (!merchantId) {
  console.error("usage: stats-probe.ts <merchantId>");
  process.exit(2);
}
const db = newPrismaClient();
db.merchant
  .findUniqueOrThrow({ where: { id: merchantId }, select: { id: true, plan: true, settings: true, trial: true, trialEndsAt: true } })
  .then((m) => dashboardStats(m, resolveRange(undefined, undefined, undefined), null))
  .then(
    (s) => {
      console.log(`RFM ${JSON.stringify(s.rfm)}`);
      process.exit(0);
    },
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
