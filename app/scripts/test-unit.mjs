// Runs every pure test (no database, no dev server): the automation engine test and tests/unit/*.test.ts, each in its
// own process with the react-server condition the library code expects. `npm run test:unit`. Exit code 1 on any failure.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const files = ["tests/automations/branches.test.ts", ...readdirSync(join(root, "tests/unit")).filter((f) => f.endsWith(".test.ts")).sort().map((f) => `tests/unit/${f}`)];
let failed = 0;
for (const f of files) {
  const t = Date.now();
  const r = spawnSync("npx", ["tsx", "--conditions=react-server", f], { cwd: root, stdio: "inherit", shell: true });
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${f} (${((Date.now() - t) / 1000).toFixed(1)}s)\n`);
}
console.log(failed ? `${failed} of ${files.length} test files failed` : `all ${files.length} test files passed`);
process.exit(failed ? 1 : 0);
