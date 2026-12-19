/**
 * Round 26: the wallet operator check needs a confirmed e-mail. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round26.test.ts
 */
import { isWalletAdmin } from "../../src/lib/wallet/preflight";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

process.env.WALLET_ADMIN_EMAILS = " Ops@Example.com , second@example.com ";
const confirmed = new Date("2026-12-19T09:00:00Z");

check("listed and confirmed: yes", isWalletAdmin({ email: "ops@example.com", emailVerifiedAt: confirmed }));
check("listed, other case and spaces: yes", isWalletAdmin({ email: "  OPS@example.COM ", emailVerifiedAt: confirmed }));
check("second listed address: yes", isWalletAdmin({ email: "second@example.com", emailVerifiedAt: confirmed }));
check("listed but not confirmed: no", !isWalletAdmin({ email: "ops@example.com", emailVerifiedAt: null }));
check("listed, confirmation missing: no", !isWalletAdmin({ email: "ops@example.com" }));
check("confirmed but not listed: no", !isWalletAdmin({ email: "someone@example.com", emailVerifiedAt: confirmed }));
check("no e-mail: no", !isWalletAdmin({ email: "", emailVerifiedAt: confirmed }));
check("no merchant: no", !isWalletAdmin(null));
process.env.WALLET_ADMIN_EMAILS = "";
check("list empty (production today): no", !isWalletAdmin({ email: "ops@example.com", emailVerifiedAt: confirmed }));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
