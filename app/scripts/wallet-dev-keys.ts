// Generate throwaway wallet credentials for local development and print them as .env lines.
//   npx tsx scripts/wallet-dev-keys.ts            → print
//   npx tsx scripts/wallet-dev-keys.ts --write    → append to .env.local (skipped when APPLE_PASS_TYPE_ID is already there)
// Real iPhones and Google Wallet reject these: they only prove the pipeline. See docs/WALLETS.md for real credentials.
import { appendFileSync, existsSync, readFileSync } from "fs";
import { devAppleChain, devEnvLines, devGoogleAccount } from "../src/lib/wallet/devkeys";

const lines = devEnvLines(devAppleChain(), devGoogleAccount());
if (process.argv.includes("--write")) {
  const f = ".env.local";
  const cur = existsSync(f) ? readFileSync(f, "utf8") : "";
  if (/^APPLE_PASS_TYPE_ID=/m.test(cur)) {
    console.log(`${f} already has APPLE_PASS_TYPE_ID — nothing written. Remove the wallet lines first to regenerate.`);
  } else {
    appendFileSync(f, (cur.endsWith("\n") || !cur ? "" : "\n") + lines + "\n");
    console.log(`dev wallet credentials appended to ${f} (restart the dev server).`);
  }
} else console.log(lines);
