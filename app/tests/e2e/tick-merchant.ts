// Run one scheduler tick for one merchant, outside the dev server. Used by round28.spec.ts: Playwright cannot import
// the scheduler itself (it pulls in "server-only" modules), tsx with the react-server condition can.
//   npx tsx --conditions=react-server tests/e2e/tick-merchant.ts <merchantId>
import { tick } from "../../src/lib/scheduler";

process.env.SCHEDULER_MANUAL_TICKS = "1";
const merchantId = process.argv[2];
if (!merchantId) {
  console.error("usage: tick-merchant.ts <merchantId>");
  process.exit(2);
}
tick({ merchantId, reason: "manual" }).then(
  (r) => {
    console.log(`TICK ${JSON.stringify({ error: r.error ?? null, jobs: r.jobs, scheduledPushes: r.scheduledPushes, stepErrors: r.stepErrors })}`);
    process.exit(r.error || r.stepErrors.length ? 1 : 0);
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
