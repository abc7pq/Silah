// Readiness check for the wallet credentials in .env.local (and .env): parses them, checks they belong together,
// and with --live asks Apple's push gateway and Google's Wallet API whether they accept them.
//   npm run wallet:preflight            offline checks
//   npm run wallet:preflight -- --live  + APNs, Google OAuth / issuer access, callback keys, public origin
// Exit code 1 when Apple or Google is not ready (dev credentials count as not ready).
import { config } from "dotenv";
import { formatPreflight, walletPreflight } from "../src/lib/wallet/preflight";

config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const live = process.argv.includes("--live");
  const origin = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const p = await walletPreflight({ origin, live, timeoutMs: 10_000 });
  console.log(formatPreflight(p));
  process.exit(p.ready.apple && p.ready.google ? 0 : 1);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
