/**
 * Round 30 (review L8): a scheduled message waits for its wallet update at most WALLET_WAIT_MS, then goes on.
 *
 *   npx tsx --conditions=react-server tests/unit/round30.test.ts
 */
import { waitAtMost, WALLET_WAIT_MS } from "../../src/lib/outbox";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function main() {
  check("the wait is 15 s", WALLET_WAIT_MS === 15_000, String(WALLET_WAIT_MS));

  let t = Date.now();
  await waitAtMost(sleep(30), 1_000);
  check("a quick update: returns when it finishes", Date.now() - t < 500, `${Date.now() - t} ms`);

  t = Date.now();
  let done = false;
  const slow = sleep(400).then(() => void (done = true));
  await waitAtMost(slow, 100);
  const waited = Date.now() - t;
  check("a queued update: returns after the cap, not when the queue frees", waited >= 90 && waited < 350, `${waited} ms`);
  check("the update keeps running after the cap", !done);
  await slow;
  check("…and finishes on its own", done);

  t = Date.now();
  await waitAtMost(Promise.reject(new Error("wallet down")), 1_000);
  check("a failed update never throws and does not wait", Date.now() - t < 500);
}

main().then(() => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
});
