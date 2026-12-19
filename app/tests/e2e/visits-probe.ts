// Prints the weekly summary's visit count for one merchant, outside the dev server (the module is server-only, so a
// Playwright test cannot import it). Used by round32.spec.ts.
//   npx tsx --conditions=react-server tests/e2e/visits-probe.ts <merchantId>
import { recentVisitCount } from "../../src/components/dashboard/weekly";

const merchantId = process.argv[2];
if (!merchantId) {
  console.error("usage: visits-probe.ts <merchantId>");
  process.exit(2);
}
recentVisitCount(merchantId, null).then(
  (n) => {
    console.log(`VISITS ${n}`);
    process.exit(0);
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
